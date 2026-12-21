export function ocrReceipt(
  file: File,
  opts?: { rot?: number; high?: boolean; crop?: { x0: number; y0: number; x1: number; y1: number } | null },
  progress?: (status: string, p: number) => void,
): Promise<{ text: string; thumb: string }>;
export function prepareAiImage(
  file: File,
  rot: number,
  crop: { x0: number; y0: number; x1: number; y1: number } | null,
): Promise<{ thumb: string; aiUrl: string }>;
