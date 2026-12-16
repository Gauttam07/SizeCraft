import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import { padPdfToSize } from './binaryPadding';
import { buildOutputFileName, formatBytes } from './formatters';
import type { ProcessOptions, ProcessResult } from './types';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

async function renderPdfWithCompression(
  pdfData: Uint8Array,
  renderScale: number,
  jpegQuality: number,
  onProgress?: (progress: number, status: string) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const loadingTask = pdfjsLib.getDocument({ data: pdfData.slice() });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;

  const outDoc = await PDFDocument.create();

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    const renderViewport = page.getViewport({ scale: renderScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(renderViewport.width));
    canvas.height = Math.max(1, Math.round(renderViewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is not available.');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvas,
      canvasContext: ctx,
      viewport: renderViewport,
    }).promise;

    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode PDF page.'))),
        'image/jpeg',
        jpegQuality
      );
    });

    const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
    const embeddedImage = await outDoc.embedJpg(jpegBytes);
    const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
    outPage.drawImage(embeddedImage, {
      x: 0,
      y: 0,
      width: baseViewport.width,
      height: baseViewport.height,
    });

    onProgress?.(
      25 + Math.round((pageNum / pageCount) * 55),
      `Compressing page ${pageNum} of ${pageCount}...`
    );
  }

  await loadingTask.destroy();
  const bytes = await outDoc.save({ useObjectStreams: true });
  return { bytes, pageCount };
}

export async function processPdfFile(
  file: File,
  options: ProcessOptions
): Promise<ProcessResult> {
  const { targetBytes, mode, onProgress } = options;
  onProgress?.(10, 'Reading PDF...');
  const srcBytes = new Uint8Array(await file.arrayBuffer());

  if (mode === 'increase') {
    onProgress?.(60, 'Expanding PDF to target size...');
    const paddedBytes = padPdfToSize(srcBytes, targetBytes);
    const blob = new Blob([paddedBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    let pageCount: number | undefined;
    try {
      const doc = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
      pageCount = doc.getPageCount();
    } catch {
      // ignore page count error
    }
    onProgress?.(100, 'Done');
    return {
      blob,
      fileName: buildOutputFileName(file.name, mode),
      originalSize: file.size,
      newSize: blob.size,
      pageCount,
      notes: `Increased PDF size to ${formatBytes(blob.size)} while preserving original content.`,
    };
  }

  // Reduce mode: first try lossless object stream optimization
  onProgress?.(18, 'Trying lossless PDF optimization...');
  try {
    const srcDoc = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
    const pageCount = srcDoc.getPageCount();
    const optimizedBytes = await srcDoc.save({ useObjectStreams: true });
    if (optimizedBytes.length <= targetBytes) {
      const blob = new Blob([optimizedBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      onProgress?.(100, 'Done');
      return {
        blob,
        fileName: buildOutputFileName(file.name, mode),
        originalSize: file.size,
        newSize: blob.size,
        pageCount,
        notes: 'Lossless PDF structure optimization met target size.',
      };
    }
  } catch {
    // Fall back to rasterized compression if pdf-lib cannot parse
  }

  // Rasterize & binary search quality/scale
  const presets: Array<{ scale: number; quality: number }> = [
    { scale: 1.5, quality: 0.8 },
    { scale: 1.3, quality: 0.65 },
    { scale: 1.15, quality: 0.5 },
    { scale: 1.0, quality: 0.4 },
    { scale: 0.85, quality: 0.3 },
    { scale: 0.7, quality: 0.22 },
    { scale: 0.55, quality: 0.16 },
    { scale: 0.4, quality: 0.14 },
    { scale: 0.28, quality: 0.1 },
  ];

  let bestResult: { bytes: Uint8Array; pageCount: number; preset: { scale: number; quality: number } } | null =
    null;
  let lastResult: { bytes: Uint8Array; pageCount: number } | null = null;

  // Binary search through presets from highest quality (0) to lowest (presets.length - 1)
  let low = 0;
  let high = presets.length - 1;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const preset = presets[mid];
    onProgress?.(25, `Testing PDF compression (${Math.round(preset.quality * 100)}% quality)...`);
    const res = await renderPdfWithCompression(srcBytes, preset.scale, preset.quality, onProgress);
    lastResult = res;

    if (res.bytes.length <= targetBytes) {
      bestResult = { ...res, preset };
      // Try higher quality (smaller index)
      high = mid - 1;
    } else {
      // Need stronger compression (larger index)
      low = mid + 1;
    }
  }

  const chosen = bestResult ?? lastResult;
  if (!chosen) {
    throw new Error('Failed to process PDF.');
  }

  const blob = new Blob([chosen.bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  onProgress?.(100, 'Done');

  return {
    blob,
    fileName: buildOutputFileName(file.name, mode),
    originalSize: file.size,
    newSize: blob.size,
    pageCount: chosen.pageCount,
    notes: bestResult
      ? `Compressed ${chosen.pageCount} page(s) at ${Math.round(bestResult.preset.quality * 100)}% quality to fit target.`
      : `Compressed ${chosen.pageCount} page(s) to minimum practical size (${formatBytes(blob.size)}).`,
  };
}
