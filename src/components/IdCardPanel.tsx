import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  Image as ImageIcon,
  Info,
  Pencil,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { ensureFileExtension, formatBytes } from '../lib/formatters';
import { generateIdCardSheet, type IdCardSheetResult } from '../lib/idCardSheet';

export function IdCardPanel() {
  const frontInputRef = useRef<HTMLInputElement>(null);
  const backInputRef = useRef<HTMLInputElement>(null);

  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [frontPreview, setFrontPreview] = useState<string | null>(null);
  const [backPreview, setBackPreview] = useState<string | null>(null);

  // Card layout options: centered on A4 white background, card size not covering full page
  const [cardWidthPercent, setCardWidthPercent] = useState<number>(52);
  const [layout, setLayout] = useState<'stacked' | 'side-by-side'>('stacked');
  const [showBorder, setShowBorder] = useState<boolean>(true);

  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<IdCardSheetResult | null>(null);
  const [sheetPreviewUrl, setSheetPreviewUrl] = useState<string | null>(null);
  const [downloadBaseName, setDownloadBaseName] = useState('id-card-sheet');

  useEffect(() => {
    return () => {
      if (frontPreview) URL.revokeObjectURL(frontPreview);
      if (backPreview) URL.revokeObjectURL(backPreview);
      if (sheetPreviewUrl) URL.revokeObjectURL(sheetPreviewUrl);
    };
  }, [frontPreview, backPreview, sheetPreviewUrl]);

  function handleSideSelect(side: 'front' | 'back', file: File | null) {
    if (!file) return;
    const isImage =
      file.type.startsWith('image/') ||
      /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!isImage) {
      setError('Please upload an image file (JPEG, JPG, or PNG) for the ID card.');
      return;
    }

    setError(null);
    setResult(null);
    const url = URL.createObjectURL(file);

    if (side === 'front') {
      if (frontPreview) URL.revokeObjectURL(frontPreview);
      setFrontFile(file);
      setFrontPreview(url);
    } else {
      if (backPreview) URL.revokeObjectURL(backPreview);
      setBackFile(file);
      setBackPreview(url);
    }
  }

  async function handleGenerate() {
    if (!frontFile || !backFile) {
      setError('Please upload both Front and Back images.');
      return;
    }
    setError(null);
    setProcessing(true);

    try {
      const res = await generateIdCardSheet(frontFile, backFile, {
        cardWidthPercent,
        layout,
        showBorder,
      });
      if (sheetPreviewUrl) URL.revokeObjectURL(sheetPreviewUrl);
      setSheetPreviewUrl(URL.createObjectURL(res.jpegBlob));
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create ID card sheet.');
    } finally {
      setProcessing(false);
    }
  }

  function downloadBlob(blob: Blob, ext: '.jpg' | '.pdf') {
    const cleanBase = downloadBaseName.trim().replace(/\.(jpe?g|pdf)$/i, '') || 'id-card-sheet';
    const fileName = ensureFileExtension(`${cleanBase}${ext}`, `id-card-sheet${ext}`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Front & Back Uploads + Layout Settings */}
      <div className="space-y-5 lg:col-span-7">
        <div className="grid gap-4 sm:grid-cols-2">
          {/* Front Upload */}
          <div
            onClick={() => frontInputRef.current?.click()}
            className="group flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-zinc-900/60 p-5 text-center backdrop-blur-xl transition hover:border-violet-400/60 hover:bg-zinc-900/80"
          >
            <input
              ref={frontInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png"
              className="hidden"
              onChange={(e) => handleSideSelect('front', e.target.files?.[0] ?? null)}
            />
            {frontPreview ? (
              <div className="w-full space-y-2">
                <img
                  src={frontPreview}
                  alt="ID Front"
                  className="mx-auto h-32 w-full rounded-xl bg-zinc-950 object-contain p-1"
                />
                <p className="truncate text-xs font-medium text-emerald-300">
                  Front: {frontFile?.name}
                </p>
              </div>
            ) : (
              <>
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300 ring-1 ring-white/10">
                  <Upload className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-white">Upload Front Side</p>
                <p className="mt-1 text-xs text-zinc-400">JPEG, JPG, or PNG</p>
              </>
            )}
          </div>

          {/* Back Upload */}
          <div
            onClick={() => backInputRef.current?.click()}
            className="group flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-zinc-900/60 p-5 text-center backdrop-blur-xl transition hover:border-violet-400/60 hover:bg-zinc-900/80"
          >
            <input
              ref={backInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png"
              className="hidden"
              onChange={(e) => handleSideSelect('back', e.target.files?.[0] ?? null)}
            />
            {backPreview ? (
              <div className="w-full space-y-2">
                <img
                  src={backPreview}
                  alt="ID Back"
                  className="mx-auto h-32 w-full rounded-xl bg-zinc-950 object-contain p-1"
                />
                <p className="truncate text-xs font-medium text-emerald-300">
                  Back: {backFile?.name}
                </p>
              </div>
            ) : (
              <>
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300 ring-1 ring-white/10">
                  <Upload className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-white">Upload Back Side</p>
                <p className="mt-1 text-xs text-zinc-400">JPEG, JPG, or PNG</p>
              </>
            )}
          </div>
        </div>

        {/* Layout & Card Size Controls */}
        <section className="space-y-4 rounded-2xl border border-white/10 bg-zinc-900/60 p-5 backdrop-blur-xl">
          <div>
            <h2 className="text-base font-semibold text-white">Page &amp; Card Layout</h2>
            <p className="text-xs text-zinc-400">
              Places both sides centered on a single white A4 sheet at realistic card size.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-zinc-950/80 p-1">
            <button
              type="button"
              onClick={() => setLayout('stacked')}
              className={`rounded-lg px-3 py-2 text-xs font-medium transition ${
                layout === 'stacked'
                  ? 'bg-violet-600 text-white shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Centered Stacked (Top / Bottom)
            </button>
            <button
              type="button"
              onClick={() => setLayout('side-by-side')}
              className={`rounded-lg px-3 py-2 text-xs font-medium transition ${
                layout === 'side-by-side'
                  ? 'bg-violet-600 text-white shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Centered Side-by-Side
            </button>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-300">Card Size on Page</span>
              <span className="font-semibold text-violet-300">{cardWidthPercent}% of page width</span>
            </div>
            <input
              type="range"
              min={35}
              max={70}
              value={cardWidthPercent}
              onChange={(e) => setCardWidthPercent(Number(e.target.value))}
              className="w-full accent-violet-500"
            />
            <div className="mt-1 flex justify-between text-[11px] text-zinc-500">
              <span>Compact (35%)</span>
              <span>Standard Card (52%)</span>
              <span>Large (70%)</span>
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-zinc-950/60 px-3.5 py-2.5 text-xs text-zinc-300">
            <span>Subtle border around cards</span>
            <input
              type="checkbox"
              checked={showBorder}
              onChange={(e) => setShowBorder(e.target.checked)}
              className="h-4 w-4 accent-violet-500"
            />
          </label>
        </section>

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-sm text-rose-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          disabled={processing || !frontFile || !backFile}
          onClick={handleGenerate}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-3.5 text-sm font-semibold text-white shadow-xl shadow-violet-600/20 transition hover:from-violet-500 hover:to-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {processing ? (
            <>
              <RefreshCw className="h-4 w-4 animate-spin" />
              Generating Single Sheet...
            </>
          ) : (
            <>
              <CreditCard className="h-4 w-4" />
              Combine Front &amp; Back on Single Sheet
            </>
          )}
        </button>
      </div>

      {/* Right: Preview & Dual Export (JPEG + PDF) */}
      <div className="lg:col-span-5">
        <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 backdrop-blur-xl">
          <h2 className="mb-3.5 text-base font-semibold text-white">Sheet Preview &amp; Export</h2>

          {!result || !sheetPreviewUrl ? (
            <div className="flex h-72 flex-col items-center justify-center rounded-xl border border-white/10 bg-zinc-950/80 p-6 text-center">
              <CreditCard className="mb-2.5 h-10 w-10 text-zinc-600" />
              <p className="text-sm font-medium text-zinc-300">
                Upload Front &amp; Back to preview
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Outputs centered on a clean white A4 background — downloadable as both JPEG and PDF.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>Ready to download as JPEG or PDF.</span>
              </div>

              <div className="overflow-hidden rounded-xl border border-white/15 bg-zinc-950 p-2">
                <img
                  src={sheetPreviewUrl}
                  alt="Combined ID Card Sheet"
                  className="mx-auto max-h-72 w-auto rounded-lg object-contain shadow"
                />
              </div>

              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                  <Pencil className="h-3.5 w-3.5 text-violet-400" />
                  File Name (editable before download)
                </label>
                <input
                  type="text"
                  value={downloadBaseName}
                  onChange={(e) => setDownloadBaseName(e.target.value)}
                  placeholder="id-card-sheet"
                  className="w-full rounded-xl border border-white/10 bg-zinc-950/90 px-3.5 py-2.5 text-sm text-white outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => downloadBlob(result.jpegBlob, '.jpg')}
                  className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-3 py-3 text-xs font-semibold text-white shadow-lg shadow-emerald-600/20 transition hover:from-emerald-500 hover:to-teal-500"
                >
                  <ImageIcon className="h-4 w-4" />
                  JPEG ({formatBytes(result.jpegBlob.size)})
                </button>
                <button
                  type="button"
                  onClick={() => downloadBlob(result.pdfBlob, '.pdf')}
                  className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3 py-3 text-xs font-semibold text-white shadow-lg shadow-violet-600/20 transition hover:from-violet-500 hover:to-indigo-500"
                >
                  <FileText className="h-4 w-4" />
                  PDF ({formatBytes(result.pdfBlob.size)})
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  downloadBlob(result.jpegBlob, '.jpg');
                  setTimeout(() => downloadBlob(result.pdfBlob, '.pdf'), 250);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10 hover:text-white"
              >
                <Download className="h-3.5 w-3.5" />
                Download Both (JPEG + PDF)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
