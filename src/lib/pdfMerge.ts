import { PDFDocument } from 'pdf-lib';

export interface MergePdfItem {
  id: string;
  file: File;
  pageCount: number;
}

export async function inspectPdfFile(file: File): Promise<number> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return doc.getPageCount();
}

export async function mergePdfFiles(
  files: File[],
  onProgress?: (progress: number, status: string) => void
): Promise<{ blob: Blob; totalPages: number }> {
  if (files.length < 2) {
    throw new Error('Please add at least 2 PDF files to merge.');
  }

  const mergedDoc = await PDFDocument.create();
  let totalPages = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(
      Math.round(((i + 0.3) / files.length) * 85),
      `Merging ${file.name} (${i + 1}/${files.length})...`
    );

    const bytes = new Uint8Array(await file.arrayBuffer());
    const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const indices = srcDoc.getPageIndices();
    const copiedPages = await mergedDoc.copyPages(srcDoc, indices);

    for (const page of copiedPages) {
      mergedDoc.addPage(page);
    }
    totalPages += indices.length;
  }

  onProgress?.(95, 'Saving merged PDF...');
  const mergedBytes = await mergedDoc.save({ useObjectStreams: true });
  const blob = new Blob([mergedBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  onProgress?.(100, 'Done');

  return { blob, totalPages };
}
