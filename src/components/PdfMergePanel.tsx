import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  FileText,
  Info,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { ensureFileExtension, formatBytes } from '../lib/formatters';
import { inspectPdfFile, mergePdfFiles, type MergePdfItem } from '../lib/pdfMerge';

export function PdfMergePanel() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<MergePdfItem[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [mergedBlob, setMergedBlob] = useState<Blob | null>(null);
  const [totalPages, setTotalPages] = useState(0);
  const [downloadName, setDownloadName] = useState('merged-document.pdf');

  async function addFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setMergedBlob(null);

    const newItems: MergePdfItem[] = [];
    for (const file of Array.from(fileList)) {
      const isPdf =
        file.type.toLowerCase() === 'application/pdf' ||
        file.name.toLowerCase().endsWith('.pdf');
      if (!isPdf) {
        setError(`Skipped "${file.name}" — only PDF files can be merged.`);
        continue;
      }
      try {
        const pageCount = await inspectPdfFile(file);
        newItems.push({
          id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
          file,
          pageCount,
        });
      } catch {
        setError(`Could not read "${file.name}" as a valid PDF.`);
      }
    }
    if (newItems.length > 0) {
      setItems((prev) => [...prev, ...newItems]);
    }
    if (inputRef.current) inputRef.current.value = '';
  }

  function moveItem(index: number, direction: -1 | 1) {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= items.length) return;
    setItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
    setMergedBlob(null);
  }

  function removeItem(id: string) {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setMergedBlob(null);
  }

  async function handleMerge() {
    if (items.length < 2) {
      setError('Please upload at least 2 PDF files to merge.');
      return;
    }
    setError(null);
    setMergedBlob(null);
    setProcessing(true);
    setProgress(5);
    setStatusText('Starting merge...');

    try {
      const res = await mergePdfFiles(
        items.map((i) => i.file),
        (p, s) => {
          setProgress(p);
          setStatusText(s);
        }
      );
      setMergedBlob(res.blob);
      setTotalPages(res.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to merge PDFs.');
    } finally {
      setProcessing(false);
    }
  }

  function handleDownload() {
    if (!mergedBlob) return;
    const finalName = ensureFileExtension(downloadName, 'merged-document.pdf');
    const url = URL.createObjectURL(mergedBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = finalName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const totalInputSize = items.reduce((acc, i) => acc + i.file.size, 0);
  const totalInputPages = items.reduce((acc, i) => acc + i.pageCount, 0);

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: PDF Queue */}
      <div className="space-y-5 lg:col-span-7">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            void addFiles(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          className={`group flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed p-8 text-center backdrop-blur-xl transition ${
            dragActive
              ? 'border-violet-400 bg-violet-500/10'
              : 'border-white/15 bg-zinc-900/50 hover:border-violet-400/60 hover:bg-zinc-900/80'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => void addFiles(e.target.files)}
          />
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300 ring-1 ring-white/10 transition group-hover:scale-105">
            {items.length > 0 ? <Plus className="h-6 w-6" /> : <Upload className="h-6 w-6" />}
          </div>
          <p className="text-sm font-semibold text-white">
            {items.length > 0 ? 'Add more PDF files' : 'Drop multiple PDF files here'}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            Click to select 2 or more PDFs and arrange their order
          </p>
        </div>

        {items.length > 0 && (
          <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-4 backdrop-blur-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                PDF Queue ({items.length} files • {totalInputPages} pages)
              </h2>
              <button
                type="button"
                onClick={() => {
                  setItems([]);
                  setMergedBlob(null);
                  setError(null);
                }}
                className="text-xs text-zinc-400 hover:text-rose-300"
              >
                Clear all
              </button>
            </div>

            <div className="space-y-2">
              {items.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-zinc-950/70 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-violet-500/15 text-xs font-semibold text-violet-300">
                      {idx + 1}
                    </span>
                    <FileText className="h-4 w-4 shrink-0 text-zinc-400" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-white">{item.file.name}</p>
                      <p className="text-[11px] text-zinc-400">
                        {formatBytes(item.file.size)} • {item.pageCount} page
                        {item.pageCount === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, -1)}
                      title="Move up"
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => moveItem(idx, 1)}
                      title="Move down"
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      title="Remove"
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-sm text-rose-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          disabled={processing || items.length < 2}
          onClick={handleMerge}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-3.5 text-sm font-semibold text-white shadow-xl shadow-violet-600/20 transition hover:from-violet-500 hover:to-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {processing ? (
            <>
              <RefreshCw className="h-4 w-4 animate-spin" />
              Merging ({progress}%) — {statusText}
            </>
          ) : (
            <>
              <Layers className="h-4 w-4" />
              Merge {items.length} PDF{items.length === 1 ? '' : 's'} into Single PDF
            </>
          )}
        </button>
      </div>

      {/* Right: Output & Export */}
      <div className="lg:col-span-5">
        <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 backdrop-blur-xl">
          <h2 className="mb-3.5 text-base font-semibold text-white">Merged PDF Export</h2>

          {!mergedBlob ? (
            <div className="flex h-56 flex-col items-center justify-center rounded-xl border border-white/10 bg-zinc-950/80 p-6 text-center">
              <Layers className="mb-2.5 h-10 w-10 text-zinc-600" />
              <p className="text-sm font-medium text-zinc-300">
                {items.length < 2
                  ? 'Add at least 2 PDFs to merge'
                  : `${items.length} PDFs ready (${totalInputPages} pages)`}
              </p>
              {items.length > 0 && (
                <p className="mt-1 text-xs text-zinc-500">
                  Combined input size: {formatBytes(totalInputSize)}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>
                  Successfully merged {items.length} PDFs ({totalPages} pages total).
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-zinc-950/80 p-3.5 text-xs">
                <div>
                  <span className="text-zinc-400">Total Pages</span>
                  <p className="mt-0.5 text-sm font-semibold text-zinc-200">{totalPages}</p>
                </div>
                <div>
                  <span className="text-zinc-400">Merged Size</span>
                  <p className="mt-0.5 text-sm font-semibold text-violet-300">
                    {formatBytes(mergedBlob.size)}
                  </p>
                </div>
              </div>

              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                  <Pencil className="h-3.5 w-3.5 text-violet-400" />
                  File Name (editable before download)
                </label>
                <input
                  type="text"
                  value={downloadName}
                  onChange={(e) => setDownloadName(e.target.value)}
                  placeholder="merged-document.pdf"
                  className="w-full rounded-xl border border-white/10 bg-zinc-950/90 px-3.5 py-2.5 text-sm text-white outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                />
              </div>

              <button
                type="button"
                onClick={handleDownload}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-600/20 transition hover:from-emerald-500 hover:to-teal-500"
              >
                <Download className="h-4 w-4" />
                Download {ensureFileExtension(downloadName, 'merged-document.pdf')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
