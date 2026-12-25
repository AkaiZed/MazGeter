import path from 'path';
import { AddMediaTaskPayload } from '../types';
import { resolveTrimRange } from './trimArgs';

/** Dòng yt-dlp in ra khi đã có file cuối cùng. */
export const FILE_MARKER = 'MGFILE:';
/** Đuôi tên của file chưa chỉnh âm lượng, bị xóa sau khi chỉnh xong. */
export const VOLUME_SOURCE_TAG = '.goc';

/** Chỉ nhận http/https. Thiếu "https://" thì tự thêm khi trông giống tên miền. */
export function normalizeMediaUrl(input: string): string {
  const text = input.trim();
  const withScheme = /^[a-z0-9][\w-]*(\.[\w-]+)+([/?#:]|$)/i.test(text) ? `https://${text}` : text;
  try {
    const url = new URL(withScheme);
    if (url.protocol === 'http:' || url.protocol === 'https:') return withScheme;
  } catch {
    // báo lỗi bên dưới
  }
  throw new Error('Chỉ hỗ trợ đường dẫn bắt đầu bằng http:// hoặc https://.');
}

export function volumeGain(percent: number | undefined): number | null {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return null;
  const rounded = Math.max(0, Math.min(200, Math.round(percent)));
  return rounded === 100 ? null : rounded / 100;
}

export function buildDownloadArgs(
  payload: AddMediaTaskPayload,
  opts: { dir: string; ffmpegDir?: string; speedLimitKbps: number }
): string[] {
  const isAudio = ['mp3', 'm4a', 'wav'].includes(payload.format);

  // Đoạn cắt và bản đổi âm lượng có tên riêng. Trùng tên với bản đầy đủ thì yt-dlp sẽ bỏ qua, không tải.
  let tag = '';
  const trimmed = Boolean(payload.trimStart?.trim() || payload.trimEnd?.trim());
  if (trimmed) {
    const { start, end } = resolveTrimRange(payload.trimStart, payload.trimEnd, null);
    tag += ` [${start}s-${end === null ? 'het' : `${end}s`}]`;
  }
  const gain = volumeGain(payload.volumePercent);
  if (gain !== null) tag += ` [am luong ${Math.round(gain * 100)}]${VOLUME_SOURCE_TAG}`;

  // Trong mẫu tên của yt-dlp, dấu % phải viết thành %%
  const dir = opts.dir.replace(/%/g, '%%');
  const template = payload.isPlaylist
    ? path.join(dir, '%(playlist_title)s', `%(playlist_index)02d - %(title).120s${tag}.%(ext)s`)
    : path.join(dir, `%(title).140s${tag}.%(ext)s`);

  const args = [
    '--encoding',
    'utf-8',
    '--newline',
    '--no-warnings',
    '--no-quiet',
    '--progress',
    '--continue',
    '--print',
    `after_move:${FILE_MARKER}%(filepath)s`,
    '-o',
    template,
  ];
  if (!payload.isPlaylist) args.push('--no-playlist');
  if (opts.ffmpegDir) args.push('--ffmpeg-location', opts.ffmpegDir);
  if (opts.speedLimitKbps > 0) args.push('--limit-rate', `${opts.speedLimitKbps}K`);

  if (isAudio) {
    args.push(
      '-f',
      'bestaudio/best',
      '-x',
      '--audio-format',
      payload.format,
      '--audio-quality',
      `${payload.quality || '192'}K`
    );
  } else {
    const h = payload.quality && payload.quality !== 'best' ? payload.quality : null;
    args.push(
      '-f',
      h
        ? `bestvideo[height<=${h}]+bestaudio/best[height<=${h}]/best`
        : 'bestvideo+bestaudio/best',
      '--merge-output-format',
      payload.format
    );
  }

  if (payload.downloadSubtitles) {
    args.push(
      '--write-subs',
      '--write-auto-subs',
      '--sub-langs',
      payload.subtitleLang || 'vi,en',
      '--convert-subs',
      'srt'
    );
  }

  if (trimmed) {
    const { start, end } = resolveTrimRange(payload.trimStart, payload.trimEnd, null);
    args.push('--download-sections', `*${start}-${end ?? 'inf'}`, '--force-keyframes-at-cuts');
  }

  // "--" để địa chỉ không bao giờ bị hiểu là tùy chọn
  args.push('--', normalizeMediaUrl(payload.url));
  return args;
}

export function buildVolumeArgs(
  input: string,
  output: string,
  gain: number,
  audioQuality: string
): string[] {
  const ext = path.extname(output).slice(1).toLowerCase();
  const codec: Record<string, string[]> = {
    mp3: ['libmp3lame', '-b:a', `${audioQuality}k`],
    m4a: ['aac', '-b:a', `${audioQuality}k`],
    wav: ['pcm_s16le'],
    webm: ['libopus'],
  };
  return [
    '-y',
    '-i',
    input,
    '-map',
    '0:v?',
    '-map',
    '0:a?',
    '-map',
    '0:s?',
    '-c',
    'copy',
    '-c:a',
    ...(codec[ext] ?? ['aac', '-b:a', '192k']),
    '-af',
    `volume=${gain}`,
    output,
  ];
}
