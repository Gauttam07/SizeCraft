import { PDFDocument } from 'pdf-lib';

export interface IdCardSheetOptions {
  /** Card width as a percentage of A4 page width (e.g. 52 means 52% of page width, not full page) */
  cardWidthPercent: number;
  /** Layout orientation on the A4 sheet */
  layout: 'stacked' | 'side-by-side';
  /** Show subtle border around each card */
  showBorder: boolean;
}

export interface IdCardSheetResult {
  jpegBlob: Blob;
  pdfBlob: Blob;
  width: number;
  height: number;
}

// A4 at ~200 DPI (crisp print quality, fast in browser)
const A4_PX_W = 1654;
const A4_PX_H = 2339;
// A4 in PDF points (72 DPI)
const A4_PT_W = 595.28;
const A4_PT_H = 841.89;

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
      reject(new Error(`Failed to load image: ${file.name}`));
    };
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function generateIdCardSheet(
  frontFile: File,
  backFile: File,
  options: IdCardSheetOptions
): Promise<IdCardSheetResult> {
  const [frontImg, backImg] = await Promise.all([loadImage(frontFile), loadImage(backFile)]);

  const canvas = document.createElement('canvas');
  canvas.width = A4_PX_W;
  canvas.height = A4_PX_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available.');

  // Clean white page background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, A4_PX_W, A4_PX_H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const clampedPct = Math.min(75, Math.max(30, options.cardWidthPercent));

  if (options.layout === 'stacked') {
    const targetCardW = Math.round(A4_PX_W * (clampedPct / 100));
    const maxCardH = Math.round(A4_PX_H * 0.36);

    const fitCard = (img: HTMLImageElement) => {
      const ratio = img.naturalWidth / img.naturalHeight;
      let w = targetCardW;
      let h = Math.round(w / ratio);
      if (h > maxCardH) {
        h = maxCardH;
        w = Math.round(h * ratio);
      }
      return { w, h };
    };

    const fSize = fitCard(frontImg);
    const bSize = fitCard(backImg);
    const gap = Math.round(A4_PX_H * 0.05);
    const totalH = fSize.h + gap + bSize.h;
    const startY = Math.round((A4_PX_H - totalH) / 2);

    const fX = Math.round((A4_PX_W - fSize.w) / 2);
    const fY = startY;
    const bX = Math.round((A4_PX_W - bSize.w) / 2);
    const bY = startY + fSize.h + gap;

    const drawCard = (img: HTMLImageElement, x: number, y: number, w: number, h: number) => {
      ctx.save();
      drawRoundedRect(ctx, x, y, w, h, 14);
      ctx.clip();
      ctx.drawImage(img, x, y, w, h);
      ctx.restore();

      if (options.showBorder) {
        ctx.save();
        drawRoundedRect(ctx, x, y, w, h, 14);
        ctx.strokeStyle = '#d4d4d8';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    };

    drawCard(frontImg, fX, fY, fSize.w, fSize.h);
    drawCard(backImg, bX, bY, bSize.w, bSize.h);
  } else {
    // Side-by-side centered on A4
    const maxSingleW = Math.round(A4_PX_W * Math.min(0.42, clampedPct / 100));
    const maxSingleH = Math.round(A4_PX_H * 0.45);
    const gap = Math.round(A4_PX_W * 0.04);

    const fitCard = (img: HTMLImageElement) => {
      const ratio = img.naturalWidth / img.naturalHeight;
      let w = maxSingleW;
      let h = Math.round(w / ratio);
      if (h > maxSingleH) {
        h = maxSingleH;
        w = Math.round(h * ratio);
      }
      return { w, h };
    };

    const fSize = fitCard(frontImg);
    const bSize = fitCard(backImg);
    const totalW = fSize.w + gap + bSize.w;
    const startX = Math.round((A4_PX_W - totalW) / 2);
    const fY = Math.round((A4_PX_H - fSize.h) / 2);
    const bY = Math.round((A4_PX_H - bSize.h) / 2);

    const drawCard = (img: HTMLImageElement, x: number, y: number, w: number, h: number) => {
      ctx.save();
      drawRoundedRect(ctx, x, y, w, h, 14);
      ctx.clip();
      ctx.drawImage(img, x, y, w, h);
      ctx.restore();

      if (options.showBorder) {
        ctx.save();
        drawRoundedRect(ctx, x, y, w, h, 14);
        ctx.strokeStyle = '#d4d4d8';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    };

    drawCard(frontImg, startX, fY, fSize.w, fSize.h);
    drawCard(backImg, startX + fSize.w + gap, bY, bSize.w, bSize.h);
  }

  const jpegBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to generate JPEG sheet.'))),
      'image/jpeg',
      0.95
    );
  });

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([A4_PT_W, A4_PT_H]);
  const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
  const embedded = await pdfDoc.embedJpg(jpegBytes);
  page.drawImage(embedded, {
    x: 0,
    y: 0,
    width: A4_PT_W,
    height: A4_PT_H,
  });

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  const pdfBlob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });

  return {
    jpegBlob,
    pdfBlob,
    width: A4_PX_W,
    height: A4_PX_H,
  };
}
