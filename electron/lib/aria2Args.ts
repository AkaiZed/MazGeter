/** aria2 từ chối chạy (mã 28) nếu số kết nối tới một máy chủ vượt quá 16. */
const MAX_PER_SERVER = 16;
const MAX_SPLIT = 64;
const DEFAULT_SPLIT = 16;

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'string' && value.trim() === '' ? NaN : Number(value ?? NaN);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function clampThreads(value: unknown): { split: number; perServer: number } {
  const split = clampInt(value, 1, MAX_SPLIT, DEFAULT_SPLIT);
  return { split, perServer: Math.min(MAX_PER_SERVER, split) };
}

export interface Aria2ArgsInput {
  port: number;
  /** File cấu hình tạm chứa rpc-secret, để mật khẩu không nằm trên dòng lệnh. */
  confPath: string;
  sessionFile: string;
  settings: {
    downloadDir: string;
    maxConcurrentDownloads: number;
    aria2Split: number;
    speedLimitKbps: number;
  };
}

export function buildAria2Args({ port, confPath, sessionFile, settings }: Aria2ArgsInput): string[] {
  const { split, perServer } = clampThreads(settings.aria2Split);
  const args = [
    `--conf-path=${confPath}`,
    '--enable-rpc=true',
    '--rpc-listen-all=false',
    `--rpc-listen-port=${port}`,
    `--dir=${settings.downloadDir}`,
    `--max-concurrent-downloads=${settings.maxConcurrentDownloads}`,
    `--split=${split}`,
    `--max-connection-per-server=${perServer}`,
    '--min-split-size=1M',
    '--continue=true',
    '--auto-file-renaming=true',
    '--allow-overwrite=false',
    `--save-session=${sessionFile}`,
    `--input-file=${sessionFile}`,
    '--save-session-interval=30',
    '--bt-enable-lpd=true',
    '--enable-dht=true',
    '--enable-peer-exchange=true',
    '--seed-time=0',
    '--quiet=true',
  ];
  if (settings.speedLimitKbps > 0) {
    args.push(`--max-overall-download-limit=${settings.speedLimitKbps}K`);
  }
  return args;
}
