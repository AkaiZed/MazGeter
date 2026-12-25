import fs from 'fs';
import path from 'path';

export type TrimMode = 'nhanh' | 'chinh_xac';

/** Nhận "75", "01:15", "00:01:15.5". Trả về giây, hoặc null nếu sai định dạng. */
export function parseTime(text: string | undefined | null): number | null {
  const cleaned = (text ?? '').trim().replace(',', '.');
  if (!/^(?:\d+:){0,2}\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const parts = cleaned.split(':').map(Number);
  if (parts.slice(1).some((p) => p >= 60)) return null;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

/** Đổi hai mốc người dùng nhập thành giây; để trống nghĩa là đầu file hoặc cuối file. */
export function resolveTrimRange(
  startText: string | undefined,
  endText: string | undefined,
  duration: number | null
): { start: number; end: number | null } {
  const start = startText?.trim() ? parseTime(startText) : 0;
  const end = endText?.trim() ? parseTime(endText) : duration;
  if (start === null || (endText?.trim() && end === null)) {
    throw new Error('Mốc thời gian không hợp lệ. Nhập dạng 01:15 hoặc 00:01:15.5.');
  }
  if (end !== null && end <= start) {
    throw new Error('Mốc kết thúc phải lớn hơn mốc bắt đầu.');
  }
  // Chừa 1 giây vì giao diện làm tròn thời lượng
  if (duration !== null && (start >= duration || (end !== null && end > duration + 1))) {
    throw new Error(`Mốc cắt vượt quá độ dài của file (${duration.toFixed(1)} giây).`);
  }
  return { start, end: end !== null && duration !== null ? Math.min(end, duration) : end };
}

export interface TrimArgsInput {
  input: string;
  output: string;
  start: number;
  end: number | null;
  mode: TrimMode;
  format: string;
  bitrate?: string;
}

export function encodeArgs(format: string, bitrate = '192'): string[] {
  switch (format) {
    case 'mp3':
      return ['-vn', '-c:a', 'libmp3lame', '-b:a', `${bitrate}k`];
    case 'm4a':
      return ['-vn', '-c:a', 'aac', '-b:a', `${bitrate}k`];
    case 'wav':
      return ['-vn'];
    default:
      return [];
  }
}

export function buildTrimArgs(t: TrimArgsInput): string[] {
  // -ss và -to phải cùng đứng trước -i. Nếu -to đứng sau, FFmpeg hiểu nó là độ dài.
  const args = ['-ss', String(t.start)];
  if (t.end !== null) args.push('-to', String(t.end));
  args.push('-i', t.input);

  const isAudio = ['mp3', 'm4a', 'wav'].includes(t.format);
  if (t.mode === 'nhanh' && !isAudio) {
    args.push('-c', 'copy', '-avoid_negative_ts', 'make_zero');
  } else {
    args.push(...encodeArgs(t.format, t.bitrate));
  }
  args.push(t.output);
  return args;
}

/** Thêm (1), (2)... thay vì ghi đè file đã có. */
export function uniquePath(target: string): string {
  const { dir, name, ext } = path.parse(target);
  let candidate = target;
  for (let i = 1; fs.existsSync(candidate); i++) {
    candidate = path.join(dir, `${name} (${i})${ext}`);
  }
  return candidate;
}
