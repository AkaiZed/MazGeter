import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import { clampInt, clampThreads } from './lib/aria2Args';
import { readJsonWithBackup, writeJsonAtomic } from './lib/atomicJson';
import { AppSettings, DownloadTask, PendingMedia } from './types';

interface StoreSchema {
  schemaVersion: 2;
  settings: AppSettings;
  mediaHistory: DownloadTask[];
  pendingMedia: PendingMedia[];
}

function getDefaultSettings(): AppSettings {
  return {
    downloadDir: path.join(app.getPath('downloads'), 'MazGeter'),
    maxConcurrentDownloads: 5,
    aria2Split: 16,
    speedLimitKbps: 0,
    theme: 'dark',
  };
}

/** Sửa giá trị ngoài khoảng cho phép, kể cả cấu hình do bản cũ lưu lại. */
function sanitizeSettings(input: Partial<AppSettings>, base: AppSettings): AppSettings {
  const merged = { ...base, ...input };
  return {
    downloadDir:
      typeof merged.downloadDir === 'string' && path.isAbsolute(merged.downloadDir.trim())
        ? merged.downloadDir.trim()
        : base.downloadDir,
    maxConcurrentDownloads: clampInt(merged.maxConcurrentDownloads, 1, 20, base.maxConcurrentDownloads),
    aria2Split: clampThreads(merged.aria2Split).split,
    speedLimitKbps: clampInt(merged.speedLimitKbps, 0, 10_000_000, 0),
    theme: merged.theme === 'light' ? 'light' : 'dark',
  };
}

export class AppStore {
  private filePath: string;
  private data: StoreSchema;

  constructor() {
    this.filePath = path.join(app.getPath('userData'), 'mazgeter-store.json');
    this.data = this.load();
    this.ensureDownloadDir();
  }

  private ensureDownloadDir() {
    try {
      if (!fs.existsSync(this.data.settings.downloadDir)) {
        fs.mkdirSync(this.data.settings.downloadDir, { recursive: true });
      }
    } catch {
      // fallback to standard downloads folder if custom path unavailable
      this.data.settings.downloadDir = app.getPath('downloads');
    }
  }

  private load(): StoreSchema {
    const parsed = readJsonWithBackup<Partial<StoreSchema>>(this.filePath) ?? {};
    return {
      schemaVersion: 2,
      settings: sanitizeSettings(parsed.settings ?? {}, getDefaultSettings()),
      mediaHistory: Array.isArray(parsed.mediaHistory) ? parsed.mediaHistory : [],
      pendingMedia: Array.isArray(parsed.pendingMedia) ? parsed.pendingMedia : [],
    };
  }

  private save() {
    try {
      writeJsonAtomic(this.filePath, this.data);
    } catch (err) {
      console.error('[AppStore] save error:', err);
    }
  }

  getPendingMedia(): PendingMedia[] {
    return [...this.data.pendingMedia];
  }

  setPendingMedia(pending: PendingMedia[]) {
    // Bỏ qua lần ghi trùng: hàm này được gọi mỗi khi hàng đợi thay đổi
    if (pending.length === 0 && this.data.pendingMedia.length === 0) return;
    this.data.pendingMedia = pending;
    this.save();
  }

  getSettings(): AppSettings {
    return { ...this.data.settings };
  }

  updateSettings(partial: Partial<AppSettings>): AppSettings {
    this.data.settings = sanitizeSettings(partial, this.data.settings);
    this.ensureDownloadDir();
    this.save();
    return this.getSettings();
  }

  getMediaHistory(): DownloadTask[] {
    return [...this.data.mediaHistory];
  }

  upsertMediaHistory(task: DownloadTask) {
    const idx = this.data.mediaHistory.findIndex((t) => t.id === task.id);
    if (idx >= 0) {
      this.data.mediaHistory[idx] = task;
    } else {
      this.data.mediaHistory.unshift(task);
    }
    if (this.data.mediaHistory.length > 200) {
      this.data.mediaHistory = this.data.mediaHistory.slice(0, 200);
    }
    this.save();
  }

  removeMediaHistory(id: string) {
    this.data.mediaHistory = this.data.mediaHistory.filter((t) => t.id !== id);
    this.save();
  }

  clearMediaHistory() {
    this.data.mediaHistory = [];
    this.save();
  }
}
