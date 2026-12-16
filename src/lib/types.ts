export type SupportedFormat = 'jpeg' | 'png' | 'pdf';

export type SizeMode = 'reduce' | 'increase';

export type SizeUnit = 'KB' | 'MB';

export type AspectRatioFit = 'cover' | 'contain' | 'stretch';

export interface AspectRatioConfig {
  enabled: boolean;
  ratioW: number;
  ratioH: number;
  fit: AspectRatioFit;
}

export interface ProcessOptions {
  targetBytes: number;
  mode: SizeMode;
  aspectRatio: AspectRatioConfig;
  onProgress?: (progress: number, status: string) => void;
}

export interface ProcessResult {
  blob: Blob;
  fileName: string;
  originalSize: number;
  newSize: number;
  width?: number;
  height?: number;
  originalWidth?: number;
  originalHeight?: number;
  pageCount?: number;
  notes: string;
}
