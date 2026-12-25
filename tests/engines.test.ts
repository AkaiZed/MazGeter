/** Chạy thật aria2c, yt-dlp, FFmpeg trong resources/bin với máy chủ cục bộ và thư mục tạm. */
import { execFileSync, spawn } from 'child_process';
import fs from 'fs';
import http from 'http';
import { AddressInfo } from 'net';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Aria2Engine } from '../electron/aria2Engine';
import { killTree } from '../electron/lib/processUtils';
import { MediaEngine } from '../electron/mediaEngine';
import { AppSettings, DownloadTask, MediaToolProgress, PendingMedia } from '../electron/types';

const bin = path.resolve('resources/bin');
const hasBins = ['aria2c', 'yt-dlp', 'ffmpeg', 'ffprobe'].every((b) =>
  fs.existsSync(path.join(bin, `${b}.exe`))
);
const ff = (...args: string[]) =>
  execFileSync(path.join(bin, 'ffmpeg.exe'), ['-v', 'error', '-y', ...args]);

describe.skipIf(!hasBins)('lõi tải thật', () => {
  let dir: string;
  let settings: AppSettings;
  let server: http.Server;
  let root: string;
  let video: string;
  const allowSlow = { on: true };

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mazgeter-eng-'));
    settings = {
      downloadDir: path.join(dir, 'tai'),
      maxConcurrentDownloads: 2,
      aria2Split: 64,
      speedLimitKbps: 0,
      theme: 'dark',
    };
    video = path.join(dir, 'Thử tiếng Việt.mp4');
    ff('-f', 'lavfi', '-i', 'testsrc=d=30:s=320x240:r=25', '-f', 'lavfi', '-i', 'sine=d=30',
      '-c:v', 'libx264', '-g', '250', '-c:a', 'aac', '-movflags', '+faststart', video);
    const data = fs.readFileSync(video);
    server = http.createServer((req, res) => {
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
      const start = m ? Number(m[1]) : 0;
      const end = m && m[2] ? Number(m[2]) : data.length - 1;
      res.writeHead(m ? 206 : 200, {
        'Content-Type': 'video/mp4',
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        ...(m ? { 'Content-Range': `bytes ${start}-${end}/${data.length}` } : {}),
      });
      if (req.method === 'HEAD') return void res.end();
      const body = data.subarray(start, end + 1);
      if (!req.url!.includes('cham') || !allowSlow.on) return void res.end(body);
      // Gửi nhỏ giọt để kịp tạm dừng hoặc hủy
      let at = 0;
      const timer = setInterval(() => {
        res.write(body.subarray(at, at + 4000));
        at += 4000;
        if (at >= body.length) {
          clearInterval(timer);
          res.end();
        }
      }, 100);
      res.on('close', () => clearInterval(timer));
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => {
    server?.closeAllConnections();
    server?.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });

  function makeMedia() {
    const done: DownloadTask[] = [];
    let pending: PendingMedia[] = [];
    const engine = new MediaEngine({
      getSettings: () => settings,
      savePending: (p) => (pending = JSON.parse(JSON.stringify(p))),
      onUpdate: () => {},
      onComplete: (t) => done.push(t),
    });
    return { engine, done, pending: () => pending };
  }
  const until = (fn: () => unknown) =>
    vi.waitFor(() => { if (!fn()) throw new Error('chưa xong'); }, { timeout: 40000, interval: 50 });

  it('aria2: 64 luồng vẫn chạy, chặn trang web lạ, tải được, lưu phiên khi thoát', async () => {
    const userData = path.join(dir, 'ud');
    const engine = new Aria2Engine(userData);
    expect(await engine.start(settings)).toBe(true);
    const { rpcPort, rpcSecret } = engine as unknown as { rpcPort: number; rpcSecret: string };
    expect(rpcPort).not.toBe(16808);
    expect(rpcSecret).toMatch(/^[0-9a-f]{64}$/);
    expect(fs.readdirSync(userData).filter((f) => f.endsWith('.conf'))).toEqual([]);

    const call = (secret: string) =>
      fetch(`http://127.0.0.1:${rpcPort}/jsonrpc`, {
        method: 'POST',
        headers: { Origin: 'https://evil.example' },
        body: JSON.stringify({ jsonrpc: '2.0', id: '1', method: 'aria2.getVersion', params: [`token:${secret}`] }),
      });
    const res = await call('mazgeter-rpc-secret');
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect((await res.json()).error.message).toBe('Unauthorized');

    await engine.addUri({ urls: [`${root}/nhanh.mp4`], split: 32 }, settings);
    await vi.waitFor(async () =>
      expect((await engine.getAllTasks())[0].status).toBe('complete'), { timeout: 10000 });
    expect(fs.statSync(path.join(settings.downloadDir, 'nhanh.mp4')).size).toBe(fs.statSync(video).size);

    await engine.addUri({ urls: [`${root}/cham-aria.mp4`] }, settings);
    const proc = (engine as unknown as { proc: { exitCode: number | null } }).proc;
    await engine.stop();
    expect(proc.exitCode).not.toBeNull();
    expect(fs.readFileSync(path.join(userData, 'aria2.session'), 'utf8')).toContain('cham-aria.mp4');
  });

  async function runTool(payload: Partial<Parameters<MediaEngine['runFfmpegTool']>[0]>) {
    const { engine } = makeMedia();
    const events: MediaToolProgress[] = [];
    await engine.runFfmpegTool(
      { inputPath: video, action: 'trim', targetFormat: 'mp4', ...payload },
      (p) => events.push(p)
    );
    await until(() => events.at(-1)!.status !== 'running');
    const last = events.at(-1)!;
    expect(last.error).toBeUndefined();
    return { last, events, seconds: await engine.probeDuration(last.outputPath!) };
  }

  it('cắt file: đúng độ dài và không ghi đè', async () => {
    const a = await runTool({ trimStart: '00:10', trimEnd: '00:15' });
    expect(Math.abs(a.seconds! - 5)).toBeLessThanOrEqual(0.1);
    const b = await runTool({ trimStart: '00:12', trimEnd: '00:15', targetFormat: 'mp3' });
    expect(Math.abs(b.seconds! - 3)).toBeLessThanOrEqual(0.1);
    const c = await runTool({ trimStart: '00:10', trimEnd: '00:15', trimMode: 'nhanh' });
    expect(c.last.outputPath).toContain('_trimmed (1).mp4');
    expect(c.seconds!).toBeLessThan(16);
    await expect(runTool({ trimStart: '20', trimEnd: '10' })).rejects.toThrow('lớn hơn');
  });

  it('tải trọn rồi tải đoạn cắt: ra hai file đúng độ dài, tên tiếng Việt không hỏng', async () => {
    const { engine, done } = makeMedia();
    const url = `${root}/${encodeURIComponent('Tiếng Việt')}.mp4`;
    engine.addTask({ url, format: 'mp4', quality: 'best' });
    await until(() => done.length === 1);
    engine.addTask({ url, format: 'mp4', quality: 'best', trimStart: '00:10.0', trimEnd: '00:15.0' });
    await until(() => done.length === 2);
    expect(done.map((t) => t.errorMessage)).toEqual([undefined, undefined]);
    expect(path.basename(done[0].filePath!)).toBe('Tiếng Việt.mp4');
    expect(Math.abs((await engine.probeDuration(done[1].filePath!))! - 5)).toBeLessThanOrEqual(0.2);
  });

  it('âm lượng 200% to hơn thật, dù định dạng không cần ghép', async () => {
    const { engine, done } = makeMedia();
    engine.addTask({ url: `${root}/am.mp4`, format: 'mp4', quality: 'best', volumePercent: 200 });
    await until(() => done.length === 1);
    expect(done[0].errorMessage).toBeUndefined();
    const loud = (f: string) => {
      const pcm = execFileSync(path.join(bin, 'ffmpeg.exe'),
        ['-v', 'error', '-i', f, '-ac', '1', '-f', 's16le', '-'], { maxBuffer: 1e8 });
      let max = 0;
      for (let i = 20000; i < 60000; i += 2) max = Math.max(max, Math.abs(pcm.readInt16LE(i)));
      return max;
    };
    expect(loud(done[0].filePath!) / loud(video)).toBeCloseTo(2, 0);
    expect(fs.readdirSync(settings.downloadDir).filter((f) => /\.(goc|tam)\./.test(f))).toEqual([]);
  });

  it('xếp hàng, tạm dừng, mở lại app rồi tiếp tục, hủy và dọn file dở', async () => {
    allowSlow.on = true;
    const first = makeMedia();
    const ids = ['cham1', 'cham2', 'cham3'].map(
      (n) => first.engine.addTask({ url: `${root}/${n}.mp4`, format: 'mp4', quality: 'best' }).id
    );
    const status = (e: MediaEngine) => e.getTasks().map((t) => t.status);
    expect(status(first.engine)).toEqual(['active', 'active', 'waiting']);

    const part = (n: string) => path.join(settings.downloadDir, `${n}.mp4.part`);
    await until(() => fs.existsSync(part('cham1')) && fs.statSync(part('cham1')).size > 8000);
    await first.engine.pauseTask(ids[0]);
    expect(status(first.engine)).toEqual(['paused', 'active', 'active']);
    const size = fs.statSync(part('cham1')).size;
    await new Promise((r) => setTimeout(r, 700));
    expect(fs.statSync(part('cham1')).size).toBe(size);

    await until(() => fs.existsSync(part('cham2')));
    await first.engine.cancelTask(ids[1]);
    expect(fs.existsSync(part('cham2'))).toBe(false);

    await first.engine.stopAll();
    expect(first.done).toEqual([]);
    expect(first.pending()).toHaveLength(2);

    allowSlow.on = false;
    const second = makeMedia();
    second.engine.restore(first.pending());
    expect(status(second.engine)).toEqual(['paused', 'paused']);
    ids.forEach((id) => second.engine.resumeTask(id));
    await until(() => second.done.length === 2);
    expect(second.done.map((t) => t.status)).toEqual(['complete', 'complete']);
    expect(fs.readFileSync(path.join(settings.downloadDir, 'cham1.mp4')).equals(fs.readFileSync(video))).toBe(true);
    expect(second.pending()).toEqual([]);
  });

  it('sóng âm báo đúng số giây đã quét', async () => {
    const { engine } = makeMedia();
    const wave = await engine.extractWaveform(`${root}/song.mp4`, 500);
    expect(wave.peaks).toHaveLength(500);
    expect(wave.decodedSeconds).toBeCloseTo(30, 0);
    expect((await engine.extractWaveform('C:\\Windows\\win.ini')).peaks).toEqual([]);
  });

  it('killTree tắt cả tiến trình con', async () => {
    const child = spawn('cmd.exe', ['/c', 'ping -n 30 127.0.0.1 >nul'], { windowsHide: true });
    await new Promise((r) => setTimeout(r, 500));
    const kids = () =>
      execFileSync('powershell.exe', ['-NoProfile', '-Command',
        `@(Get-CimInstance Win32_Process -Filter 'ParentProcessId=${child.pid} and Name="PING.EXE"').Count`],
        { encoding: 'utf8' }).trim();
    expect(kids()).toBe('1');
    await killTree(child);
    expect(kids()).toBe('0');
  });
});
