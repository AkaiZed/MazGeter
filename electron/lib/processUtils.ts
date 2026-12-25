import { ChildProcess, execFile } from 'child_process';
import path from 'path';

/** Tắt tiến trình cùng các tiến trình con của nó (yt-dlp gọi thêm ffmpeg), chờ tối đa timeoutMs. */
export function killTree(child: ChildProcess, timeoutMs = 3000): Promise<void> {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    child.once('close', () => {
      clearTimeout(timer);
      resolve();
    });
    if (process.platform === 'win32') {
      const taskkill = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
      execFile(taskkill, ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, (err) => {
        if (err) child.kill();
      });
    } else {
      child.kill('SIGKILL');
    }
  });
}

/** Gọi onLine cho từng dòng trọn vẹn, kể cả khi một dòng bị cắt giữa hai lần đọc. */
export function eachLine(stream: NodeJS.ReadableStream, onLine: (line: string) => void): void {
  let rest = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk: string) => {
    const lines = (rest + chunk).split(/\r?\n|\r/);
    rest = lines.pop() ?? '';
    lines.forEach(onLine);
  });
  stream.on('end', () => {
    if (rest) onLine(rest);
    rest = '';
  });
}
