import { ChildProcess, execFile, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { resolveBinary } from './binResolver';
import {
  buildDownloadArgs,
  buildVolumeArgs,
  FILE_MARKER,
  normalizeMediaUrl,
  VOLUME_SOURCE_TAG,
  volumeGain,
} from './lib/mediaArgs';
import { eachLine, killTree } from './lib/processUtils';
import { buildTrimArgs, encodeArgs, resolveTrimRange, uniquePath } from './lib/trimArgs';
import { computePeaks, fetchCapped, fetchRanges, WAVEFORM_SAMPLE_RATE } from './lib/waveform';
import {
  AddMediaTaskPayload,
  AppSettings,
  DownloadTask,
  MediaInfo,
  MediaToolPayload,
  MediaToolProgress,
  PendingMedia,
  QualityOption,
  WaveformResult,
} from './types';

function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || !Number.isFinite(seconds)) return '00:00';
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

function parseSizeToBytes(numStr: string, unit: string): number {
  const val = parseFloat(numStr);
  if (Number.isNaN(val)) return 0;
  const u = unit.toLowerCase();
  if (u.startsWith('g')) return Math.round(val * 1024 * 1024 * 1024);
  if (u.startsWith('m')) return Math.round(val * 1024 * 1024);
  if (u.startsWith('k')) return Math.round(val * 1024);
  return Math.round(val);
}

interface MediaJob {
  payload: AddMediaTaskPayload;
  task: DownloadTask;
  child: ChildProcess | null;
  /** Tăng mỗi lần chạy, tạm dừng hoặc hủy; kết quả của lần chạy cũ bị bỏ qua. */
  run: number;
  stopped: Promise<void>;
  /** File yt-dlp đang ghi dở, dọn khi người dùng hủy. */
  partials: Set<string>;
}

export interface MediaEngineHost {
  getSettings: () => AppSettings;
  savePending: (pending: PendingMedia[]) => void;
  onUpdate: () => void;
  onComplete: (task: DownloadTask) => void;
}

export class MediaEngine {
  private jobs = new Map<string, MediaJob>();
  private toolProcesses = new Map<ChildProcess, string>();
  private stopping = false;

  constructor(private host: MediaEngineHost) {}

  /** Mọi tác vụ chưa xong: đang chạy, đang chờ và tạm dừng. */
  getTasks(): DownloadTask[] {
    return Array.from(this.jobs.values(), (j) => ({ ...j.task }));
  }

  /** Nạp lại tác vụ dở của lần chạy trước ở trạng thái Tạm dừng. */
  restore(pending: PendingMedia[]) {
    for (const { payload, task } of pending) {
      this.jobs.set(task.id, {
        payload,
        task: { ...task, status: 'paused', downloadSpeed: 0, eta: '--' },
        child: null,
        run: 0,
        stopped: Promise.resolve(),
        partials: new Set(),
      });
    }
  }

  private savePending() {
    if (this.stopping) return;
    this.host.savePending(
      Array.from(this.jobs.values(), (j) => ({ payload: j.payload, task: j.task }))
    );
  }

  async analyzeUrl(url: string, allowPlaylist = false): Promise<MediaInfo> {
    const ytDlp = resolveBinary('yt-dlp.exe');
    if (!ytDlp) {
      throw new Error('Không tìm thấy yt-dlp.exe trên hệ thống.');
    }

    const args = [
      '--encoding',
      'utf-8',
      '--dump-single-json',
      '--no-warnings',
      '--skip-download',
      allowPlaylist ? '--flat-playlist' : '--no-playlist',
      '--',
      normalizeMediaUrl(url),
    ];

    const rawJson = await new Promise<string>((resolve, reject) => {
      const child = spawn(ytDlp, args, { windowsHide: true });
      let stdout = '';
      let stderr = '';
      child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
      child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0 && stdout.trim()) {
          resolve(stdout.trim());
        } else {
          reject(new Error(stderr.trim() || `yt-dlp thoát với mã lỗi ${code}`));
        }
      });
    });

    const data = JSON.parse(rawJson);
    const isPlaylist = data._type === 'playlist' && Array.isArray(data.entries);

    const heights = new Set<number>();
    if (Array.isArray(data.formats)) {
      for (const f of data.formats) {
        if (f.vcodec && f.vcodec !== 'none' && typeof f.height === 'number' && f.height >= 144) {
          heights.add(f.height);
        }
      }
    }

    const sortedHeights = Array.from(heights).sort((a, b) => b - a);
    const standardBuckets = [4320, 2160, 1440, 1080, 720, 480, 360, 240];
    const pickedHeights =
      sortedHeights.length > 0
        ? standardBuckets.filter((b) => sortedHeights.some((h) => h >= b * 0.9 && h <= b * 1.15))
        : [1080, 720, 480, 360];

    const finalHeights = pickedHeights.length > 0 ? pickedHeights : sortedHeights.slice(0, 6);

    const labelForHeight = (h: number) => {
      if (h >= 4320) return '8K Ultra HD (4320p)';
      if (h >= 2160) return '4K Ultra HD (2160p)';
      if (h >= 1440) return '2K QHD (1440p)';
      if (h >= 1080) return 'Full HD (1080p)';
      if (h >= 720) return 'HD (720p)';
      return `${h}p`;
    };

    const videoQualities: QualityOption[] = [
      { value: 'best', label: 'Tốt nhất tự động (Best Available)' },
      ...finalHeights.map((h) => ({ value: String(h), label: labelForHeight(h) })),
    ];

    const audioQualities: QualityOption[] = [
      { value: '320', label: '320 kbps (Chất lượng cao nhất)' },
      { value: '192', label: '192 kbps (Tiêu chuẩn)' },
      { value: '128', label: '128 kbps (Nhẹ)' },
    ];

    const subLangs = new Set<string>();
    if (data.subtitles && typeof data.subtitles === 'object') {
      Object.keys(data.subtitles).forEach((k) => subLangs.add(k));
    }
    if (data.automatic_captions && typeof data.automatic_captions === 'object') {
      ['vi', 'en'].forEach((k) => {
        if (data.automatic_captions[k]) subLangs.add(k);
      });
    }

    const thumbnail =
      data.thumbnail ||
      (Array.isArray(data.thumbnails) && data.thumbnails.length > 0
        ? data.thumbnails[data.thumbnails.length - 1]?.url
        : null);

    // Pick direct playable preview streams for audio waveform & video scrubbing
    let audioStreamUrl: string | null = null;
    let waveformAudioUrl: string | null = null;
    let waveformFilesize: number | null = null;
    let videoStreamUrl: string | null = null;
    let videoHasAudio = false;
    if (Array.isArray(data.formats)) {
      const httpFormats = data.formats.filter(
        (f: { url?: string; protocol?: string }) =>
          typeof f.url === 'string' &&
          f.url.startsWith('http') &&
          (!f.protocol || f.protocol === 'https' || f.protocol === 'http')
      );

      // Audio-only streams — ALWAYS prefer original/default track (avoid YouTube AI auto-dub tracks!)
      const allAudioOnly = httpFormats.filter(
        (f: { acodec?: string; vcodec?: string }) =>
          f.acodec && f.acodec !== 'none' && (!f.vcodec || f.vcodec === 'none')
      );

      const originalAudioOnly = allAudioOnly.filter(
        (f: { language_preference?: number; format_note?: string }) => {
          const note = (f.format_note || '').toLowerCase();
          return (
            (typeof f.language_preference === 'number' && f.language_preference > 0) ||
            note.includes('original') ||
            note.includes('default')
          );
        }
      );

      const audioOnly = originalAudioOnly.length > 0 ? originalAudioOnly : allAudioOnly;

      // Best playable audio-only stream (prefer m4a/mp4 for HTML5 <audio> playback)
      const audioCandidates = [...audioOnly].sort(
        (
          a: { abr?: number; ext?: string; language_preference?: number },
          b: { abr?: number; ext?: string; language_preference?: number }
        ) => {
          const prefDiff = (b.language_preference || 0) - (a.language_preference || 0);
          if (prefDiff !== 0) return prefDiff;
          const scoreA = (a.ext === 'm4a' ? 500 : 0) + (a.abr || 0);
          const scoreB = (b.ext === 'm4a' ? 500 : 0) + (b.abr || 0);
          return scoreB - scoreA;
        }
      );

      // Smallest / lowest-bitrate ORIGINAL audio-only stream for ultra-fast waveform scan (~48kbps)
      const smallestAudio = [...audioOnly].sort(
        (
          a: { abr?: number; filesize?: number; filesize_approx?: number },
          b: { abr?: number; filesize?: number; filesize_approx?: number }
        ) => {
          const sizeA = a.filesize || a.filesize_approx || (a.abr || 999) * 10000;
          const sizeB = b.filesize || b.filesize_approx || (b.abr || 999) * 10000;
          return sizeA - sizeB;
        }
      )[0];

      // 1) Try progressive MP4 (both audio + video, <= 720p) — only if no multi-language dub conflict
      const progressiveVideos = httpFormats
        .filter(
          (f: { acodec?: string; vcodec?: string; ext?: string }) =>
            f.acodec && f.acodec !== 'none' && f.vcodec && f.vcodec !== 'none' && f.ext === 'mp4'
        )
        .sort((a: { height?: number }, b: { height?: number }) => (a.height || 0) - (b.height || 0));

      const preferredProgressive =
        progressiveVideos.find((f: { height?: number }) => (f.height || 0) >= 360 && (f.height || 0) <= 720) ||
        progressiveVideos[progressiveVideos.length - 1] ||
        null;

      // 2) Fallback to DASH video-only H.264/MP4 (360p-720p) paired with our original audioStreamUrl!
      //    (Most modern YouTube & multi-audio videos only serve DASH video-only streams)
      const dashVideoOnly = httpFormats
        .filter(
          (f: { acodec?: string; vcodec?: string; ext?: string }) =>
            f.vcodec && f.vcodec !== 'none' && (!f.acodec || f.acodec === 'none') && (f.ext === 'mp4' || f.ext === 'webm')
        )
        .sort((a: { height?: number; vcodec?: string; ext?: string }, b: { height?: number; vcodec?: string; ext?: string }) => {
          const avcA = (a.vcodec || '').startsWith('avc1') ? 1000 : a.ext === 'mp4' ? 500 : 0;
          const avcB = (b.vcodec || '').startsWith('avc1') ? 1000 : b.ext === 'mp4' ? 500 : 0;
          if (avcA !== avcB) return avcB - avcA;
          return (a.height || 0) - (b.height || 0);
        });

      const preferredDash =
        dashVideoOnly.find((f: { height?: number }) => (f.height || 0) >= 360 && (f.height || 0) <= 720) ||
        dashVideoOnly[0] ||
        null;

      if (preferredProgressive && originalAudioOnly.length === 0) {
        videoStreamUrl = preferredProgressive.url || null;
        videoHasAudio = true;
      } else if (preferredDash) {
        videoStreamUrl = preferredDash.url || null;
        videoHasAudio = false;
      } else if (preferredProgressive) {
        videoStreamUrl = preferredProgressive.url || null;
        videoHasAudio = true;
      }

      audioStreamUrl = audioCandidates[0]?.url || (videoHasAudio ? videoStreamUrl : null) || (typeof data.url === 'string' ? data.url : null);
      waveformAudioUrl = smallestAudio?.url || audioStreamUrl;
      waveformFilesize = smallestAudio?.filesize || smallestAudio?.filesize_approx || null;
    } else if (typeof data.url === 'string') {
      audioStreamUrl = data.url;
      waveformAudioUrl = data.url;
      videoStreamUrl = data.url;
      videoHasAudio = true;
    }

    return {
      id: String(data.id || Date.now()),
      title: String(data.title || 'Untitled Media'),
      thumbnail,
      duration: typeof data.duration === 'number' ? data.duration : null,
      durationText: formatDuration(data.duration),
      uploader: String(data.uploader || data.channel || data.extractor_key || 'Unknown'),
      webpageUrl: String(data.webpage_url || url),
      extractor: String(data.extractor_key || data.extractor || 'Media'),
      isPlaylist,
      playlistCount: isPlaylist ? data.entries.length : undefined,
      audioStreamUrl,
      waveformAudioUrl,
      waveformFilesize,
      videoStreamUrl,
      videoHasAudio,
      videoQualities,
      audioQualities,
      subtitles: Array.from(subLangs).slice(0, 15),
    };
  }

  private async fetchAudioFast(url: string, knownSize?: number | null): Promise<Buffer | null> {
    const headers = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    };

    try {
      const signal = AbortSignal.timeout(20000);
      let totalSize = knownSize && knownSize > 0 ? knownSize : 0;
      if (!totalSize) {
        const head = await fetch(url, { method: 'HEAD', headers, signal });
        totalSize = Number(head.headers.get('content-length') || 0);
      }

      // Cap download at 15MB so huge multi-hour streams never stall
      const maxBytes = 15 * 1024 * 1024;
      const targetSize = Math.min(totalSize, maxBytes);

      // Parallel 8-chunk Range fetch bypasses YouTube's single-stream throttle (~0.5-1.5s for 15min!)
      if (targetSize >= 256 * 1024) {
        return await fetchRanges(url, headers, targetSize, signal);
      }
      return await fetchCapped(url, headers, maxBytes, signal);
    } catch {
      return null;
    }
  }

  async extractWaveform(audioUrl: string, bars = 8000, filesize?: number | null): Promise<WaveformResult> {
    const empty: WaveformResult = { peaks: [], decodedSeconds: 0 };
    const ffmpeg = resolveBinary('ffmpeg.exe');
    if (!ffmpeg || !/^https?:\/\//i.test(audioUrl)) return empty;

    // 1. Download tiny low-bitrate audio into RAM in parallel (~0.5-1.5s)
    const audioBuf = await this.fetchAudioFast(audioUrl, filesize);

    // 2. Decode locally via FFmpeg (~0.1-0.2s)
    return new Promise<WaveformResult>((resolve) => {
      const args = [
        '-v',
        'error',
        '-i',
        audioBuf ? 'pipe:0' : audioUrl,
        '-vn',
        '-ac',
        '1',
        '-ar',
        String(WAVEFORM_SAMPLE_RATE),
        '-f',
        's16le',
        'pipe:1',
      ];

      const child = spawn(ffmpeg, args, { windowsHide: true });
      const chunks: Buffer[] = [];
      let done = false;

      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const buf = Buffer.concat(chunks);
        resolve({
          peaks: computePeaks(buf, bars),
          decodedSeconds: buf.length / 2 / WAVEFORM_SAMPLE_RATE,
        });
      };

      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // ignore
        }
        finish();
      }, 12000);

      child.stdout.on('data', (c: Buffer) => chunks.push(c));
      child.on('close', finish);
      child.on('error', () => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          resolve(empty);
        }
      });

      if (audioBuf) {
        child.stdin.on('error', () => {});
        child.stdin.end(audioBuf);
      }
    });
  }

  addTask(payload: AddMediaTaskPayload): DownloadTask {
    const settings = this.host.getSettings();
    const clean = { ...payload, url: normalizeMediaUrl(payload.url) };
    // Báo mốc cắt sai ngay lúc thêm, không chờ tới lượt chạy
    resolveTrimRange(clean.trimStart, clean.trimEnd, null);

    const isAudio = ['mp3', 'm4a', 'wav'].includes(clean.format);
    const qualityTag = isAudio
      ? `${clean.format.toUpperCase()} ${clean.quality}k`
      : `${clean.format.toUpperCase()} ${clean.quality === 'best' ? 'BEST' : `${clean.quality}p`}`;

    const task: DownloadTask = {
      id: `yt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      engine: 'yt-dlp',
      name: clean.title || clean.url,
      url: clean.url,
      status: 'waiting',
      totalLength: 0,
      completedLength: 0,
      downloadSpeed: 0,
      uploadSpeed: 0,
      progress: 0,
      eta: '--',
      dir: clean.dir || settings.downloadDir,
      thumbnail: clean.thumbnail || undefined,
      formatLabel: qualityTag,
      createdAt: Date.now(),
    };
    this.jobs.set(task.id, {
      payload: clean,
      task,
      child: null,
      run: 0,
      stopped: Promise.resolve(),
      partials: new Set(),
    });
    this.schedule();
    return { ...task };
  }

  /** Chạy các tác vụ đang chờ cho tới khi đủ số tác vụ đồng thời trong Cài đặt. */
  schedule() {
    if (this.stopping) return;
    const max = this.host.getSettings().maxConcurrentDownloads;
    let active = 0;
    for (const job of this.jobs.values()) if (job.task.status === 'active') active++;
    for (const job of this.jobs.values()) {
      if (active >= max) break;
      if (job.task.status !== 'waiting') continue;
      active++;
      job.task.status = 'active';
      job.task.eta = 'Đang khởi tạo...';
      void this.runJob(job);
    }
    this.savePending();
    this.host.onUpdate();
  }

  private async runJob(job: MediaJob) {
    const run = ++job.run;
    const { task, payload } = job;
    try {
      // Lần chạy trước có thể chưa thoát hẳn và còn giữ file .part
      await job.stopped;
      if (job.run !== run) return;

      const files = await this.runYtDlp(job, run);
      if (job.run !== run) return;

      const gain = volumeGain(payload.volumePercent);
      if (gain !== null) {
        task.progress = 99;
        task.downloadSpeed = 0;
        task.eta = 'Đang chỉnh âm lượng...';
        this.host.onUpdate();
        for (const file of files) {
          const done = await this.applyVolume(job, file, gain);
          if (job.run !== run) return;
          task.filePath = done;
          task.name = path.basename(done);
        }
      }

      task.status = 'complete';
      task.progress = 100;
      task.completedLength = task.totalLength || task.completedLength;
      task.eta = 'Xong';
    } catch (err) {
      if (job.run !== run) return;
      task.status = 'error';
      task.eta = 'Lỗi';
      task.errorMessage = (err instanceof Error ? err.message : String(err)).slice(-240);
    }
    task.downloadSpeed = 0;
    this.jobs.delete(task.id);
    this.host.onComplete({ ...task });
    this.schedule();
  }

  private async runYtDlp(job: MediaJob, run: number): Promise<string[]> {
    const { task, payload } = job;
    const ytDlp = resolveBinary('yt-dlp.exe');
    if (!ytDlp) throw new Error('Không tìm thấy yt-dlp.exe.');
    const ffmpeg = resolveBinary('ffmpeg.exe');
    fs.mkdirSync(task.dir, { recursive: true });

    const files: string[] = [];
    const handleLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed || job.run !== run) return;

      if (trimmed.startsWith(FILE_MARKER)) {
        const file = trimmed.slice(FILE_MARKER.length);
        files.push(file);
        task.filePath = file;
        task.name = path.basename(file);
        return;
      }

      const destMatch = trimmed.match(/^\[download\] Destination: (.+)$/);
      if (destMatch) {
        job.partials.add(destMatch[1]);
        if (!payload.title) task.name = path.basename(destMatch[1]);
      }

      // Parse progress: [download]  42.3% of ~ 125.40MiB at   12.30MiB/s ETA 00:08
      const progMatch = trimmed.match(
        /\[download\]\s+(\d+(?:\.\d+)?)%\s+of\s+~?\s*([\d.]+)([KMG]?i?B)(?:\s+at\s+([\d.]+)([KMG]?i?B)\/s)?(?:\s+ETA\s+(\S+))?/i
      );
      if (progMatch) {
        const pct = parseFloat(progMatch[1]);
        const total = parseSizeToBytes(progMatch[2], progMatch[3]);
        task.progress = Math.min(99.9, Number(pct.toFixed(1)));
        task.totalLength = total;
        task.completedLength = Math.round((total * pct) / 100);
        task.downloadSpeed =
          progMatch[4] && progMatch[5] ? parseSizeToBytes(progMatch[4], progMatch[5]) : 0;
        task.eta = progMatch[6] || '--';
        return;
      }

      if (trimmed.includes('[Merger]') || trimmed.includes('[ExtractAudio]')) {
        task.progress = 99;
        task.downloadSpeed = 0;
        task.eta = 'Đang ghép/chuyển đổi FFmpeg...';
        this.host.onUpdate();
      }
    };

    await this.runChild(
      job,
      ytDlp,
      buildDownloadArgs(payload, {
        dir: task.dir,
        ffmpegDir: ffmpeg ? path.dirname(ffmpeg) : undefined,
        speedLimitKbps: this.host.getSettings().speedLimitKbps,
      }),
      handleLine
    );
    return files;
  }

  /** Ghi bản đã chỉnh ra file tạm rồi mới đổi tên, nên bị ngắt giữa chừng vẫn chạy lại được. */
  private async applyVolume(job: MediaJob, source: string, gain: number): Promise<string> {
    const ffmpeg = resolveBinary('ffmpeg.exe');
    if (!ffmpeg) throw new Error('Không tìm thấy ffmpeg.exe để chỉnh âm lượng.');
    const { dir, name, ext } = path.parse(source);
    const base = name.endsWith(VOLUME_SOURCE_TAG) ? name.slice(0, -VOLUME_SOURCE_TAG.length) : name;
    const temp = path.join(dir, `${base}.tam${ext}`);
    job.partials.add(source);
    job.partials.add(temp);
    await this.runChild(
      job,
      ffmpeg,
      ['-v', 'error', '-nostdin', ...buildVolumeArgs(source, temp, gain, job.payload.quality)],
      () => {}
    );
    const output = uniquePath(path.join(dir, `${base}${ext}`));
    fs.renameSync(temp, output);
    fs.rmSync(source, { force: true });
    return output;
  }

  private runChild(
    job: MediaJob,
    exe: string,
    args: string[],
    onLine: (line: string) => void
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      job.child = child;
      let lastError = '';
      eachLine(child.stdout, onLine);
      eachLine(child.stderr, (line) => {
        if (line.trim()) lastError = line.trim();
      });
      child.on('error', reject);
      child.on('close', (code) => {
        if (job.child === child) job.child = null;
        if (code === 0) resolve();
        else reject(new Error(lastError || `${path.basename(exe)} thoát với mã ${code}`));
      });
    });
  }

  private stopJob(job: MediaJob): Promise<void> {
    job.run++;
    if (job.child) job.stopped = killTree(job.child);
    return job.stopped;
  }

  async pauseTask(id: string) {
    const job = this.jobs.get(id);
    if (!job || job.task.status === 'paused') return;
    job.task.status = 'paused';
    job.task.downloadSpeed = 0;
    job.task.eta = '--';
    const stopped = this.stopJob(job);
    this.schedule();
    await stopped;
  }

  resumeTask(id: string) {
    const job = this.jobs.get(id);
    if (!job || job.task.status !== 'paused') return;
    job.task.status = 'waiting';
    this.schedule();
  }

  /** Hủy tác vụ và dọn các file đang tải dở của chính nó. */
  async cancelTask(id: string) {
    const job = this.jobs.get(id);
    if (!job) return;
    this.jobs.delete(id);
    const stopped = this.stopJob(job);
    this.schedule();
    await stopped;
    for (const file of job.partials) {
      const leftovers = [`${file}.part`, `${file}.ytdl`];
      // File trung gian do app đặt tên: luồng riêng (.f137.mp4) hoặc bản chưa chỉnh âm lượng
      if (/\.(f\d+[\w-]*|goc|tam)\.\w+$/.test(file)) leftovers.push(file);
      for (const leftover of leftovers) {
        try {
          fs.rmSync(leftover, { force: true });
        } catch {
          // file còn bị giữ thì để lại
        }
      }
    }
  }

  /** Gọi khi thoát app: lưu tác vụ dở rồi tắt mọi tiến trình do app mở. */
  async stopAll(): Promise<void> {
    this.savePending();
    this.stopping = true;
    const tools = Array.from(this.toolProcesses, async ([child, output]) => {
      await killTree(child);
      fs.rmSync(output, { force: true });
    });
    await Promise.allSettled([...Array.from(this.jobs.values(), (j) => this.stopJob(j)), ...tools]);
  }

  /** Độ dài file tính bằng giây, null nếu không đọc được. */
  probeDuration(filePath: string): Promise<number | null> {
    const ffprobe = resolveBinary('ffprobe.exe');
    if (!ffprobe) return Promise.resolve(null);
    return new Promise((resolve) => {
      execFile(
        ffprobe,
        ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', filePath],
        { windowsHide: true, timeout: 15000 },
        (err, stdout) => {
          const seconds = parseFloat(stdout);
          resolve(!err && Number.isFinite(seconds) && seconds > 0 ? seconds : null);
        }
      );
    });
  }

  async runFfmpegTool(
    payload: MediaToolPayload,
    onProgress: (p: MediaToolProgress) => void
  ): Promise<string> {
    const ffmpeg = resolveBinary('ffmpeg.exe');
    if (!ffmpeg) {
      throw new Error('Không tìm thấy ffmpeg.exe.');
    }

    const duration = await this.probeDuration(payload.inputPath);
    const { dir, name } = path.parse(payload.inputPath);
    const suffix =
      payload.action === 'trim'
        ? '_trimmed'
        : payload.action === 'extract-audio'
        ? '_audio'
        : '_converted';
    const outputPath = uniquePath(
      path.join(payload.outputDir || dir, `${name}${suffix}.${payload.targetFormat}`)
    );

    let toolArgs: string[];
    let expected = duration;
    if (payload.action === 'trim') {
      const { start, end } = resolveTrimRange(payload.trimStart, payload.trimEnd, duration);
      expected = end === null ? null : end - start;
      toolArgs = buildTrimArgs({
        input: payload.inputPath,
        output: outputPath,
        start,
        end,
        mode: payload.trimMode ?? 'chinh_xac',
        format: payload.targetFormat,
        bitrate: payload.audioBitrate,
      });
    } else {
      toolArgs = [
        '-i',
        payload.inputPath,
        ...encodeArgs(payload.targetFormat, payload.audioBitrate),
        outputPath,
      ];
    }

    const jobId = `ff-${Date.now()}`;
    const report = (p: Partial<MediaToolProgress>) =>
      onProgress({ jobId, status: 'running', percent: 0, stage: 'Đang xử lý bằng FFmpeg...', ...p });
    report({});

    // -n: không bao giờ ghi đè, kể cả khi file vừa xuất hiện sau lúc chọn tên
    const child = spawn(
      ffmpeg,
      ['-n', '-nostdin', '-v', 'error', '-nostats', '-progress', 'pipe:1', ...toolArgs],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    this.toolProcesses.set(child, outputPath);
    let lastErr = '';

    eachLine(child.stdout, (line) => {
      const match = line.match(/^out_time_us=(\d+)/);
      if (!match) return;
      const seconds = Number(match[1]) / 1e6;
      report({
        percent: expected ? Math.min(99, Math.round((seconds / expected) * 100)) : 0,
        stage: `Đang xử lý (${formatDuration(seconds)}${expected ? ` / ${formatDuration(expected)}` : ''})...`,
      });
    });
    eachLine(child.stderr, (line) => {
      if (line.trim()) lastErr = line.trim();
    });

    const fail = (message: string) => {
      this.toolProcesses.delete(child);
      if (this.stopping) return;
      report({ status: 'error', stage: 'Lỗi FFmpeg', error: message.slice(-240) });
    };
    child.on('error', (err) => fail(err.message));
    child.on('close', (code) => {
      if (code === 0) {
        this.toolProcesses.delete(child);
        report({ status: 'complete', percent: 100, stage: 'Hoàn thành!', outputPath });
      } else {
        fail(lastErr || `FFmpeg thoát với mã ${code}`);
      }
    });

    return jobId;
  }
}
