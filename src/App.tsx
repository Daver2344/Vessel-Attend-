import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import {
  ActiveTab,
  AttendanceSession,
  AttendanceSessionInput,
  BootstrapPayload,
  ChapelSettings,
  Member,
  MemberGender,
  MemberInput,
} from './types';
import {
  DEFAULT_SETTINGS,
  getGenderLabel,
  getPanelLabel,
} from './utils/formatters';
import {
  applyThemePalette,
  getSavedThemePalette,
  ThemePalette,
} from './utils/themePalette';
import {
  bulkImportMembersApi,
  createMemberApi,
  deleteMemberApi,
  deleteSessionApi,
  fetchBootstrap,
  saveSettingsApi,
  updateMemberApi,
  updateSessionApi,
  syncOfflineAttendanceApi,
} from './services/api';
import {
  acknowledgePendingSession,
  cacheBootstrap,
  deleteCachedSession,
  mergePendingWithServer,
  makeLocalSession,
  queueAttendanceSession,
  readCachedBootstrap,
  readPendingSessions,
  toSyncItem,
  updateCachedBootstrap,
  updateCachedSession,
} from './services/offlineAttendance';
import { Sidebar } from './components/Sidebar';
import { Dashboard } from './components/Dashboard';
import { SessionRecorder } from './components/SessionRecorder';
import { HistoryView } from './components/HistoryView';
import { MembersView } from './components/MembersView';
import { SettingsView } from './components/SettingsView';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [activePanel, setActivePanel] = useState<MemberGender>('male');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [offlineSyncFailed, setOfflineSyncFailed] = useState(false);
  const syncLockRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);

  const [palette, setPalette] = useState<ThemePalette>(getSavedThemePalette);

  const [supabaseConfigured, setSupabaseConfigured] = useState(true);
  const [schemaReady, setSchemaReady] = useState(true);
  const [setupError, setSetupError] = useState<string | undefined>(undefined);

  const [settings, setSettings] = useState<ChapelSettings>(DEFAULT_SETTINGS);
  const [members, setMembers] = useState<Member[]>([]);
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);

  const [editingSession, setEditingSession] =
    useState<AttendanceSession | null>(null);
  const [selectedRecordSessionId, setSelectedRecordSessionId] = useState<
    string | null
  >(null);

  const { maleCount, femaleCount, panelMembers, panelSessions } = useMemo(() => {
    let male = 0;
    let female = 0;
    const scopedMembers: Member[] = [];
    for (const member of members) {
      const gender = member.gender === 'female' ? 'female' : 'male';
      if (gender === 'female') female += 1;
      else male += 1;
      if (gender === activePanel) {
        scopedMembers.push(member);
      }
    }
    const scopedSessions = sessions.filter(
      (session) => (session.panel === 'female' ? 'female' : 'male') === activePanel,
    );
    return {
      maleCount: male,
      femaleCount: female,
      panelMembers: scopedMembers,
      panelSessions: scopedSessions,
    };
  }, [members, sessions, activePanel]);

  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const showPayload = useCallback(async (payload: BootstrapPayload) => {
    setSupabaseConfigured(payload.supabaseConfigured);
    setSchemaReady(payload.schemaReady);
    setSetupError(payload.error);
    setSettings(payload.settings);
    setMembers(payload.members);
    const pending = await readPendingSessions().catch(() => []);
    setPendingSyncCount(pending.length);
    const merged = new Map(payload.sessions.map((session) => [session.id, session]));
    for (const item of pending) merged.set(item.id, makeLocalSession(item));
    setSessions([...merged.values()]);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await fetchBootstrap();
      await cacheBootstrap(payload).catch(() => undefined);
      await showPayload(payload);
    } catch (err) {
      const cached = await readCachedBootstrap().catch(() => undefined);
      if (cached) {
        await showPayload(cached);
        setNotice({
          type: 'success',
          message: 'Offline mode: using the roster saved on this device. New attendance marks will sync when internet returns.',
        });
      } else {
        setNotice({
          type: 'error',
          message: err instanceof Error ? err.message : 'Unable to load attendance records.',
        });
      }
    } finally {
      setLoading(false);
    }
  }, [showPayload]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const runPendingSync = useCallback(async () => {
    if (!navigator.onLine || syncLockRef.current) return;
    syncLockRef.current = true;
    setIsSyncingOffline(true);
    setOfflineSyncFailed(false);
    try {
      while (navigator.onLine) {
        const pending = await readPendingSessions();
        if (pending.length === 0) break;
        const batch = pending.slice(0, 25);
        const syncItems = batch.map(toSyncItem);
        const savedSessions = await syncOfflineAttendanceApi(syncItems);
        const savedById = new Map(savedSessions.map((session) => [session.id, session]));
        for (const [index, sent] of batch.entries()) {
          const saved = savedById.get(sent.id);
          if (!saved) throw new Error('The server did not confirm every attendance session.');
          await updateCachedSession(saved);
          const remaining = await acknowledgePendingSession(syncItems[index], saved);
          setSessions((current) => {
            const result = current.filter((session) => session.id !== saved.id);
            result.unshift(remaining ? mergePendingWithServer(saved, remaining) : saved);
            return result;
          });
        }
        setPendingSyncCount((await readPendingSessions()).length);
      }
      setPendingSyncCount((await readPendingSessions()).length);
    } catch {
      setOfflineSyncFailed(true);
      setPendingSyncCount((await readPendingSessions().catch(() => [])).length);
      if (navigator.onLine) {
        if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = window.setTimeout(() => void runPendingSync(), 15_000);
      }
    } finally {
      syncLockRef.current = false;
      setIsSyncingOffline(false);
    }
  }, []);

  const schedulePendingSync = useCallback((delay = 250) => {
    if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => void runPendingSync(), delay);
  }, [runPendingSync]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      schedulePendingSync(0);
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    void readPendingSessions().then((pending) => {
      setPendingSyncCount(pending.length);
      if (pending.length > 0 && navigator.onLine) schedulePendingSync(0);
    });
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
    };
  }, [schedulePendingSync]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
    document.title = settings.appName || 'Vessels Attend';
  }, [settings.theme, settings.appName]);

  useEffect(() => {
    applyThemePalette(palette);
  }, [palette]);

  const showSuccess = (message: string) => {
    setNotice({ type: 'success', message });
  };

  const showError = (message: string) => {
    setNotice({ type: 'error', message });
  };

  const handleSelectTab = (tab: ActiveTab) => {
    if (tab !== 'record') {
      setEditingSession(null);
    }
    setActiveTab(tab);
  };

  const handleSelectPanel = (panel: MemberGender) => {
    if (panel === activePanel) return;
    if (editingSession && editingSession.panel !== panel) {
      setEditingSession(null);
    }
    setSelectedRecordSessionId(null);
    setActivePanel(panel);
  };

  const handleToggleTheme = async () => {
    const nextTheme: ChapelSettings['theme'] =
      settings.theme === 'dark' ? 'light' : 'dark';
    const nextSettings: ChapelSettings = { ...settings, theme: nextTheme };
    setSettings(nextSettings);
    void updateCachedBootstrap({ settings: nextSettings });

    if (!supabaseConfigured || !schemaReady) return;
    try {
      const saved = await saveSettingsApi(nextSettings);
      setSettings(saved);
    } catch {
      // Keep visual theme preference locally in session if DB is unavailable
    }
  };

  const handleSaveSettings = async (next: ChapelSettings) => {
    setBusy(true);
    try {
      const saved = await saveSettingsApi(next);
      setSettings(saved);
      void updateCachedBootstrap({ settings: saved });
      showSuccess('Settings saved.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async (input: MemberInput) => {
    setBusy(true);
    try {
      const created = await createMemberApi(input);
      const nextMembers = [...members, created];
      setMembers(nextMembers);
      void updateCachedBootstrap({ members: nextMembers });
      showSuccess(`${created.fullName} added to ${getPanelLabel(created.gender)}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateMember = async (id: string, input: MemberInput) => {
    setBusy(true);
    try {
      const updated = await updateMemberApi(id, input);
      const nextMembers = members.map((m) => (m.id === id ? updated : m));
      setMembers(nextMembers);
      void updateCachedBootstrap({ members: nextMembers });
      showSuccess(
        `${updated.fullName} updated (${getGenderLabel(updated.gender)} Panel).`,
      );
    } finally {
      setBusy(false);
    }
  };

  const handleBulkImportMembers = async (inputs: MemberInput[]) => {
    setBusy(true);
    try {
      const result = await bulkImportMembersApi(inputs);
      const nextMembers = [...members, ...result.members];
      setMembers(nextMembers);
      void updateCachedBootstrap({ members: nextMembers });
      const importedMale = result.members.filter((m) => m.gender !== 'female').length;
      const importedFemale = result.members.filter((m) => m.gender === 'female').length;
      if (importedMale > 0 && importedFemale > 0) {
        showSuccess(
          `Imported ${result.insertedCount} members (${importedMale} Male, ${importedFemale} Female).`,
        );
      } else if (importedFemale > 0) {
        showSuccess(
          `Imported ${result.insertedCount} Female member${result.insertedCount === 1 ? '' : 's'} into Female Panel.`,
        );
      } else {
        showSuccess(
          `Imported ${result.insertedCount} Male member${result.insertedCount === 1 ? '' : 's'} into Male Panel.`,
        );
      }
      return result;
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteMember = async (id: string) => {
    setBusy(true);
    try {
      await deleteMemberApi(id);
      const nextMembers = members.filter((m) => m.id !== id);
      setMembers(nextMembers);
      void updateCachedBootstrap({ members: nextMembers });
      setSessions((prev) =>
        prev.map((session) => {
          if (!session.records[id]) return session;
          const nextRecords = { ...session.records };
          delete nextRecords[id];
          return { ...session, records: nextRecords };
        }),
      );
      showSuccess('Member removed.');
    } catch (err) {
      showError(
        err instanceof Error ? err.message : 'Failed to delete member.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSession = async (
    input: AttendanceSessionInput,
    editingId?: string,
  ) => {
    setBusy(true);
    try {
      const existing = sessions.find((session) => session.id === editingId);
      const pending = await queueAttendanceSession(input, editingId, existing);
      const savedLocally = makeLocalSession(pending);
      setSessions((prev) => [savedLocally, ...prev.filter((session) => session.id !== savedLocally.id)]);
      setPendingSyncCount((await readPendingSessions()).length);
      setEditingSession(null);
      setSelectedRecordSessionId(savedLocally.id);
      setActiveTab('records');
      showSuccess('Attendance saved on this device. It will sync automatically when internet is available.');
      schedulePendingSync(0);
    } finally {
      setBusy(false);
    }
  };

  const handleAutoSaveSession = async (
    input: AttendanceSessionInput,
    editingId?: string,
  ): Promise<AttendanceSession> => {
    const existing = sessions.find((session) => session.id === editingId);
    const pending = await queueAttendanceSession(input, editingId, existing);
    const savedLocally = makeLocalSession(pending);
    setSessions((prev) => [savedLocally, ...prev.filter((session) => session.id !== savedLocally.id)]);
    setPendingSyncCount((await readPendingSessions()).length);
    schedulePendingSync(100);
    return savedLocally;
  };

  const handleSaveSessionCorrections = async (
    id: string,
    input: AttendanceSessionInput,
  ) => {
    setBusy(true);
    try {
      const updated = await updateSessionApi(id, input);
      setSessions((prev) => prev.map((s) => (s.id === id ? updated : s)));
      void updateCachedSession(updated);
      showSuccess('Attendance corrections saved.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSession = async (id: string) => {
    setBusy(true);
    try {
      await deleteSessionApi(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      void deleteCachedSession(id);
      showSuccess('Attendance session deleted.');
    } catch (err) {
      showError(
        err instanceof Error ? err.message : 'Failed to delete session.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row app-canvas text-[var(--text-primary)]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        activePanel={activePanel}
        onSelectPanel={handleSelectPanel}
        maleCount={maleCount}
        femaleCount={femaleCount}
        settings={settings}
        onToggleTheme={() => void handleToggleTheme()}
      />

      <main className="flex-1 min-w-0 px-3.5 pt-4 pb-24 sm:px-6 sm:pt-6 lg:px-8 lg:py-8">
        {!loading && activeTab !== 'settings' && (
          <div className="lg:hidden max-w-6xl mx-auto mb-4">
            <div
              role="group"
              aria-label="Select member panel"
              className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] shadow-xs"
            >
              <button
                type="button"
                onClick={() => handleSelectPanel('male')}
                aria-pressed={activePanel === 'male'}
                className={`tap-press min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors ${
                  activePanel === 'male'
                    ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>Male Panel</span>
                <span
                  className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded-md ${
                    activePanel === 'male'
                      ? 'bg-white/15 text-white'
                      : 'bg-[var(--surface-muted)] text-[var(--text-secondary)]'
                  }`}
                >
                  {maleCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectPanel('female')}
                aria-pressed={activePanel === 'female'}
                className={`tap-press min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors ${
                  activePanel === 'female'
                    ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>Female Panel</span>
                <span
                  className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded-md ${
                    activePanel === 'female'
                      ? 'bg-white/15 text-white'
                      : 'bg-[var(--surface-muted)] text-[var(--text-secondary)]'
                  }`}
                >
                  {femaleCount}
                </span>
              </button>
            </div>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className={`max-w-6xl mx-auto mb-5 rounded-xl px-4 py-3 text-xs sm:text-sm font-medium flex items-center justify-between gap-3 border shadow-xs ${
              notice.type === 'success'
                ? 'bg-[var(--brand-soft)] border-[var(--brand-primary)]/25 text-[var(--brand-soft-text)]'
                : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {notice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span className="break-words">{notice.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss message"
              className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {(!isOnline || pendingSyncCount > 0 || isSyncingOffline || offlineSyncFailed) && (
          <div
            role="status"
            aria-live="polite"
            className={`max-w-6xl mx-auto mb-5 rounded-xl px-4 py-3 text-xs sm:text-sm font-medium border ${
              offlineSyncFailed
                ? 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-100'
                : 'bg-[var(--brand-soft)] border-[var(--brand-primary)]/25 text-[var(--brand-soft-text)]'
            }`}
          >
            {!isOnline
              ? `Offline — marks are saved on this device. ${pendingSyncCount} attendance session${pendingSyncCount === 1 ? '' : 's'} waiting to sync.`
              : offlineSyncFailed
                ? `Your marks are saved on this device. Sync will retry automatically (${pendingSyncCount} session${pendingSyncCount === 1 ? '' : 's'} waiting).`
                : isSyncingOffline
                  ? `Syncing saved attendance in the background${pendingSyncCount ? ` · ${pendingSyncCount} session${pendingSyncCount === 1 ? '' : 's'} queued` : ''}…`
                  : `${pendingSyncCount} attendance session${pendingSyncCount === 1 ? '' : 's'} saved on this device and waiting to sync.`}
          </div>
        )}

        {loading ? (
          <div className="max-w-6xl mx-auto rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] shadow-[var(--card-shadow)] p-10 text-center text-sm text-[var(--text-secondary)]">
            Loading {settings.appName}...
          </div>
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <Dashboard
                settings={settings}
                activePanel={activePanel}
                maleCount={maleCount}
                femaleCount={femaleCount}
                members={panelMembers}
                sessions={panelSessions}
                supabaseConfigured={supabaseConfigured}
                schemaReady={schemaReady}
                setupError={setupError}
                onSwitchPanel={handleSelectPanel}
                onTakeAttendance={() => {
                  setEditingSession(null);
                  setActiveTab('record');
                }}
                onOpenRecords={(sessionId) => {
                  setSelectedRecordSessionId(sessionId ?? null);
                  setActiveTab('records');
                }}
                onOpenMembers={() => setActiveTab('members')}
                onRetryConnection={() => void loadData()}
              />
            )}

            {activeTab === 'record' && (
              <SessionRecorder
                activePanel={activePanel}
                members={panelMembers}
                settings={settings}
                editingSession={editingSession}
                saving={busy}
                onSaveSession={handleSaveSession}
                onAutoSaveSession={handleAutoSaveSession}
                onCancelEdit={() => {
                  setEditingSession(null);
                  setActiveTab('records');
                }}
                onGoToMembers={() => setActiveTab('members')}
              />
            )}

            {activeTab === 'records' && (
              <HistoryView
                activePanel={activePanel}
                sessions={panelSessions}
                members={panelMembers}
                allMembers={members}
                settings={settings}
                initialSessionId={selectedRecordSessionId}
                busy={busy}
                onSaveSessionCorrections={handleSaveSessionCorrections}
                onEditFullSession={(session) => {
                  setActivePanel(session.panel);
                  setEditingSession(session);
                  setActiveTab('record');
                }}
                onDeleteSession={handleDeleteSession}
                onClearInitialSession={() => setSelectedRecordSessionId(null)}
              />
            )}

            {activeTab === 'members' && (
              <MembersView
                activePanel={activePanel}
                members={panelMembers}
                allMembers={members}
                busy={busy}
                onAddMember={handleAddMember}
                onUpdateMember={handleUpdateMember}
                onBulkImportMembers={handleBulkImportMembers}
                onDeleteMember={handleDeleteMember}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                settings={settings}
                palette={palette}
                saving={busy}
                onChangePalette={setPalette}
                onSaveSettings={handleSaveSettings}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default App;
