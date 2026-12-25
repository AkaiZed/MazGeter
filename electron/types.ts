export type TaskEngine = 'aria2' | 'yt-dlp';

export type TaskStatus =
  | 'active'
  | 'waiting'
  | 'paused'
  | 'complete'
  | 'error'
  | 'removed';

export interface DownloadTask {
  id: string;
  engine: TaskEngine;
  name: string;
  url: string;
  status: TaskStatus;
  totalLength: number;
  completedLength: number;
  downloadSpeed: number; // bytes/sec
  uploadSpeed: number;   // bytes/sec
  progress: number;      // 0 - 100
  eta: string;
  dir: string;
  filePath?: string;
  thumbnail?: string;
  formatLabel?: string;
  connections?: number;
  errorMessage?: string;
  createdAt: number;
}

export interface GlobalStats {
  downloadSpeed: number;
  uploadSpeed: number;
  activeCount: number;
  waitingCount: number;
  stoppedCount: number;
}

export interface TasksUpdate {
  tasks: DownloadTask[];
  stats: GlobalStats;
  aria2: EngineStatus;
}

export interface QualityOption {
  value: string;
  label: string;
  ext?: string;
  filesize?: number | null;
}

export interface MediaInfo {
  id: string;
  title: string;
  thumbnail: string | null;
  duration: number | null;
  durationText: string;
  uploader: string;
  webpageUrl: string;
  extractor: string;
  isPlaylist: boolean;
  playlistCount?: number;
  audioStreamUrl?: string | null;
  waveformAudioUrl?: string | null;
  waveformFilesize?: number | null;
  videoStreamUrl?: string | null;
  videoHasAudio?: boolean;
  videoQualities: QualityOption[];
  audioQualities: QualityOption[];
  subtitles: string[];
}

export interface AddMediaTaskPayload {
  url: string;
  title?: string;
  thumbnail?: string | null;
  format: 'mp4' | 'mp3' | 'mkv' | 'm4a' | 'wav';
  quality: string; // e.g., '2160', '1080', '720', 'best', '320', '192'
  dir?: string;
  downloadSubtitles?: boolean;
  subtitleLang?: string;
  trimStart?: string; // HH:MM:SS or MM:SS
  trimEnd?: string;
  volumePercent?: number; // 0 - 200 (default 100)
  isPlaylist?: boolean;
}

/** Tác vụ yt-dlp chưa xong, lưu lại để tiếp tục ở lần mở sau. */
export interface PendingMedia {
  payload: AddMediaTaskPayload;
  task: DownloadTask;
}

export interface AddAria2TaskPayload {
  urls: string[];
  dir?: string;
  out?: string;
  split?: number;
  userAgent?: string;
  referer?: string;
}

export interface AppSettings {
  downloadDir: string;
  maxConcurrentDownloads: number;
  aria2Split: number;
  speedLimitKbps: number; // 0 = unlimited
  theme: 'dark' | 'light';
}

export interface EngineStatus {
  ready: boolean;
  starting: boolean;
  error: string | null;
}

export interface WaveformResult {
  peaks: number[];
  /** Số giây thật sự đã quét; file dài chỉ quét được phần đầu. */
  decodedSeconds: number;
}

export interface BinaryInfo {
  name: string;
  path: string | null;
  available: boolean;
  version?: string;
}

export interface BinaryStatus {
  aria2c: BinaryInfo;
  ytDlp: BinaryInfo;
  ffmpeg: BinaryInfo;
  ffprobe: BinaryInfo;
}

export interface MediaToolPayload {
  inputPath: string;
  outputDir?: string;
  action: 'convert' | 'extract-audio' | 'trim';
  targetFormat: 'mp4' | 'mp3' | 'mkv' | 'webm' | 'wav' | 'm4a';
  trimStart?: string;
  trimEnd?: string;
  /** nhanh: sao chép, có thể lệch vài giây. chinh_xac: mã hóa lại. */
  trimMode?: 'nhanh' | 'chinh_xac';
  audioBitrate?: string;
}

export interface MediaToolProgress {
  jobId: string;
  status: 'running' | 'complete' | 'error';
  percent: number;
  stage: string;
  outputPath?: string;
  error?: string;
}
