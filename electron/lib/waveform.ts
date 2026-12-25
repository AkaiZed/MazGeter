export const WAVEFORM_SAMPLE_RATE = 8000;

/** Chia đều mẫu s16le vào các ô, không bỏ phần dư ở cuối. */
export function computePeaks(buf: Buffer, bars: number): number[] {
  const sampleCount = Math.floor(buf.length / 2);
  if (sampleCount < 10) return [];

  const raw: number[] = [];
  let maxVal = 1;
  for (let b = 0; b < bars; b++) {
    const start = Math.floor((b * sampleCount) / bars);
    const end = Math.max(start + 1, Math.floor(((b + 1) * sampleCount) / bars));
    const step = Math.max(1, Math.floor((end - start) / 120));
    let sumSq = 0;
    let peak = 0;
    let count = 0;
    for (let i = start; i < end; i += step) {
      const val = Math.abs(buf.readInt16LE(i * 2));
      sumSq += val * val;
      if (val > peak) peak = val;
      count++;
    }
    const energy = Math.sqrt(sumSq / count) * 0.2 + peak * 0.8;
    raw.push(energy);
    if (energy > maxVal) maxVal = energy;
  }
  return raw.map((p) => Number(Math.min(1, Math.pow(p / maxVal, 1.05)).toFixed(3)));
}

async function readCapped(res: Response, maxBytes: number): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body?.getReader();
  while (reader && size < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader?.cancel().catch(() => {});
  return Buffer.concat(chunks).subarray(0, maxBytes);
}

export async function fetchCapped(
  url: string,
  headers: Record<string, string>,
  maxBytes: number,
  signal: AbortSignal
): Promise<Buffer> {
  const res = await fetch(url, { headers, signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return readCapped(res, maxBytes);
}

/**
 * Tải `size` byte đầu bằng nhiều yêu cầu Range song song.
 * Máy chủ bỏ qua Range sẽ trả 200 kèm cả file: khi đó chỉ giữ một bản và hủy các yêu cầu còn lại.
 */
export async function fetchRanges(
  url: string,
  headers: Record<string, string>,
  size: number,
  signal: AbortSignal,
  parts = 8
): Promise<Buffer> {
  const partSize = Math.ceil(size / parts);
  const starts = Array.from({ length: parts }, (_, i) => i * partSize).filter((s) => s < size);
  const controllers = starts.map(() => new AbortController());
  let fullIndex = -1;

  const results = await Promise.all(
    starts.map(async (start, i): Promise<Buffer | null> => {
      try {
        const end = Math.min(size, start + partSize) - 1;
        const res = await fetch(url, {
          headers: { ...headers, Range: `bytes=${start}-${end}` },
          signal: AbortSignal.any([signal, controllers[i].signal]),
        });
        if (res.status === 206) return Buffer.from(await res.arrayBuffer());
        if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        if (fullIndex === -1) {
          fullIndex = i;
          controllers.forEach((c, k) => k !== i && c.abort());
        }
        if (fullIndex !== i) return null;
        return await readCapped(res, size);
      } catch (err) {
        if (fullIndex !== -1 && fullIndex !== i) return null;
        controllers.forEach((c) => c.abort());
        throw err;
      }
    })
  );

  if (fullIndex !== -1) return results[fullIndex] as Buffer;
  return Buffer.concat(results as Buffer[]);
}
