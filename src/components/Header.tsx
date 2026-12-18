import { Bell, History, LogOut, Plus, StickyNote } from 'lucide-react';

export type ActiveTab = 'board' | 'history' | 'push';

interface HeaderProps {
  activeTab: ActiveTab;
  onChangeTab: (tab: ActiveTab) => void;
  onNewNote: () => void;
  onSignOut: () => void;
  completionRate: number;
  streakDays: number;
  pushReady: boolean;
  userEmail: string;
}

export function Header({
  activeTab,
  onChangeTab,
  onNewNote,
  onSignOut,
  completionRate,
  streakDays,
  pushReady,
  userEmail,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-amber-200/80 bg-[#FDF8EC]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-300 text-slate-900 shadow-sm">
            <StickyNote className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-hand text-2xl font-bold leading-none text-slate-900">Sticknotes</h1>
              <span className="rounded-full bg-amber-200/80 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                IST
              </span>
            </div>
            <p className="hidden text-xs text-slate-500 sm:block">{userEmail}</p>
          </div>
        </div>

        <nav className="flex items-center gap-1 rounded-xl bg-amber-100/80 p-1 text-xs font-semibold sm:text-sm">
          <button
            type="button"
            onClick={() => onChangeTab('board')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              activeTab === 'board'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <StickyNote className="h-4 w-4" />
            <span>Board</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('history')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              activeTab === 'history'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="h-4 w-4" />
            <span>History</span>
            <span className="hidden rounded-full bg-emerald-100 px-1.5 py-0.5 text-[11px] text-emerald-800 sm:inline">
              {completionRate}% · {streakDays}d
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('push')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              activeTab === 'push'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Bell className="h-4 w-4" />
            <span>Push</span>
            <span
              className={`h-2 w-2 rounded-full ${pushReady ? 'bg-emerald-500' : 'bg-amber-500'}`}
              title={pushReady ? 'Push enabled on this device' : 'Push not enabled on this device'}
            />
          </button>
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onNewNote}
            className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            <span>New Note</span>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            title="Sign out"
            className="rounded-xl border border-amber-200 bg-white/80 p-2 text-slate-600 transition hover:bg-white hover:text-slate-900"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
