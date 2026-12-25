import { ChildProcess, spawn } from 'child_process';
import { randomBytes } from 'crypto';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { resolveBinary } from './binResolver';
import { buildAria2Args, clampThreads } from './lib/aria2Args';
import { killTree } from './lib/processUtils';
import {
  AddAria2TaskPayload,
  AppSettings,
  DownloadTask,
  EngineStatus,
  TaskStatus,
} from './types';

interface Aria2RpcResponse<T = unknown> {
  id: string;
  jsonrpc: string;
  result?: T;
  error?: { code: number; message: string };
}

interface Aria2RawTask {
  gid: string;
  status: string;
  totalLength: string;
  completedLength: string;
  downloadSpeed: string;
  uploadSpeed: string;
  connections?: string;
  dir: string;
  errorMessage?: string;
  bittorrent?: {
    info?: { name?: string };
  };
  files?: Array<{
    path?: string;
    uris?: Array<{ uri?: string }>;
  }>;
}

async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

export class Aria2Engine {
  private proc: ChildProcess | null = null;
  // Cổng và mật khẩu đổi mỗi lần chạy, để trang web hay chương trình khác không đoán được
  private rpcPort = 0;
  private rpcSecret = '';
  private ready = false;
  private stopped = false;
  private starting: Promise<boolean> | null = null;
  private lastError: string | null = null;
  private userDataDir: string;
  private sessionFile: string;

  constructor(userDataDir: string) {
    this.userDataDir = userDataDir;
    this.sessionFile = path.join(userDataDir, 'aria2.session');
  }

  start(settings: AppSettings): Promise<boolean> {
    if (this.ready) return Promise.resolve(true);
    this.starting ??= this.startWithRetry(settings).finally(() => {
      this.starting = null;
    });
    return this.starting;
  }

  private async startWithRetry(settings: AppSettings): Promise<boolean> {
    const aria2Path = resolveBinary('aria2c.exe');
    if (!aria2Path) {
      this.lastError = 'Không tìm thấy aria2c.exe.';
      return false;
    }
    try {
      fs.mkdirSync(this.userDataDir, { recursive: true });
      if (!fs.existsSync(this.sessionFile)) fs.writeFileSync(this.sessionFile, '', 'utf8');
      // Cổng có thể bị chương trình khác chiếm ngay sau khi chọn, nên thử lại vài lần
      for (let attempt = 0; attempt < 3 && !this.stopped; attempt++) {
        if (await this.launch(aria2Path, settings)) {
          this.lastError = null;
          return true;
        }
      }
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
    }
    console.error('[Aria2Engine] start failed:', this.lastError);
    return false;
  }

  private async launch(aria2Path: string, settings: AppSettings): Promise<boolean> {
    this.rpcPort = await findFreePort();
    this.rpcSecret = randomBytes(32).toString('hex');
    const confPath = path.join(this.userDataDir, `aria2-${randomBytes(6).toString('hex')}.conf`);
    fs.writeFileSync(confPath, `rpc-secret=${this.rpcSecret}\n`, { encoding: 'utf8', mode: 0o600 });

    let output = '';
    let exited = false;
    const proc = spawn(
      aria2Path,
      buildAria2Args({ port: this.rpcPort, confPath, sessionFile: this.sessionFile, settings }),
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    const collect = (chunk: Buffer) => {
      if (output.length < 8000) output += chunk.toString();
    };
    proc.stdout.on('data', collect);
    proc.stderr.on('data', collect);
    proc.on('error', (err) => {
      exited = true;
      output += err.message;
    });
    proc.on('exit', (code) => {
      exited = true;
      if (this.proc !== proc) return;
      if (this.ready) this.lastError = `aria2c dừng đột ngột (mã ${code}).`;
      this.ready = false;
      this.proc = null;
    });
    this.proc = proc;

    try {
      for (let i = 0; i < 25 && !exited; i++) {
        try {
          await this.rpc('aria2.getVersion');
          if (this.proc !== proc) return false;
          this.ready = true;
          return true;
        } catch {
          await new Promise((r) => setTimeout(r, 200));
        }
      }
      const reason = output
        .split(/\r?\n/)
        .filter((l) => /errorCode|error/i.test(l))
        .pop();
      this.lastError = `Không khởi động được aria2c. ${(reason || output).trim().slice(0, 240)}`.trim();
      if (this.proc === proc) this.proc = null;
      await killTree(proc);
      return false;
    } finally {
      fs.rmSync(confPath, { force: true });
    }
  }

  /** Lưu phiên rồi mới tắt, để lượt tải dở còn nguyên ở lần mở sau. */
  async stop(): Promise<void> {
    this.stopped = true;
    const proc = this.proc;
    if (!proc) return;
    if (this.ready) {
      this.ready = false;
      await this.rpc('aria2.saveSession').catch(() => {});
      await this.rpc('aria2.forceShutdown').catch(() => {});
      for (let i = 0; i < 30 && proc.exitCode === null; i++) {
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    this.proc = null;
    await killTree(proc);
  }

  isReady(): boolean {
    return this.ready;
  }

  getStatus(): EngineStatus {
    return { ready: this.ready, starting: this.starting !== null, error: this.lastError };
  }

  private assertReady() {
    if (!this.ready) {
      throw new Error(this.lastError || 'aria2c chưa sẵn sàng, hãy thử lại sau vài giây.');
    }
  }

  private async rpc<T = unknown>(method: string, params: unknown[] = []): Promise<T> {
    const payload = {
      jsonrpc: '2.0',
      id: `mg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      method,
      params: [`token:${this.rpcSecret}`, ...params],
    };

    const res = await fetch(`http://127.0.0.1:${this.rpcPort}/jsonrpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      throw new Error(`aria2 RPC HTTP ${res.status}`);
    }
    const json = (await res.json()) as Aria2RpcResponse<T>;
    if (json.error) {
      throw new Error(json.error.message || 'aria2 RPC error');
    }
    return json.result as T;
  }

  async applySettings(settings: AppSettings) {
    if (!this.ready) return;
    try {
      await this.rpc('aria2.changeGlobalOption', [
        {
          dir: settings.downloadDir,
          'max-concurrent-downloads': String(settings.maxConcurrentDownloads),
          'max-overall-download-limit':
            settings.speedLimitKbps > 0 ? `${settings.speedLimitKbps}K` : '0',
        },
      ]);
    } catch (err) {
      console.error('[Aria2Engine] applySettings error:', err);
    }
  }

  async addUri(payload: AddAria2TaskPayload, defaultSettings: AppSettings): Promise<string> {
    this.assertReady();
    const { split, perServer } = clampThreads(payload.split || defaultSettings.aria2Split);
    const options: Record<string, string> = {
      dir: payload.dir || defaultSettings.downloadDir,
      split: String(split),
      'max-connection-per-server': String(perServer),
    };
    if (payload.out) options.out = payload.out;
    if (payload.userAgent) options['user-agent'] = payload.userAgent;
    if (payload.referer) options.referer = payload.referer;

    return this.rpc<string>('aria2.addUri', [payload.urls, options]);
  }

  async addTorrent(torrentFilePath: string, dir?: string): Promise<string> {
    this.assertReady();
    const b64 = fs.readFileSync(torrentFilePath).toString('base64');
    const options: Record<string, string> = {};
    if (dir) options.dir = dir;
    return this.rpc<string>('aria2.addTorrent', [b64, [], options]);
  }

  async pause(gid: string) {
    if (!this.ready) return;
    await this.rpc('aria2.forcePause', [gid]);
  }

  async resume(gid: string) {
    if (!this.ready) return;
    await this.rpc('aria2.unpause', [gid]);
  }

  async remove(gid: string) {
    if (!this.ready) return;
    try {
      await this.rpc('aria2.forceRemove', [gid]);
    } catch {
      // might already be stopped
    }
    try {
      await this.rpc('aria2.removeDownloadResult', [gid]);
    } catch {
      // ignore
    }
  }

  async clearCompleted() {
    if (!this.ready) return;
    await this.rpc('aria2.purgeDownloadResult');
  }

  async getAllTasks(): Promise<DownloadTask[]> {
    if (!this.ready) return [];
    try {
      const [active, waiting, stopped] = await Promise.all([
        this.rpc<Aria2RawTask[]>('aria2.tellActive'),
        this.rpc<Aria2RawTask[]>('aria2.tellWaiting', [0, 100]),
        this.rpc<Aria2RawTask[]>('aria2.tellStopped', [0, 100]),
      ]);
      const combined = [...active, ...waiting, ...stopped];
      return combined.map((t) => this.normalizeTask(t));
    } catch {
      return [];
    }
  }

  private normalizeTask(raw: Aria2RawTask): DownloadTask {
    const totalLength = Number(raw.totalLength || 0);
    const completedLength = Number(raw.completedLength || 0);
    const downloadSpeed = Number(raw.downloadSpeed || 0);
    const uploadSpeed = Number(raw.uploadSpeed || 0);
    const progress =
      totalLength > 0 ? Math.min(100, (completedLength / totalLength) * 100) : 0;

    const firstFile = raw.files?.[0];
    const filePath = firstFile?.path || undefined;
    const uri = firstFile?.uris?.[0]?.uri || '';

    let name = raw.bittorrent?.info?.name || '';
    if (!name && filePath) {
      name = path.basename(filePath);
    }
    if (!name && uri) {
      try {
        const u = new URL(uri);
        name = decodeURIComponent(path.basename(u.pathname)) || u.hostname;
      } catch {
        name = uri.slice(0, 60);
      }
    }
    if (!name) name = `Task ${raw.gid}`;

    let eta = '--';
    if (raw.status === 'active' && downloadSpeed > 0 && totalLength > completedLength) {
      const secs = Math.round((totalLength - completedLength) / downloadSpeed);
      eta = formatSeconds(secs);
    } else if (raw.status === 'complete') {
      eta = 'Xong';
    }

    const statusMap: Record<string, TaskStatus> = {
      active: 'active',
      waiting: 'waiting',
      paused: 'paused',
      complete: 'complete',
      error: 'error',
      removed: 'removed',
    };

    const isTorrent = Boolean(raw.bittorrent) || uri.startsWith('magnet:');

    return {
      id: raw.gid,
      engine: 'aria2',
      name,
      url: uri || (isTorrent ? 'BitTorrent / Magnet' : ''),
      status: statusMap[raw.status] || 'waiting',
      totalLength,
      completedLength,
      downloadSpeed,
      uploadSpeed,
      progress: Number(progress.toFixed(1)),
      eta,
      dir: raw.dir,
      filePath,
      formatLabel: isTorrent ? 'TORRENT' : 'MULTI-THREAD',
      connections: Number(raw.connections || 0),
      errorMessage: raw.errorMessage,
      createdAt: Date.now(),
    };
  }
}

function formatSeconds(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '--';
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = Math.floor(totalSec % 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}
