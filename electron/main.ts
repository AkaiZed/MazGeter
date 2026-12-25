import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  nativeImage,
  session,
  shell,
} from 'electron';
import fs from 'fs';
import path from 'path';
import { Aria2Engine } from './aria2Engine';
import { getBinaryStatus } from './binResolver';
import { MediaEngine } from './mediaEngine';
import { AppStore } from './store';
import {
  AddAria2TaskPayload,
  AddMediaTaskPayload,
  AppSettings,
  DownloadTask,
  GlobalStats,
  MediaToolPayload,
} from './types';

let mainWindow: BrowserWindow | null = null;
let pollTimer: NodeJS.Timeout | null = null;

app.setName('MazGeter');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.akaized.mazgeter');
}

// Chỉ một phiên chạy. Bản mở sau báo cho bản đang chạy hiện cửa sổ rồi thoát ngay.
const isFirstInstance = app.requestSingleInstanceLock();

const store = new AppStore();
const aria2 = new Aria2Engine(app.getPath('userData'));
const media = new MediaEngine({
  getSettings: () => store.getSettings(),
  savePending: (pending) => store.setPendingMedia(pending),
  onUpdate: () => void broadcastTasks(),
  onComplete: (task) => {
    store.upsertMediaHistory(task);
    void broadcastTasks();
  },
});

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

async function broadcastTasks() {
  const ariaTasks = await aria2.getAllTasks();
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const merged: DownloadTask[] = [...media.getTasks(), ...ariaTasks, ...store.getMediaHistory()];

  const stats: GlobalStats = {
    downloadSpeed: merged.reduce((acc, t) => acc + (t.status === 'active' ? t.downloadSpeed : 0), 0),
    uploadSpeed: merged.reduce((acc, t) => acc + (t.status === 'active' ? t.uploadSpeed : 0), 0),
    activeCount: merged.filter((t) => t.status === 'active').length,
    waitingCount: merged.filter((t) => t.status === 'waiting' || t.status === 'paused').length,
    stoppedCount: merged.filter((t) => t.status === 'complete' || t.status === 'error').length,
  };

  mainWindow.webContents.send('tasks:update', { tasks: merged, stats, aria2: aria2.getStatus() });
}

function resolveAppIcon(): Electron.NativeImage | undefined {
  const candidates = [
    path.join(process.resourcesPath, 'icon.ico'),
    path.join(process.resourcesPath, 'icon.png'),
    path.join(__dirname, '../resources/icon.ico'),
    path.join(__dirname, '../resources/icon.png'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) return img;
    }
  }
  return undefined;
}

function createWindow() {
  const appIcon = resolveAppIcon();

  mainWindow = new BrowserWindow({
    width: 1220,
    height: 780,
    minWidth: 980,
    minHeight: 640,
    show: false,
    frame: false,
    icon: appIcon,
    backgroundColor: '#0b0e14',
    titleBarStyle: 'hidden',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || (!app.isPackaged ? 'http://localhost:5173' : '');
  if (devUrl && !fs.existsSync(path.join(__dirname, '../dist/index.html'))) {
    mainWindow.loadURL(devUrl);
  } else if (!app.isPackaged && process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    app.quit();
  });
}

function registerIpc() {
  // Window controls
  ipcMain.on('window:minimize', () => mainWindow?.minimize());
  ipcMain.on('window:maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window:close', () => mainWindow?.close());

  // Settings & Binaries
  ipcMain.handle('settings:get', () => store.getSettings());
  ipcMain.handle('settings:update', async (_e, partial: Partial<AppSettings>) => {
    const next = store.updateSettings(partial);
    await aria2.applySettings(next);
    media.schedule();
    return next;
  });
  ipcMain.handle('binaries:status', () => getBinaryStatus());

  // Dialogs & Clipboard
  ipcMain.handle('dialog:selectFolder', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory', 'createDirectory'],
    });
    return res.canceled ? null : res.filePaths[0];
  });

  ipcMain.handle('dialog:selectFile', async (_e, filters?: Electron.FileFilter[]) => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters,
    });
    return res.canceled ? null : res.filePaths[0];
  });

  ipcMain.handle('clipboard:read', () => clipboard.readText());

  // Media analysis
  ipcMain.handle('media:analyze', async (_e, url: string, allowPlaylist?: boolean) => {
    return media.analyzeUrl(url, Boolean(allowPlaylist));
  });

  ipcMain.handle('media:waveform', async (_e, audioUrl: string, bars?: number, filesize?: number | null) => {
    return media.extractWaveform(audioUrl, bars, filesize);
  });

  // Add tasks
  ipcMain.handle('task:addMedia', (_e, payload: AddMediaTaskPayload) => media.addTask(payload));

  ipcMain.handle('aria2:restart', async () => {
    await aria2.start(store.getSettings());
    await broadcastTasks();
  });

  ipcMain.handle('task:addAria2', async (_e, payload: AddAria2TaskPayload) => {
    const settings = store.getSettings();
    const gid = await aria2.addUri(payload, settings);
    await broadcastTasks();
    return gid;
  });

  ipcMain.handle('task:addTorrent', async (_e, filePath: string, dir?: string) => {
    const settings = store.getSettings();
    const gid = await aria2.addTorrent(filePath, dir || settings.downloadDir);
    await broadcastTasks();
    return gid;
  });

  // Task actions
  ipcMain.handle('task:pause', async (_e, id: string, engine: 'aria2' | 'yt-dlp') => {
    if (engine === 'aria2') {
      await aria2.pause(id);
    } else {
      await media.pauseTask(id);
    }
    await broadcastTasks();
  });

  ipcMain.handle('task:resume', async (_e, id: string, engine: 'aria2' | 'yt-dlp') => {
    if (engine === 'aria2') {
      await aria2.resume(id);
    } else {
      media.resumeTask(id);
    }
    await broadcastTasks();
  });

  ipcMain.handle('task:remove', async (_e, id: string, engine: 'aria2' | 'yt-dlp') => {
    if (engine === 'aria2') {
      await aria2.remove(id);
    } else {
      await media.cancelTask(id);
      store.removeMediaHistory(id);
    }
    await broadcastTasks();
  });

  ipcMain.handle('task:clearCompleted', async () => {
    await aria2.clearCompleted();
    store.clearMediaHistory();
    await broadcastTasks();
  });

  ipcMain.handle('task:openFolder', async (_e, targetPath: string) => {
    if (!targetPath) return;
    if (fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()) {
      shell.showItemInFolder(targetPath);
    } else if (fs.existsSync(targetPath)) {
      await shell.openPath(targetPath);
    }
  });

  ipcMain.handle('task:openFile', async (_e, filePath: string) => {
    if (filePath && fs.existsSync(filePath)) {
      await shell.openPath(filePath);
    }
  });

  ipcMain.handle('shell:openExternal', async (_e, url: string) => {
    if (url && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle('tasks:refresh', async () => {
    await broadcastTasks();
  });

  // FFmpeg local media tools
  ipcMain.handle('tools:run', async (_e, payload: MediaToolPayload) => {
    return media.runFfmpegTool(payload, (progress) => {
      mainWindow?.webContents.send('tools:progress', progress);
    });
  });
  ipcMain.handle('tools:probe', (_e, filePath: string) => media.probeDuration(filePath));
}

let cleanedUp = false;

async function cleanUp() {
  if (pollTimer) clearInterval(pollTimer);
  await Promise.allSettled([media.stopAll(), aria2.stop()]);
}

if (!isFirstInstance) {
  app.exit(0);
} else {
  app.on('second-instance', showMainWindow);

  app.whenReady().then(async () => {
    // Allow Web Audio API GainNode (0-200% volume boost) on remote media preview streams
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      const headers = { ...(details.responseHeaders || {}) };
      const hasAcao = Object.keys(headers).some((k) => k.toLowerCase() === 'access-control-allow-origin');
      if (!hasAcao && details.url.startsWith('http') && !details.url.startsWith('http://127.0.0.1')) {
        headers['Access-Control-Allow-Origin'] = ['*'];
      }
      callback({ responseHeaders: headers });
    });

    media.restore(store.getPendingMedia());
    registerIpc();
    createWindow();
    // Không chờ aria2: nếu lõi này lỗi thì cửa sổ vẫn mở và hiện lý do
    void aria2.start(store.getSettings()).then(broadcastTasks);

    pollTimer = setInterval(() => {
      broadcastTasks().catch(() => {});
    }, 1000);
  });

  app.on('before-quit', (event) => {
    if (cleanedUp) return;
    event.preventDefault();
    void cleanUp().finally(() => {
      cleanedUp = true;
      app.quit();
    });
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
