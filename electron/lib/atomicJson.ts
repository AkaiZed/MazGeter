import fs from 'fs';
import path from 'path';

/** Ghi ra file tạm rồi đổi tên, giữ bản trước ở .bak. Mất điện giữa chừng không làm hỏng dữ liệu. */
export function writeJsonAtomic(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, JSON.stringify(data, null, 2), 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  if (fs.existsSync(filePath)) fs.copyFileSync(filePath, `${filePath}.bak`);
  fs.renameSync(tmp, filePath);
}

/** Đọc file chính, hỏng thì giữ lại thành .bad và đọc .bak. Trả null nếu không có bản nào dùng được. */
export function readJsonWithBackup<T>(filePath: string): T | null {
  const read = (p: string): T | null => {
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  };
  if (fs.existsSync(filePath)) {
    try {
      const data = read(filePath);
      if (data) return data;
    } catch {
      // rơi xuống dưới
    }
    try {
      fs.renameSync(filePath, `${filePath}.bad`);
    } catch {
      // không giữ được bản hỏng thì vẫn thử .bak
    }
  }
  try {
    return read(`${filePath}.bak`);
  } catch {
    return null;
  }
}
