import type { SizeMode, SizeUnit, SupportedFormat } from './types';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function toBytes(value: number, unit: SizeUnit): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(unit === 'MB' ? value * 1024 * 1024 : value * 1024);
}

export function fromBytes(bytes: number, unit: SizeUnit): number {
  const divisor = unit === 'MB' ? 1024 * 1024 : 1024;
  return Number((bytes / divisor).toFixed(unit === 'MB' ? 2 : 1));
}

export function detectFileFormat(file: File): SupportedFormat | null {
  const mime = file.type.toLowerCase();
  const name = file.name.toLowerCase();

  if (mime === 'application/pdf' || name.endsWith('.pdf')) {
    return 'pdf';
  }
  if (
    mime === 'image/jpeg' ||
    mime === 'image/jpg' ||
    name.endsWith('.jpeg') ||
    name.endsWith('.jpg')
  ) {
    return 'jpeg';
  }
  if (mime === 'image/png' || name.endsWith('.png')) {
    return 'png';
  }
  return null;
}

export function buildOutputFileName(originalName: string, mode: SizeMode): string {
  const dotIdx = originalName.lastIndexOf('.');
  const suffix = mode === 'reduce' ? '-reduced' : '-increased';
  if (dotIdx === -1) return `${originalName}${suffix}`;
  return `${originalName.slice(0, dotIdx)}${suffix}${originalName.slice(dotIdx)}`;
}

export function ensureFileExtension(editedName: string, fallbackName: string): string {
  const trimmed = editedName.trim();
  const baseFallback = trimmed || fallbackName;
  const dotIdx = fallbackName.lastIndexOf('.');
  if (dotIdx === -1) return baseFallback;
  const ext = fallbackName.slice(dotIdx);
  if (baseFallback.toLowerCase().endsWith(ext.toLowerCase())) {
    return baseFallback;
  }
  return `${baseFallback}${ext}`;
}
