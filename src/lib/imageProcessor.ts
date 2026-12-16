import UPNG from 'upng-js';
import { padJpegToSize, padPngToSize } from './binaryPadding';
import { buildOutputFileName, formatBytes } from './formatters';
import type { AspectRatioConfig, ProcessOptions, ProcessResult } from './types';

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image file.'));
    };
    img.src = url;
  });
}

function computeTargetDimensions(
  srcW: number,
  srcH: number,
  aspectRatio: AspectRatioConfig,
  scale = 1
): { width: number; height: number } {
  if (!aspectRatio.enabled) {
    return {
      width: Math.max(1, Math.round(srcW * scale)),
      height: Math.max(1, Math.round(srcH * scale)),
    };
  }

  const targetRatio = Math.max(0.05, aspectRatio.ratioW / Math.max(0.05, aspectRatio.ratioH));
  const srcRatio = srcW / srcH;

  let baseW: number;
  let baseH: number;

  if (aspectRatio.fit === 'cover') {
    if (srcRatio > targetRatio) {
      baseH = srcH;
      baseW = Math.round(srcH * targetRatio);
    } else {
      baseW = srcW;
      baseH = Math.round(srcW / targetRatio);
    }
  } else {
    if (srcRatio > targetRatio) {
      baseW = srcW;
      baseH = Math.round(srcW / targetRatio);
    } else {
      baseH = srcH;
      baseW = Math.round(srcH * targetRatio);
    }
  }

  return {
    width: Math.max(1, Math.round(baseW * scale)),
    height: Math.max(1, Math.round(baseH * scale)),
  };
}

function renderToCanvas(
  img: HTMLImageElement,
  width: number,
  height: number,
  aspectRatio: AspectRatioConfig,
  isJpeg: boolean
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available.');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (isJpeg) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.clearRect(0, 0, width, height);
  }

  if (!aspectRatio.enabled || aspectRatio.fit === 'stretch') {
    ctx.drawImage(img, 0, 0, width, height);
    return canvas;
  }

  const srcW = img.naturalWidth;
  const srcH = img.naturalHeight;
  const srcRatio = srcW / srcH;
  const dstRatio = width / height;

  if (aspectRatio.fit === 'cover') {
    let sx = 0;
    let sy = 0;
    let sw = srcW;
    let sh = srcH;

    if (srcRatio > dstRatio) {
      sw = Math.round(srcH * dstRatio);
      sx = Math.round((srcW - sw) / 2);
    } else {
      sh = Math.round(srcW / dstRatio);
      sy = Math.round((srcH - sh) / 2);
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);
  } else {
    // contain
    let dw = width;
    let dh = height;
    let dx = 0;
    let dy = 0;

    if (srcRatio > dstRatio) {
      dh = Math.round(width / srcRatio);
      dy = Math.round((height - dh) / 2);
    } else {
      dw = Math.round(height * srcRatio);
      dx = Math.round((width - dw) / 2);
    }
    ctx.drawImage(img, 0, 0, srcW, srcH, dx, dy, dw, dh);
  }

  return canvas;
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Failed to encode JPEG.'));
        else resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}

function canvasToPngBlob(canvas: HTMLCanvasElement, cnum: number): Blob {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available.');
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const encoded = UPNG.encode([imgData.data.buffer], canvas.width, canvas.height, cnum);
  return new Blob([encoded], { type: 'image/png' });
}

async function processJpegReduce(
  img: HTMLImageElement,
  options: ProcessOptions
): Promise<{ blob: Blob; width: number; height: number; notes: string }> {
  const { targetBytes, aspectRatio, onProgress } = options;
  const srcW = img.naturalWidth;
  const srcH = img.naturalHeight;

  onProgress?.(25, 'Optimizing JPEG quality...');
  const baseDims = computeTargetDimensions(srcW, srcH, aspectRatio, 1);
  const baseCanvas = renderToCanvas(img, baseDims.width, baseDims.height, aspectRatio, true);

  let low = 0.05;
  let high = 0.98;
  let bestUnder: { blob: Blob; q: number } | null = null;
  let smallestBlob = await canvasToJpegBlob(baseCanvas, low);

  if (smallestBlob.size <= targetBytes) {
    bestUnder = { blob: smallestBlob, q: low };
    for (let i = 0; i < 10; i++) {
      const mid = (low + high) / 2;
      const candidate = await canvasToJpegBlob(baseCanvas, mid);
      if (candidate.size <= targetBytes) {
        bestUnder = { blob: candidate, q: mid };
        low = mid;
      } else {
        high = mid;
      }
      onProgress?.(30 + i * 6, 'Tuning JPEG compression...');
    }
    return {
      blob: bestUnder.blob,
      width: baseDims.width,
      height: baseDims.height,
      notes: `Compressed JPEG at ${Math.round(bestUnder.q * 100)}% quality.`,
    };
  }

  // Quality alone wasn't enough; downscale dimensions
  onProgress?.(55, 'Scaling dimensions to reach target size...');
  const minScale = Math.max(0.02, 24 / Math.max(srcW, srcH));
  let bestScaled: { blob: Blob; width: number; height: number; scale: number } | null = null;

  for (const trialQ of [0.45, 0.15]) {
    let sLow = minScale;
    let sHigh = 0.95;
    for (let i = 0; i < 8; i++) {
      const sMid = (sLow + sHigh) / 2;
      const dims = computeTargetDimensions(srcW, srcH, aspectRatio, sMid);
      const c = renderToCanvas(img, dims.width, dims.height, aspectRatio, true);
      const candidate = await canvasToJpegBlob(c, trialQ);
      if (candidate.size <= targetBytes) {
        bestScaled = { blob: candidate, width: dims.width, height: dims.height, scale: sMid };
        sLow = sMid;
      } else {
        sHigh = sMid;
        smallestBlob = candidate;
      }
    }
    if (bestScaled) break;
  }

  if (bestScaled) {
    // Fine-tune quality at the chosen dimensions to get closest to targetBytes
    const c = renderToCanvas(img, bestScaled.width, bestScaled.height, aspectRatio, true);
    let qLow = 0.15;
    let qHigh = 0.92;
    for (let i = 0; i < 6; i++) {
      const qMid = (qLow + qHigh) / 2;
      const candidate = await canvasToJpegBlob(c, qMid);
      if (candidate.size <= targetBytes) {
        bestScaled.blob = candidate;
        qLow = qMid;
      } else {
        qHigh = qMid;
      }
    }
    return {
      blob: bestScaled.blob,
      width: bestScaled.width,
      height: bestScaled.height,
      notes: `Resized to ${bestScaled.width}×${bestScaled.height} and compressed to fit target.`,
    };
  }

  const minDims = computeTargetDimensions(srcW, srcH, aspectRatio, minScale);
  const minCanvas = renderToCanvas(img, minDims.width, minDims.height, aspectRatio, true);
  const minBlob = await canvasToJpegBlob(minCanvas, 0.05);
  return {
    blob: minBlob,
    width: minDims.width,
    height: minDims.height,
    notes: `Reached minimum practical size (${formatBytes(minBlob.size)}).`,
  };
}

async function processPngReduce(
  img: HTMLImageElement,
  options: ProcessOptions
): Promise<{ blob: Blob; width: number; height: number; notes: string }> {
  const { targetBytes, aspectRatio, onProgress } = options;
  const srcW = img.naturalWidth;
  const srcH = img.naturalHeight;

  onProgress?.(25, 'Optimizing PNG...');
  const baseDims = computeTargetDimensions(srcW, srcH, aspectRatio, 1);
  const baseCanvas = renderToCanvas(img, baseDims.width, baseDims.height, aspectRatio, false);

  const colorSteps = [0, 256, 128, 64, 32, 16];
  for (let i = 0; i < colorSteps.length; i++) {
    const cnum = colorSteps[i];
    const candidate = canvasToPngBlob(baseCanvas, cnum);
    onProgress?.(30 + i * 7, cnum === 0 ? 'Trying lossless PNG...' : `Quantizing PNG (${cnum} colors)...`);
    if (candidate.size <= targetBytes) {
      return {
        blob: candidate,
        width: baseDims.width,
        height: baseDims.height,
        notes: cnum === 0 ? 'Lossless PNG optimization.' : `Quantized PNG palette to ${cnum} colors.`,
      };
    }
  }

  // Downscale dimensions if quantization alone wasn't enough
  onProgress?.(75, 'Scaling PNG dimensions to reach target size...');
  const minScale = Math.max(0.02, 24 / Math.max(srcW, srcH));
  let bestScaled: { blob: Blob; width: number; height: number; cnum: number } | null = null;

  for (const trialCnum of [64, 16]) {
    let sLow = minScale;
    let sHigh = 0.95;
    for (let i = 0; i < 8; i++) {
      const sMid = (sLow + sHigh) / 2;
      const dims = computeTargetDimensions(srcW, srcH, aspectRatio, sMid);
      const c = renderToCanvas(img, dims.width, dims.height, aspectRatio, false);
      const candidate = canvasToPngBlob(c, trialCnum);
      if (candidate.size <= targetBytes) {
        bestScaled = { blob: candidate, width: dims.width, height: dims.height, cnum: trialCnum };
        sLow = sMid;
      } else {
        sHigh = sMid;
      }
    }
    if (bestScaled) break;
  }

  if (bestScaled) {
    return {
      blob: bestScaled.blob,
      width: bestScaled.width,
      height: bestScaled.height,
      notes: `Resized to ${bestScaled.width}×${bestScaled.height} with ${bestScaled.cnum}-color PNG compression.`,
    };
  }

  const minDims = computeTargetDimensions(srcW, srcH, aspectRatio, minScale);
  const minCanvas = renderToCanvas(img, minDims.width, minDims.height, aspectRatio, false);
  const minBlob = canvasToPngBlob(minCanvas, 16);
  return {
    blob: minBlob,
    width: minDims.width,
    height: minDims.height,
    notes: `Reached minimum practical PNG size (${formatBytes(minBlob.size)}).`,
  };
}

export async function processImageFile(
  file: File,
  format: 'jpeg' | 'png',
  options: ProcessOptions
): Promise<ProcessResult> {
  const { targetBytes, mode, aspectRatio, onProgress } = options;
  onProgress?.(10, 'Loading image...');
  const img = await loadImage(file);
  const originalWidth = img.naturalWidth;
  const originalHeight = img.naturalHeight;

  if (mode === 'reduce') {
    const result =
      format === 'jpeg'
        ? await processJpegReduce(img, options)
        : await processPngReduce(img, options);

    onProgress?.(100, 'Done');
    return {
      blob: result.blob,
      fileName: buildOutputFileName(file.name, mode),
      originalSize: file.size,
      newSize: result.blob.size,
      width: result.width,
      height: result.height,
      originalWidth,
      originalHeight,
      notes: result.notes,
    };
  }

  // Increase mode
  let finalWidth = originalWidth;
  let finalHeight = originalHeight;
  let blob: Blob;

  if (!aspectRatio.enabled) {
    // Keep original quality & dimensions, and pad cleanly to the exact target size
    onProgress?.(60, 'Expanding file size to target...');
    blob =
      format === 'jpeg'
        ? await padJpegToSize(file, targetBytes)
        : await padPngToSize(file, targetBytes);
  } else {
    onProgress?.(40, 'Applying aspect ratio...');
    const baseDims = computeTargetDimensions(originalWidth, originalHeight, aspectRatio, 1);
    finalWidth = baseDims.width;
    finalHeight = baseDims.height;

    const canvas = renderToCanvas(
      img,
      finalWidth,
      finalHeight,
      aspectRatio,
      format === 'jpeg'
    );

    blob =
      format === 'jpeg'
        ? await canvasToJpegBlob(canvas, 0.92)
        : canvasToPngBlob(canvas, 0);

    // If re-encoding with the new aspect ratio exceeded targetBytes, fit within targetBytes first
    if (blob.size > targetBytes) {
      const fitted =
        format === 'jpeg'
          ? await processJpegReduce(img, options)
          : await processPngReduce(img, options);
      blob = fitted.blob;
      finalWidth = fitted.width;
      finalHeight = fitted.height;
    }

    onProgress?.(75, 'Adjusting file size to target...');
    if (blob.size < targetBytes) {
      blob =
        format === 'jpeg'
          ? await padJpegToSize(blob, targetBytes)
          : await padPngToSize(blob, targetBytes);
    }
  }

  onProgress?.(100, 'Done');
  return {
    blob,
    fileName: buildOutputFileName(file.name, mode),
    originalSize: file.size,
    newSize: blob.size,
    width: finalWidth,
    height: finalHeight,
    originalWidth,
    originalHeight,
    notes: `Increased ${format.toUpperCase()} size to ${formatBytes(blob.size)}.`,
  };
}
