import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Bell, Plus, StickyNote as StickyNoteIcon } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { CheckinBanner } from './components/CheckinBanner';
import { CheckinModal, InitialCheckinChoice } from './components/CheckinModal';
import { ActiveTab, Header } from './components/Header';
import { HistoryView } from './components/HistoryView';
import { NoteFormValues, NoteModal } from './components/NoteModal';
import { PushSettingsPanel } from './components/PushSettingsPanel';
import { StickyNoteCard } from './components/StickyNoteCard';
import { getPushDiagnostics, registerServiceWorker } from './lib/push';
import { calculateCheckinStats } from './lib/stats';
import { supabase } from './lib/supabase';
import type { CheckinItem, StickyNote } from './types/database';

type BoardFilter = 'active' | 'done' | 'all';

function parseCheckinQuery(): { checkinId: string | null; choice: InitialCheckinChoice } {
  const params = new URLSearchParams(window.location.search);
  const checkinId = params.get('checkin');
  const rawChoice = params.get('choice');
  const choice: InitialCheckinChoice =
    rawChoice === 'not_yet' || rawChoice === 'skip' || rawChoice === 'yes_done'
      ? rawChoice
      : 'choose';
  return { checkinId, choice };
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [notes, setNotes] = useState<StickyNote[]>([]);
  const [checkins, setCheckins] = useState<CheckinItem[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('board');
  const [boardFilter, setBoardFilter] = useState<BoardFilter>('active');
  const [pushReady, setPushReady] = useState(false);

  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<StickyNote | null>(null);

  const [activeCheckin, setActiveCheckin] = useState<CheckinItem | null>(null);
  const [checkinChoice, setCheckinChoice] = useState<InitialCheckinChoice>('choose');
  const [pendingDeepLink, setPendingDeepLink] = useState<{
    checkinId: string | null;
    choice: InitialCheckinChoice;
  }>(() => parseCheckinQuery());

  useEffect(() => {
    registerServiceWorker().catch(() => undefined);

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const refreshPushStatus = useCallback(async () => {
    const diag = await getPushDiagnostics();
    setPushReady(diag.permission === 'granted' && diag.isSubscribedLocally);
  }, []);

  const loadData = useCallback(async () => {
    if (!session?.user) return;
    setDataLoading(true);
    try {
      const [notesRes, checkinsRes] = await Promise.all([
        supabase
          .from('notes')
          .select('*')
          .order('is_done', { ascending: true })
          .order('created_at', { ascending: false }),
        supabase
          .from('checkins')
          .select('*')
          .order('scheduled_for', { ascending: false })
          .limit(200),
      ]);

      if (!notesRes.error && notesRes.data) {
        setNotes(notesRes.data as StickyNote[]);
      }
      if (!checkinsRes.error && checkinsRes.data) {
        setCheckins(checkinsRes.data as CheckinItem[]);
      }
    } finally {
      setDataLoading(false);
    }
  }, [session?.user]);

  useEffect(() => {
    if (!session?.user) {
      setNotes([]);
      setCheckins([]);
      return;
    }

    loadData();
    refreshPushStatus();

    const channel = supabase
      .channel(`sticknotes-${session.user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notes', filter: `user_id=eq.${session.user.id}` },
        () => loadData(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'checkins', filter: `user_id=eq.${session.user.id}` },
        () => loadData(),
      )
      .subscribe();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadData();
        refreshPushStatus();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const onSwMessage = (event: MessageEvent) => {
      const msg = event.data as { type?: string; url?: string } | undefined;
      if (!msg) return;
      if (msg.type === 'CHECKIN_UPDATED') {
        loadData();
      } else if (msg.type === 'OPEN_URL' && msg.url) {
        try {
          const parsed = new URL(msg.url, window.location.origin);
          window.history.replaceState({}, '', parsed.pathname + parsed.search);
          setPendingDeepLink(parseCheckinQuery());
          loadData();
        } catch {
          // ignore malformed URL
        }
      }
    };
    navigator.serviceWorker?.addEventListener('message', onSwMessage);

    return () => {
      supabase.removeChannel(channel);
      document.removeEventListener('visibilitychange', onVisibility);
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    };
  }, [session?.user, loadData, refreshPushStatus]);

  // Open deep-linked check-in modal once checkins load
  useEffect(() => {
    if (!pendingDeepLink.checkinId || checkins.length === 0) return;
    const match = checkins.find((c) => c.id === pendingDeepLink.checkinId);
    if (match) {
      setActiveCheckin(match);
      setCheckinChoice(pendingDeepLink.choice);
      setPendingDeepLink({ checkinId: null, choice: 'choose' });
      window.history.replaceState({}, '', '/');
    }
  }, [pendingDeepLink, checkins]);

  const stats = useMemo(() => calculateCheckinStats(checkins), [checkins]);

  const activeCheckins = useMemo(
    () =>
      checkins.filter(
        (c) => c.status === 'nudged' || c.status === 'waiting_checkin' || c.status === 'snoozed',
      ),
    [checkins],
  );

  const visibleNotes = useMemo(() => {
    return notes.filter((n) => {
      if (boardFilter === 'active') return !n.is_done;
      if (boardFilter === 'done') return n.is_done;
      return true;
    });
  }, [notes, boardFilter]);

  async function handleSaveNote(values: NoteFormValues) {
    if (!session?.user) return;
    if (editingNote) {
      const reminderChanged = editingNote.reminder_at !== values.reminder_at;
      const { error } = await supabase
        .from('notes')
        .update({
          title: values.title,
          body: values.body,
          color: values.color,
          reminder_at: values.reminder_at,
          repeat_type: values.repeat_type,
          checkin_delay_minutes: values.checkin_delay_minutes,
          ...(reminderChanged ? { reminder_dispatched_at: null } : {}),
        })
        .eq('id', editingNote.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from('notes').insert({
        user_id: session.user.id,
        title: values.title,
        body: values.body,
        color: values.color,
        reminder_at: values.reminder_at,
        repeat_type: values.repeat_type,
        checkin_delay_minutes: values.checkin_delay_minutes,
      });
      if (error) throw new Error(error.message);
    }
    await loadData();
  }

  async function handleToggleDone(note: StickyNote) {
    const nextDone = !note.is_done;
    const { error } = await supabase
      .from('notes')
      .update({
        is_done: nextDone,
        done_at: nextDone ? new Date().toISOString() : null,
      })
      .eq('id', note.id);
    if (!error) {
      await loadData();
    }
  }

  async function handleDeleteNote(note: StickyNote) {
    if (!window.confirm(`Delete sticky note "${note.title}"?`)) return;
    const { error } = await supabase.from('notes').delete().eq('id', note.id);
    if (!error) {
      await loadData();
    }
  }

  async function handleCheckinRespond(
    checkinId: string,
    payload:
      | { answer: 'done' }
      | { answer: 'not_yet'; snoozeUntil: string }
      | { answer: 'skip'; skipReason: string },
  ) {
    const { data, error } = await supabase.functions.invoke('checkin-respond', {
      body: { checkinId, ...payload },
    });
    if (error) {
      throw new Error(error.message || 'Could not submit response');
    }
    if (!data?.ok) {
      throw new Error(data?.error || 'Could not submit response');
    }
    await loadData();
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
  }

  if (authLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center text-sm font-semibold text-slate-600">
        Loading Sticknotes...
      </div>
    );
  }

  if (!session?.user) {
    return <AuthScreen />;
  }

  return (
    <div className="min-h-dvh pb-16">
      <Header
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        onNewNote={() => {
          setEditingNote(null);
          setNoteModalOpen(true);
        }}
        onSignOut={handleSignOut}
        completionRate={stats.completionRate}
        streakDays={stats.currentStreakDays}
        pushReady={pushReady}
        userEmail={session.user.email || ''}
      />

      <main className="mx-auto max-w-6xl px-4 pt-6">
        {!pushReady && activeTab !== 'push' && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-100/85 px-4 py-3 text-xs text-slate-800">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 shrink-0 text-amber-700" />
              <span>
                <strong>Push notifications aren&apos;t active on this device yet.</strong> Enable them so
                reminders arrive even when Sticknotes is closed.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('push')}
              className="rounded-xl bg-slate-900 px-3 py-1.5 font-bold text-white hover:bg-slate-800"
            >
              Set up Push
            </button>
          </div>
        )}

        {activeTab === 'board' && (
          <>
            <CheckinBanner
              activeCheckins={activeCheckins}
              onOpenCheckin={(item, choice = 'choose') => {
                setActiveCheckin(item);
                setCheckinChoice(choice);
              }}
              onQuickDone={(item) => handleCheckinRespond(item.id, { answer: 'done' })}
            />

            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 rounded-xl bg-amber-100/80 p-1 text-xs font-semibold">
                {(
                  [
                    ['active', 'Active'],
                    ['done', 'Done'],
                    ['all', 'All'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setBoardFilter(key)}
                    className={`rounded-lg px-3 py-1.5 transition ${
                      boardFilter === key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <p className="text-xs text-slate-500">
                {dataLoading ? 'Syncing...' : `${visibleNotes.length} note${visibleNotes.length === 1 ? '' : 's'}`}
              </p>
            </div>

            {visibleNotes.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-amber-300 bg-white/55 px-6 py-14 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-200 text-slate-900">
                  <StickyNoteIcon className="h-6 w-6" />
                </div>
                <h2 className="text-base font-bold text-slate-900">
                  {boardFilter === 'done'
                    ? 'No completed notes yet'
                    : 'Your sticky board is clean'}
                </h2>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-600">
                  Pin a sticky note with a reminder time (IST), and I&apos;ll ping you and follow up
                  honestly later.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingNote(null);
                    setNoteModalOpen(true);
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <Plus className="h-4 w-4" />
                  Create Sticky Note
                </button>
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {visibleNotes.map((note) => (
                  <StickyNoteCard
                    key={note.id}
                    note={note}
                    onEdit={(n) => {
                      setEditingNote(n);
                      setNoteModalOpen(true);
                    }}
                    onToggleDone={handleToggleDone}
                    onDelete={handleDeleteNote}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {activeTab === 'history' && (
          <HistoryView
            checkins={checkins}
            onOpenCheckin={(item, choice = 'choose') => {
              setActiveCheckin(item);
              setCheckinChoice(choice);
            }}
          />
        )}

        {activeTab === 'push' && (
          <PushSettingsPanel
            userId={session.user.id}
            onSubscriptionChanged={refreshPushStatus}
          />
        )}
      </main>

      <NoteModal
        isOpen={noteModalOpen}
        editingNote={editingNote}
        onClose={() => {
          setNoteModalOpen(false);
          setEditingNote(null);
        }}
        onSave={handleSaveNote}
      />

      <CheckinModal
        checkin={activeCheckin}
        initialChoice={checkinChoice}
        onClose={() => setActiveCheckin(null)}
        onRespond={handleCheckinRespond}
      />
    </div>
  );
}

export default App;
