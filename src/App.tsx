import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Download,
  FileImage,
  FileText,
  Info,
  Layers,
  Maximize2,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { IdCardPanel } from './components/IdCardPanel';
import { PdfMergePanel } from './components/PdfMergePanel';
import {
  detectFileFormat,
  ensureFileExtension,
  formatBytes,
  fromBytes,
  toBytes,
} from './lib/formatters';
import { processImageFile } from './lib/imageProcessor';
import { processPdfFile } from './lib/pdfProcessor';
import type {
  AspectRatioFit,
  ProcessResult,
  SizeMode,
  SizeUnit,
  SupportedFormat,
} from './lib/types';

const ASPECT_PRESETS: Array<{ label: string; w: number; h: number }> = [
  { label: '1:1', w: 1, h: 1 },
  { label: '4:3', w: 4, h: 3 },
  { label: '16:9', w: 16, h: 9 },
  { label: '3:2', w: 3, h: 2 },
  { label: '4:5', w: 4, h: 5 },
  { label: '9:16', w: 9, h: 16 },
];

export function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<'optimizer' | 'merge' | 'idcard'>('optimizer');

  const [file, setFile] = useState<File | null>(null);
  const [format, setFormat] = useState<SupportedFormat | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imgDims, setImgDims] = useState<{ w: number; h: number } | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Option 1: Reduce or Increase Size
  const [mode, setMode] = useState<SizeMode>('reduce');
  const [targetValue, setTargetValue] = useState<string>('200');
  const [targetUnit, setTargetUnit] = useState<SizeUnit>('KB');

  // Option 2: Aspect Ratio (OFF by default, only for JPEG/JPG/PNG)
  const [aspectEnabled, setAspectEnabled] = useState<boolean>(false);
  const [ratioW, setRatioW] = useState<number>(16);
  const [ratioH, setRatioH] = useState<number>(9);
  const [aspectFit, setAspectFit] = useState<AspectRatioFit>('cover');

  // Processing & Download Name
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessResult | null>(null);
  const [resultPreviewUrl, setResultPreviewUrl] = useState<string | null>(null);
  const [downloadName, setDownloadName] = useState<string>('');

  const isImage = format === 'jpeg' || format === 'png';

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (resultPreviewUrl) URL.revokeObjectURL(resultPreviewUrl);
    };
  }, [previewUrl, resultPreviewUrl]);

  const targetBytes = useMemo(() => {
    const parsed = Number.parseFloat(targetValue);
    return toBytes(parsed, targetUnit);
  }, [targetValue, targetUnit]);

  function applySmartDefaultTarget(selectedFile: File, nextMode: SizeMode) {
    const factor = nextMode === 'reduce' ? 0.5 : 1.5;
    const suggested = Math.max(1024, Math.round(selectedFile.size * factor));
    if (suggested >= 1024 * 1024) {
      setTargetUnit('MB');
      setTargetValue(String(fromBytes(suggested, 'MB')));
    } else {
      setTargetUnit('KB');
      setTargetValue(String(fromBytes(suggested, 'KB')));
    }
  }

  function handleFileSelect(selected: File | null) {
    if (!selected) return;
    const detected = detectFileFormat(selected);
    if (!detected) {
      setError('Unsupported file type. Please choose a PDF, JPEG, JPG, or PNG file.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (resultPreviewUrl) URL.revokeObjectURL(resultPreviewUrl);

    setError(null);
    setResult(null);
    setResultPreviewUrl(null);
    setDownloadName('');
    setFile(selected);
    setFormat(detected);
    setAspectEnabled(false);

    if (detected === 'jpeg' || detected === 'png') {
      const url = URL.createObjectURL(selected);
      setPreviewUrl(url);
      const img = new Image();
      img.onload = () => setImgDims({ w: img.naturalWidth, h: img.naturalHeight });
      img.src = url;
    } else {
      setPreviewUrl(null);
      setImgDims(null);
    }

    applySmartDefaultTarget(selected, mode);
  }

  function handleModeChange(nextMode: SizeMode) {
    setMode(nextMode);
    setResult(null);
    setError(null);
    if (file) {
      applySmartDefaultTarget(file, nextMode);
    }
  }

  function applyPercentPreset(percentChange: number) {
    if (!file) return;
    const multiplier = mode === 'reduce' ? 1 - percentChange / 100 : 1 + percentChange / 100;
    const nextBytes = Math.max(1024, Math.round(file.size * multiplier));
    if (nextBytes >= 1024 * 1024) {
      setTargetUnit('MB');
      setTargetValue(String(fromBytes(nextBytes, 'MB')));
    } else {
      setTargetUnit('KB');
      setTargetValue(String(fromBytes(nextBytes, 'KB')));
    }
  }

  async function handleProcess() {
    if (!file || !format) return;
    if (targetBytes <= 0) {
      setError('Please enter a valid target size greater than 0.');
      return;
    }
    if (mode === 'reduce' && targetBytes >= file.size) {
      setError(
        `In Reduce mode, target size (${formatBytes(targetBytes)}) must be smaller than original (${formatBytes(file.size)}).`
      );
      return;
    }
    if (mode === 'increase' && targetBytes <= file.size) {
      setError(
        `In Increase mode, target size (${formatBytes(targetBytes)}) must be larger than original (${formatBytes(file.size)}).`
      );
      return;
    }

    setError(null);
    setResult(null);
    if (resultPreviewUrl) {
      URL.revokeObjectURL(resultPreviewUrl);
      setResultPreviewUrl(null);
    }
    setProcessing(true);
    setProgress(5);
    setStatusText('Starting...');

    try {
      const options = {
        targetBytes,
        mode,
        aspectRatio: {
          enabled: isImage && aspectEnabled,
          ratioW: Math.max(1, ratioW),
          ratioH: Math.max(1, ratioH),
          fit: aspectFit,
        },
        onProgress: (p: number, s: string) => {
          setProgress(p);
          setStatusText(s);
        },
      };

      const res =
        format === 'pdf'
          ? await processPdfFile(file, options)
          : await processImageFile(file, format, options);

      setResult(res);
      setDownloadName(res.fileName);
      if (format !== 'pdf') {
        setResultPreviewUrl(URL.createObjectURL(res.blob));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process file.');
    } finally {
      setProcessing(false);
    }
  }

  function handleDownload() {
    if (!result) return;
    const finalName = ensureFileExtension(downloadName, result.fileName);
    const url = URL.createObjectURL(result.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = finalName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handleReset() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (resultPreviewUrl) URL.revokeObjectURL(resultPreviewUrl);
    setFile(null);
    setFormat(null);
    setPreviewUrl(null);
    setResultPreviewUrl(null);
    setImgDims(null);
    setResult(null);
    setDownloadName('');
    setError(null);
    setAspectEnabled(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  const sizeDeltaPct = useMemo(() => {
    if (!file || targetBytes <= 0) return null;
    return ((targetBytes - file.size) / file.size) * 100;
  }, [file, targetBytes]);

  const actualDeltaPct = useMemo(() => {
    if (!result || result.originalSize === 0) return null;
    return ((result.newSize - result.originalSize) / result.originalSize) * 100;
  }, [result]);

  return (
    <div className="relative min-h-screen overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Subtle Ambient Glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-violet-600/15 blur-[130px]" />
        <div className="absolute bottom-0 right-0 h-[320px] w-[420px] rounded-full bg-indigo-500/10 blur-[120px]" />
      </div>

      {/* Header */}
      <header className="relative z-10 border-b border-white/10 bg-zinc-950/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-lg shadow-violet-500/25">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-semibold tracking-tight text-white">SizeCraft</h1>
                <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-300">
                  Studio
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Smart size optimizer for PDF, JPEG, JPG &amp; PNG
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5" />
              100% Private &amp; Local
            </span>
            {activeTab === 'optimizer' && file && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {/* Tool Navigation Tabs */}
        <div className="mb-8 flex flex-wrap items-center justify-center gap-2">
          <div className="inline-flex flex-wrap rounded-2xl border border-white/10 bg-zinc-900/70 p-1.5 backdrop-blur-xl">
            <button
              type="button"
              onClick={() => setActiveTab('optimizer')}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                activeTab === 'optimizer'
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-lg shadow-violet-600/20'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Sliders className="h-4 w-4" />
              Size Optimizer
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('merge')}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                activeTab === 'merge'
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-lg shadow-violet-600/20'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Layers className="h-4 w-4" />
              PDF Merge
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('idcard')}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                activeTab === 'idcard'
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-lg shadow-violet-600/20'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <CreditCard className="h-4 w-4" />
              ID Card (Front &amp; Back)
            </button>
          </div>
        </div>

        {activeTab === 'merge' ? (
          <PdfMergePanel />
        ) : activeTab === 'idcard' ? (
          <IdCardPanel />
        ) : !file ? (
          /* Modern Upload Dropzone */
          <div className="mx-auto max-w-2xl pt-4">
            <div className="mb-8 text-center">
              <h2 className="bg-gradient-to-b from-white to-zinc-400 bg-clip-text text-3xl font-bold tracking-tight text-transparent sm:text-4xl">
                Resize files to your exact target
              </h2>
              <p className="mt-2.5 text-sm text-zinc-400">
                Reduce or increase PDF, JPEG, JPG, and PNG file sizes in seconds — right in your
                browser.
              </p>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                handleFileSelect(e.dataTransfer.files?.[0] ?? null);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-3xl border border-dashed p-12 text-center backdrop-blur-xl transition-all duration-200 ${
                dragActive
                  ? 'scale-[1.01] border-violet-400 bg-violet-500/10 shadow-2xl shadow-violet-500/10'
                  : 'border-white/15 bg-zinc-900/50 hover:border-violet-400/60 hover:bg-zinc-900/80'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.jpeg,.jpg,.png,application/pdf,image/jpeg,image/png"
                className="hidden"
                onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
              />
              <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500/20 to-indigo-500/20 text-violet-300 ring-1 ring-white/10 transition duration-200 group-hover:scale-110 group-hover:text-white">
                <Upload className="h-7 w-7" />
              </div>
              <p className="text-lg font-semibold text-white">Drop your file here</p>
              <p className="mt-1 text-sm text-zinc-400">or click to browse from your device</p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                {['PDF', 'JPEG', 'JPG', 'PNG'].map((ext) => (
                  <span
                    key={ext}
                    className="rounded-lg border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-zinc-300"
                  >
                    {ext}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left Column: Controls */}
            <div className="space-y-5 lg:col-span-7">
              {/* File Info Pill */}
              <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-zinc-900/60 p-4 backdrop-blur-xl">
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/25">
                    {format === 'pdf' ? (
                      <FileText className="h-5 w-5" />
                    ) : (
                      <FileImage className="h-5 w-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white">{file.name}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                      <span className="rounded-md bg-violet-500/15 px-1.5 py-0.5 font-semibold uppercase text-violet-300">
                        {format}
                      </span>
                      <span>{formatBytes(file.size)}</span>
                      {imgDims && (
                        <span>
                          • {imgDims.w} × {imgDims.h} px
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="shrink-0 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white"
                >
                  Change
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.jpeg,.jpg,.png,application/pdf,image/jpeg,image/png"
                  className="hidden"
                  onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
                />
              </div>

              {/* Option 1: Target Size */}
              <section className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 backdrop-blur-xl">
                <div className="mb-4">
                  <h2 className="text-base font-semibold text-white">1. Target File Size</h2>
                  <p className="text-xs text-zinc-400">
                    Select whether to reduce or increase size and set your desired target.
                  </p>
                </div>

                {/* Segmented Control */}
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-zinc-950/80 p-1">
                  <button
                    type="button"
                    onClick={() => handleModeChange('reduce')}
                    className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                      mode === 'reduce'
                        ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-600/25'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <ArrowDownRight className="h-4 w-4" />
                    Reduce Size
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeChange('increase')}
                    className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                      mode === 'increase'
                        ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/25'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <ArrowUpRight className="h-4 w-4" />
                    Increase Size
                  </button>
                </div>

                {/* Size Input */}
                <div className="mt-4">
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Desired Output Size
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min="1"
                      step="any"
                      value={targetValue}
                      onChange={(e) => setTargetValue(e.target.value)}
                      placeholder="Enter target size"
                      className="w-full rounded-xl border border-white/10 bg-zinc-950/90 px-3.5 py-2.5 text-sm text-white outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                    />
                    <select
                      value={targetUnit}
                      onChange={(e) => setTargetUnit(e.target.value as SizeUnit)}
                      className="rounded-xl border border-white/10 bg-zinc-950/90 px-3.5 py-2.5 text-sm font-medium text-zinc-200 outline-none focus:border-violet-500"
                    >
                      <option value="KB">KB</option>
                      <option value="MB">MB</option>
                    </select>
                  </div>
                </div>

                {/* Presets */}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-zinc-400">Presets:</span>
                  {(mode === 'reduce' ? [25, 50, 75] : [25, 50, 100]).map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => applyPercentPreset(pct)}
                      className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:border-violet-400/50 hover:bg-white/10 hover:text-white"
                    >
                      {mode === 'reduce' ? `-${pct}%` : `+${pct}%`}
                    </button>
                  ))}
                  {sizeDeltaPct !== null && (
                    <span className="ml-auto text-xs font-medium text-zinc-400">
                      {sizeDeltaPct >= 0 ? '+' : ''}
                      {sizeDeltaPct.toFixed(1)}% vs original
                    </span>
                  )}
                </div>
              </section>

              {/* Option 2: Aspect Ratio (Only for JPEG/JPG/PNG, OFF by default) */}
              <section
                className={`rounded-2xl border p-5 backdrop-blur-xl transition ${
                  isImage
                    ? 'border-white/10 bg-zinc-900/60'
                    : 'border-white/5 bg-zinc-900/30 opacity-60'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/5 text-violet-300 ring-1 ring-white/10">
                      <Maximize2 className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-semibold text-white">
                        2. Aspect Ratio{' '}
                        <span className="ml-1 rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-400">
                          JPEG / JPG / PNG
                        </span>
                      </h2>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        {!isImage
                          ? 'Aspect ratio is only available for JPEG, JPG, and PNG images.'
                          : aspectEnabled
                            ? 'Custom aspect ratio is active.'
                            : 'Disabled by default — preserves original aspect ratio.'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={isImage && aspectEnabled}
                    disabled={!isImage}
                    onClick={() => setAspectEnabled((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      isImage && aspectEnabled ? 'bg-violet-600' : 'bg-zinc-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                        isImage && aspectEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {isImage && aspectEnabled && (
                  <div className="mt-4 space-y-4 border-t border-white/10 pt-4">
                    <div>
                      <label className="mb-2 block text-xs font-medium text-zinc-300">
                        Preset Ratios
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {ASPECT_PRESETS.map((p) => {
                          const active = ratioW === p.w && ratioH === p.h;
                          return (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() => {
                                setRatioW(p.w);
                                setRatioH(p.h);
                              }}
                              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                                active
                                  ? 'bg-violet-600 text-white shadow'
                                  : 'border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white'
                              }`}
                            >
                              {p.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="mb-1 block text-xs text-zinc-400">Width Ratio</label>
                        <input
                          type="number"
                          min={1}
                          value={ratioW}
                          onChange={(e) => setRatioW(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full rounded-xl border border-white/10 bg-zinc-950/90 px-3 py-2 text-sm text-white outline-none focus:border-violet-500"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-zinc-400">Height Ratio</label>
                        <input
                          type="number"
                          min={1}
                          value={ratioH}
                          onChange={(e) => setRatioH(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full rounded-xl border border-white/10 bg-zinc-950/90 px-3 py-2 text-sm text-white outline-none focus:border-violet-500"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-zinc-400">Fit Mode</label>
                        <select
                          value={aspectFit}
                          onChange={(e) => setAspectFit(e.target.value as AspectRatioFit)}
                          className="w-full rounded-xl border border-white/10 bg-zinc-950/90 px-2.5 py-2 text-sm text-white outline-none focus:border-violet-500"
                        >
                          <option value="cover">Crop to Fill</option>
                          <option value="contain">Fit (Pad)</option>
                          <option value="stretch">Stretch</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </section>

              {error && (
                <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-sm text-rose-200">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              {/* Primary CTA */}
              <button
                type="button"
                disabled={processing}
                onClick={handleProcess}
                className="relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-3.5 text-sm font-semibold text-white shadow-xl shadow-violet-600/20 transition hover:from-violet-500 hover:to-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {processing ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    Processing ({progress}%) — {statusText}
                  </>
                ) : (
                  <>
                    {mode === 'reduce' ? 'Reduce' : 'Increase'} {format?.toUpperCase()} Size
                  </>
                )}
              </button>

              {processing && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-500 transition-all duration-300"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              )}
            </div>

            {/* Right Column: Preview & Output */}
            <div className="space-y-5 lg:col-span-5">
              <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 backdrop-blur-xl">
                <h2 className="mb-3.5 text-base font-semibold text-white">Preview &amp; Export</h2>

                {!result ? (
                  <div className="space-y-4">
                    {previewUrl ? (
                      <div className="overflow-hidden rounded-xl border border-white/10 bg-zinc-950/90 p-2">
                        <img
                          src={previewUrl}
                          alt="Original preview"
                          className="max-h-64 w-full rounded-lg object-contain"
                        />
                      </div>
                    ) : (
                      <div className="flex h-52 flex-col items-center justify-center rounded-xl border border-white/10 bg-zinc-950/80 text-center">
                        <FileText className="mb-2.5 h-10 w-10 text-zinc-600" />
                        <p className="max-w-[220px] truncate text-sm font-medium text-zinc-200">
                          {file.name}
                        </p>
                        <p className="mt-1 text-xs text-zinc-500">
                          Target: {formatBytes(targetBytes)}
                        </p>
                      </div>
                    )}
                    <p className="text-xs text-zinc-400">
                      Configure your target size and click{' '}
                      <span className="font-medium text-zinc-200">
                        {mode === 'reduce' ? 'Reduce' : 'Increase'} {format?.toUpperCase()} Size
                      </span>
                      .
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                      <span>{result.notes}</span>
                    </div>

                    {resultPreviewUrl && (
                      <div className="overflow-hidden rounded-xl border border-white/10 bg-zinc-950/90 p-2">
                        <img
                          src={resultPreviewUrl}
                          alt="Processed preview"
                          className="max-h-60 w-full rounded-lg object-contain"
                        />
                      </div>
                    )}

                    {/* Stats Card */}
                    <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-zinc-950/80 p-3.5 text-xs">
                      <div>
                        <span className="text-zinc-400">Original</span>
                        <p className="mt-0.5 text-sm font-semibold text-zinc-200">
                          {formatBytes(result.originalSize)}
                        </p>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-zinc-400">New Size</span>
                          {actualDeltaPct !== null && (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                actualDeltaPct <= 0
                                  ? 'bg-violet-500/20 text-violet-300'
                                  : 'bg-emerald-500/20 text-emerald-300'
                              }`}
                            >
                              {actualDeltaPct > 0 ? '+' : ''}
                              {actualDeltaPct.toFixed(1)}%
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-sm font-semibold text-violet-300">
                          {formatBytes(result.newSize)}
                        </p>
                      </div>

                      {result.width && result.height && (
                        <div className="col-span-2 border-t border-white/10 pt-2">
                          <span className="text-zinc-400">Dimensions: </span>
                          <span className="font-medium text-zinc-200">
                            {result.width} × {result.height} px
                          </span>
                          {result.originalWidth && result.originalHeight && (
                            <span className="text-zinc-500">
                              {' '}
                              (was {result.originalWidth} × {result.originalHeight})
                            </span>
                          )}
                        </div>
                      )}

                      {result.pageCount && (
                        <div className="col-span-2 border-t border-white/10 pt-2">
                          <span className="text-zinc-400">Pages: </span>
                          <span className="font-medium text-zinc-200">{result.pageCount}</span>
                        </div>
                      )}
                    </div>

                    {/* Editable Download Filename */}
                    <div>
                      <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                        <Pencil className="h-3.5 w-3.5 text-violet-400" />
                        File Name (editable before download)
                      </label>
                      <input
                        type="text"
                        value={downloadName}
                        onChange={(e) => setDownloadName(e.target.value)}
                        placeholder={result.fileName}
                        className="w-full rounded-xl border border-white/10 bg-zinc-950/90 px-3.5 py-2.5 text-sm text-white outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleDownload}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-600/20 transition hover:from-emerald-500 hover:to-teal-500"
                    >
                      <Download className="h-4 w-4" />
                      Download {ensureFileExtension(downloadName, result.fileName)}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
