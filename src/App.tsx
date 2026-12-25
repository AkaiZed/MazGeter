import React, { useEffect, useMemo, useState } from 'react';
import { AddTaskModal } from './components/AddTaskModal';
import { MediaToolsView } from './components/MediaToolsView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { TaskList } from './components/TaskList';
import { TitleBar } from './components/TitleBar';
import { AppSettings, DownloadTask, EngineStatus, GlobalStats, NavTab } from './types';

const INITIAL_STATS: GlobalStats = {
  downloadSpeed: 0,
  uploadSpeed: 0,
  activeCount: 0,
  waitingCount: 0,
  stoppedCount: 0,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('download');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [tasks, setTasks] = useState<DownloadTask[]>([]);
  const [stats, setStats] = useState<GlobalStats>(INITIAL_STATS);
  const [aria2, setAria2] = useState<EngineStatus | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    window.mazgeter?.getSettings().then(setSettings).catch(() => {});
    window.mazgeter?.refreshTasks().catch(() => {});

    const unsub = window.mazgeter?.onTasksUpdate((data) => {
      setTasks(data.tasks);
      setStats(data.stats);
      setAria2(data.aria2);
    });
    return () => unsub?.();
  }, []);

  const filteredTasks = useMemo(() => {
    if (activeTab === 'queue') {
      return tasks
        .filter((t) => t.status === 'active' || t.status === 'waiting' || t.status === 'paused')
        .sort((a, b) => (a.status === 'active' ? -1 : b.status === 'active' ? 1 : 0));
    }
    if (activeTab === 'stopped') {
      return tasks.filter((t) => t.status === 'complete' || t.status === 'error');
    }
    return [];
  }, [tasks, activeTab]);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0b0e14] text-slate-100 overflow-hidden">
      <TitleBar />

      <div className="flex-1 flex min-h-0">
        <Sidebar
          open={sidebarOpen}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          stats={stats}
        />

        <main className="flex-1 flex flex-col min-w-0 bg-[#0b0e14]">
          {aria2 && !aria2.ready && !aria2.starting && aria2.error && (
            <div className="px-5 py-2.5 shrink-0 flex items-center justify-between gap-4 bg-rose-500/10 border-b border-rose-500/25 text-xs text-rose-200">
              <span className="min-w-0 break-words">
                Chưa tải được file trực tiếp và torrent. {aria2.error}
              </span>
              <button
                type="button"
                onClick={() => window.mazgeter?.restartAria2()}
                className="shrink-0 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 font-semibold text-white cursor-pointer"
              >
                Thử lại
              </button>
            </div>
          )}
          {activeTab === 'download' && (
            <AddTaskModal
              settings={settings}
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => setSidebarOpen((v) => !v)}
              onTaskCreated={() => setActiveTab('queue')}
            />
          )}
          {activeTab === 'queue' && (
            <TaskList
              title="Đang tải & Tạm dừng"
              tasks={filteredTasks}
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => setSidebarOpen((v) => !v)}
              onOpenNewTask={() => setActiveTab('download')}
            />
          )}
          {activeTab === 'stopped' && (
            <TaskList
              title="Đã hoàn thành & Lịch sử"
              tasks={filteredTasks}
              showClearAll
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => setSidebarOpen((v) => !v)}
              onOpenNewTask={() => setActiveTab('download')}
            />
          )}
          {activeTab === 'tools' && (
            <MediaToolsView
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => setSidebarOpen((v) => !v)}
            />
          )}
          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              onSettingsUpdated={setSettings}
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => setSidebarOpen((v) => !v)}
            />
          )}

          {/* Minimalist App Footer */}
          <footer className="px-6 py-2.5 border-t border-white/[0.06] bg-[#0b0e14] flex items-center justify-between text-[11px] text-slate-500 shrink-0">
            <span>© 2026 MazGeter • Developed by Nguyễn Đình Mạnh</span>
            <button
              type="button"
              onClick={() => window.mazgeter?.openExternal('https://ndmanh.vercel.app')}
              className="font-mono text-slate-400 hover:text-indigo-300 transition-colors cursor-pointer"
              title="Mở trang chủ ndmanh.vercel.app"
            >
              ndmanh.vercel.app
            </button>
          </footer>
        </main>
      </div>
    </div>
  );
}
