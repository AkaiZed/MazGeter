import fs from 'fs';
import http from 'http';
import { AddressInfo } from 'net';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildAria2Args, clampThreads } from '../electron/lib/aria2Args';
import { readJsonWithBackup, writeJsonAtomic } from '../electron/lib/atomicJson';
import { buildDownloadArgs, normalizeMediaUrl, volumeGain } from '../electron/lib/mediaArgs';
import { buildTrimArgs, parseTime, resolveTrimRange, uniquePath } from '../electron/lib/trimArgs';
import { computePeaks, fetchRanges } from '../electron/lib/waveform';

let dir: string;
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mazgeter-lib-'));
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('aria2', () => {
  it.each([
    [0, 1, 1],
    [1, 1, 1],
    [16, 16, 16],
    [17, 17, 16],
    [64, 64, 16],
    [999, 64, 16],
    ['abc', 16, 16],
    [null, 16, 16],
  ])('clampThreads(%s)', (input, split, perServer) => {
    expect(clampThreads(input)).toEqual({ split, perServer });
  });

  it('không mở cổng cho trang web và không để mật khẩu trên dòng lệnh', () => {
    const args = buildAria2Args({
      port: 1,
      confPath: 'c',
      sessionFile: 's',
      settings: { downloadDir: 'd', maxConcurrentDownloads: 5, aria2Split: 64, speedLimitKbps: 0 },
    }).join(' ');
    expect(args).not.toContain('allow-origin');
    expect(args).not.toContain('rpc-secret');
    expect(args).toContain('--max-connection-per-server=16');
  });
});

describe('mốc thời gian', () => {
  it.each([
    ['75', 75],
    ['01:15', 75],
    ['00:01:15.5', 75.5],
    ['1:15,5', 75.5],
    ['1:75', null],
    ['abc', null],
    ['-5', null],
    ['', null],
  ])('parseTime(%s)', (text, expected) => expect(parseTime(text)).toBe(expected));

  it('từ chối mốc ngược, mốc sai và mốc vượt độ dài', () => {
    expect(() => resolveTrimRange('10', '5', 30)).toThrow();
    expect(() => resolveTrimRange('x', '5', 30)).toThrow();
    expect(() => resolveTrimRange('40', '', 30)).toThrow();
    expect(() => resolveTrimRange('0', '50', 30)).toThrow();
    expect(resolveTrimRange('10', '', 30)).toEqual({ start: 10, end: 30 });
    expect(resolveTrimRange('10', '30.1', 30)).toEqual({ start: 10, end: 30 });
  });

  it('đặt -ss và -to trước -i', () => {
    const args = buildTrimArgs({
      input: 'in',
      output: 'out',
      start: 10,
      end: 15,
      mode: 'nhanh',
      format: 'mp4',
    });
    expect(args.indexOf('-to')).toBeLessThan(args.indexOf('-i'));
  });

  it('không ghi đè file đã có', () => {
    const file = path.join(dir, 'a.mp4');
    fs.writeFileSync(file, '');
    fs.writeFileSync(path.join(dir, 'a (1).mp4'), '');
    expect(uniquePath(file)).toBe(path.join(dir, 'a (2).mp4'));
  });
});

describe('tham số yt-dlp', () => {
  const base = { url: 'https://a.vn/v', format: 'mp4' as const, quality: '720' };
  const opts = { dir: 'C:\\100% phim', speedLimitKbps: 500 };

  it('chỉ nhận http và https', () => {
    expect(normalizeMediaUrl(' youtube.com/watch?v=1 ')).toBe('https://youtube.com/watch?v=1');
    for (const bad of ['--exec=calc', 'file:///c:/x', 'javascript:alert(1)', '-x.com', '']) {
      expect(() => normalizeMediaUrl(bad)).toThrow();
    }
  });

  it('kiểm chứng chỉ, giới hạn tốc độ, URL sau dấu --', () => {
    const args = buildDownloadArgs(base, opts);
    expect(args).not.toContain('--no-check-certificates');
    expect(args[args.indexOf('--limit-rate') + 1]).toBe('500K');
    expect(args.slice(-2)).toEqual(['--', 'https://a.vn/v']);
    expect(args[args.indexOf('-o') + 1]).toContain('100%% phim');
  });

  it('đoạn cắt có tên khác bản đầy đủ', () => {
    const out = (a: string[]) => a[a.indexOf('-o') + 1];
    const trimmed = buildDownloadArgs({ ...base, trimStart: '00:10.0', trimEnd: '00:15.0' }, opts);
    expect(out(trimmed)).not.toBe(out(buildDownloadArgs(base, opts)));
    expect(trimmed).toContain('*10-15');
  });

  it('âm lượng 100% thì không xử lý gì', () => {
    expect([undefined, 100, 150, 0, 900].map(volumeGain)).toEqual([null, null, 1.5, 0, 2]);
  });
});

describe('sóng âm', () => {
  it('vẽ cả phần cuối', () => {
    // 199 mẫu chia 100 ô: cách cũ bỏ 99 mẫu cuối
    const buf = Buffer.alloc(199 * 2);
    for (let i = 190; i < 199; i++) buf.writeInt16LE(20000, i * 2);
    const peaks = computePeaks(buf, 100);
    expect(peaks[99]).toBeGreaterThan(0.9);
    expect(peaks[10]).toBe(0);
  });

  it('ghép đúng dữ liệu dù máy chủ có hay không hỗ trợ Range', async () => {
    const data = Buffer.from(Array.from({ length: 400_000 }, (_, i) => i % 251));
    const server = http.createServer((req, res) => {
      const m = req.url === '/range' && /bytes=(\d+)-(\d+)/.exec(req.headers.range ?? '');
      if (m) {
        res.writeHead(206);
        res.end(data.subarray(Number(m[1]), Number(m[2]) + 1));
      } else if (req.url === '/loi') {
        res.writeHead(403).end();
      } else {
        res.writeHead(200);
        res.end(data);
      }
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const signal = AbortSignal.timeout(10000);
    try {
      for (const p of ['/range', '/full']) {
        const got = await fetchRanges(root + p, {}, 300_000, signal);
        expect(got.equals(data.subarray(0, 300_000))).toBe(true);
      }
      await expect(fetchRanges(`${root}/loi`, {}, 300_000, signal)).rejects.toThrow('403');
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});

describe('file cấu hình', () => {
  it('đọc .bak khi file chính hỏng và giữ lại bản hỏng', () => {
    const file = path.join(dir, 'store.json');
    writeJsonAtomic(file, { n: 1 });
    writeJsonAtomic(file, { n: 2 });
    expect(readJsonWithBackup(file)).toEqual({ n: 2 });
    fs.writeFileSync(file, '{"n": 3, "x');
    expect(readJsonWithBackup(file)).toEqual({ n: 1 });
    expect(fs.existsSync(`${file}.bad`)).toBe(true);
  });

  it('trả null khi chưa có gì', () => {
    expect(readJsonWithBackup(path.join(dir, 'khong-co.json'))).toBeNull();
  });
});
