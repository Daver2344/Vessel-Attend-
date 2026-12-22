import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import {
  ActiveTab,
  AttendanceSession,
  AttendanceSessionInput,
  AttendanceStatus,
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
import { publishPublicBranding } from './utils/publicBranding';
import {
  bulkImportMembersApi,
  createSessionApi,
  createMemberApi,
  deleteMemberApi,
  deleteSessionApi,
  fetchBootstrap,
  fetchSessionsPageApi,
  saveAttendanceRecordApi,
  saveSettingsApi,
  updateSessionMetadataApi,
  updateMemberApi,
  updateSessionApi,
  syncOfflineAttendanceApi,
  ApiError,
  OfflineAttendanceConflict,
} from './services/api';
import {
  acknowledgePendingSession,
  acknowledgePendingChanges,
  blockPendingSession,
  clearCachedBootstrap,
  mergePendingWithServer,
  makeLocalSession,
  resolvePendingRecordConflict,
  retryBlockedPendingSessions,
  readPendingSessions,
  toSyncItem,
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
  const [hasMoreSessions, setHasMoreSessions] = useState(false);
  const [loadingMoreSessions, setLoadingMoreSessions] = useState(false);
  const [sessionOffset, setSessionOffset] = useState(0);
  const [offlineSyncFailed, setOfflineSyncFailed] = useState(false);
  const [offlineSyncError, setOfflineSyncError] = useState('');
  const [syncConflicts, setSyncConflicts] = useState<OfflineAttendanceConflict[]>([]);
  const syncRetryAttemptRef = useRef(0);
  const syncLockRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const onlineDraftSessionRef = useRef<AttendanceSession | null>(null);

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
    setHasMoreSessions(Boolean(payload.hasMoreSessions));
    setSessionOffset(payload.sessions.length);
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
      await clearCachedBootstrap().catch(() => undefined);
      await showPayload(payload);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error
          ? err.message
          : 'Connect to the internet to load attendance records.',
      });
    } finally {
      setLoading(false);
    }
  }, [showPayload]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRemoteAttendanceRecord = useCallback((
    sessionId: string,
    memberId: string,
    status: AttendanceSession['records'][string] | null,
    version: number,
  ) => {
    const mergeRecord = (session: AttendanceSession): AttendanceSession => {
      if (session.id !== sessionId) return session;
      const records = { ...session.records };
      if (status === null) delete records[memberId];
      else records[memberId] = status;
      return {
        ...session,
        records,
        recordVersions: { ...(session.recordVersions ?? {}), [memberId]: version },
      };
    };
    setSessions((current) => current.map(mergeRecord));
    setEditingSession((current) => current ? mergeRecord(current) : current);
  }, []);

  useEffect(() => {
    const sessionId = editingSession?.id ?? selectedRecordSessionId;
    if (!sessionId) return;
    const source = new EventSource(`/api/sessions/${encodeURIComponent(sessionId)}/events`);
    source.addEventListener('attendance', (message) => {
      try {
        const update = JSON.parse((message as MessageEvent<string>).data) as {
          memberId?: string;
          status?: AttendanceSession['records'][string] | null;
          version?: number;
        };
        if (update.memberId && Number.isSafeInteger(update.version)) {
          handleRemoteAttendanceRecord(sessionId, update.memberId, update.status ?? null, update.version as number);
        }
      } catch {
        // Ignore a malformed event and keep the stream open for later updates.
      }
    });
    return () => source.close();
  }, [editingSession?.id, selectedRecordSessionId, handleRemoteAttendanceRecord]);

  const runPendingSync = useCallback(async () => {
    if (!navigator.onLine || syncLockRef.current) return;
    syncLockRef.current = true;
    setIsSyncingOffline(true);
    setOfflineSyncFailed(false);
    try {
      while (navigator.onLine) {
        const pending = (await readPendingSessions()).filter((item) => !item.syncBlocked);
        if (pending.length === 0) break;
        const batch = pending.slice(0, 25);
        const syncItems = batch.map(toSyncItem);
        const result = await syncOfflineAttendanceApi(syncItems);
        const savedById = new Map(result.sessions.map((session) => [session.id, session]));
        const conflictsBySession = new Set(result.conflicts.map((conflict) => conflict.sessionId));
        for (const [index, sent] of batch.entries()) {
          const saved = savedById.get(sent.id);
          if (!saved) throw new Error('The server did not confirm every attendance session.');
          if (conflictsBySession.has(sent.id)) {
            const conflictsForSession = result.conflicts.filter((conflict) => conflict.sessionId === sent.id);
            await acknowledgePendingChanges(
              syncItems[index],
              saved,
              new Set(conflictsForSession.map((conflict) => conflict.memberId)),
            );
            const latestPending = await readPendingSessions();
            const pendingItem = latestPending.find((item) => item.id === sent.id);
            if (pendingItem) {
              setSessions((current) => [
                mergePendingWithServer(saved, pendingItem),
                ...current.filter((session) => session.id !== saved.id),
              ]);
            }
            continue;
          }
          const remaining = await acknowledgePendingSession(syncItems[index], saved);
          setSessions((current) => {
            const result = current.filter((session) => session.id !== saved.id);
            result.unshift(remaining ? mergePendingWithServer(saved, remaining) : saved);
            return result;
          });
        }
        if (result.conflicts.length) {
          for (const sessionId of conflictsBySession) {
            await blockPendingSession(sessionId, 'Attendance conflict needs review.');
          }
          setSyncConflicts((current) => {
            const next = new Map(current.map((item) => [`${item.sessionId}:${item.memberId}`, item]));
            for (const item of result.conflicts) next.set(`${item.sessionId}:${item.memberId}`, item);
            return [...next.values()];
          });
          setOfflineSyncFailed(true);
          setOfflineSyncError('Attendance conflict needs review.');
          break;
        }
        setPendingSyncCount((await readPendingSessions()).length);
      }
      setPendingSyncCount((await readPendingSessions()).length);
      if ((await readPendingSessions()).length === 0) syncRetryAttemptRef.current = 0;
      setOfflineSyncError('');
    } catch (err) {
      setOfflineSyncFailed(true);
      setPendingSyncCount((await readPendingSessions().catch(() => [])).length);
      const permanent = err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429;
      setOfflineSyncError(err instanceof Error ? err.message : 'Attendance sync failed.');
      if (permanent) {
        const pending = await readPendingSessions().catch(() => []);
        for (const item of pending) await blockPendingSession(item.id, err instanceof Error ? err.message : 'Attendance sync failed.');
      } else if (navigator.onLine) {
        syncRetryAttemptRef.current += 1;
        const retryDelay = Math.min(5 * 60_000, 5_000 * 2 ** Math.min(syncRetryAttemptRef.current - 1, 6));
        if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = window.setTimeout(() => void runPendingSync(), retryDelay);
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

  const resolveSyncConflict = async (conflict: OfflineAttendanceConflict, keepLocal: boolean) => {
    const chosenStatus = keepLocal ? conflict.status : conflict.latest.status;
    await resolvePendingRecordConflict(
      conflict.sessionId,
      conflict.memberId,
      chosenStatus,
      conflict.latest.status,
      conflict.latest.version,
    );
    setSyncConflicts((current) => current.filter((item) => item !== conflict));
    setOfflineSyncFailed(false);
    setOfflineSyncError('');
    setPendingSyncCount((await readPendingSessions()).length);
    schedulePendingSync(0);
  };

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

    if (!supabaseConfigured || !schemaReady) return;
    try {
      const saved = await saveSettingsApi(nextSettings);
      setSettings(saved);
      publishPublicBranding(saved);
    } catch {
      // Keep visual theme preference locally in session if DB is unavailable
    }
  };

  const handleSaveSettings = async (next: ChapelSettings) => {
    setBusy(true);
    try {
      const saved = await saveSettingsApi(next);
      setSettings(saved);
      publishPublicBranding(saved);
      showSuccess('Settings saved.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      const response = await fetch('/api/access', {
        method: 'POST',
        cache: 'no-store',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.signedOut !== true) {
        throw new Error('Could not log out. Check your connection and try again.');
      }
    } catch (error) {
      showError(
        error instanceof Error
          ? error.message
          : 'Could not log out. Check your connection and try again.',
      );
      return;
    }

    try { localStorage.removeItem('vhm-app-unlocked-on-device-v1'); } catch { /* Ignore unavailable browser storage. */ }
    await clearCachedBootstrap().catch(() => undefined);
    window.location.assign('/app');
  };

  const handleLoadMoreSessions = async () => {
    if (loadingMoreSessions || !hasMoreSessions) return;
    setLoadingMoreSessions(true);
    try {
      const page = await fetchSessionsPageApi(sessionOffset, 100);
      setSessions((current) => {
        const byId = new Map(current.map((session) => [session.id, session]));
        for (const session of page.sessions) byId.set(session.id, session);
        return [...byId.values()];
      });
      setSessionOffset((current) => current + page.sessions.length);
      setHasMoreSessions(page.hasMore);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not load older attendance records.');
    } finally {
      setLoadingMoreSessions(false);
    }
  };

  const handleAddMember = async (input: MemberInput) => {
    setBusy(true);
    try {
      const created = await createMemberApi(input);
      const nextMembers = [...members, created];
      setMembers(nextMembers);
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

  const persistSessionOnline = async (
    input: AttendanceSessionInput,
    requestedId?: string,
  ): Promise<AttendanceSession> => {
    const sessionId = requestedId ?? onlineDraftSessionRef.current?.id;
    let current = sessionId
      ? (onlineDraftSessionRef.current?.id === sessionId ? onlineDraftSessionRef.current : undefined) ??
        sessions.find((session) => session.id === sessionId) ??
        (editingSession?.id === sessionId ? editingSession : undefined)
      : undefined;

    if (!current) {
      current = await createSessionApi({ ...input, records: {} });
      onlineDraftSessionRef.current = current;
      setSessions((prev) => [current!, ...prev.filter((session) => session.id !== current!.id)]);
    } else {
      await updateSessionMetadataApi(current.id, {
        category: input.category,
        panel: input.panel ?? current.panel,
        date: input.date,
        description: input.description ?? '',
      });
    }

    const records = { ...current.records };
    const recordVersions = { ...(current.recordVersions ?? {}) };
    const memberIds = [...new Set([...Object.keys(records), ...Object.keys(input.records)])];
    const changes = memberIds.flatMap((memberId) => {
      const previous = records[memberId] ?? null;
      const next = input.records[memberId] ?? null;
      return previous === next ? [] : [{ memberId, next }];
    });

    for (let start = 0; start < changes.length; start += 25) {
      const batch = changes.slice(start, start + 25);
      const results = await Promise.allSettled(batch.map(({ memberId, next }) =>
        saveAttendanceRecordApi(
          current!.id,
          memberId,
          next as AttendanceStatus | null,
          recordVersions[memberId] ?? 0,
        ),
      ));
      let firstFailure: unknown;
      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          firstFailure ??= result.reason;
          return;
        }
        const { memberId } = batch[index];
        if (result.value.status === null) delete records[memberId];
        else records[memberId] = result.value.status;
        recordVersions[memberId] = result.value.version;
      });
      current = {
        ...current,
        records: { ...records },
        recordVersions: { ...recordVersions },
      };
      onlineDraftSessionRef.current = current;
      setSessions((prev) => [current!, ...prev.filter((session) => session.id !== current!.id)]);
      if (firstFailure) throw firstFailure;
    }

    const saved: AttendanceSession = {
      ...current,
      category: input.category,
      panel: input.panel ?? current.panel,
      date: input.date,
      description: input.description ?? '',
      records,
      recordVersions,
      updatedAt: new Date().toISOString(),
    };
    onlineDraftSessionRef.current = saved;
    setSessions((prev) => [saved, ...prev.filter((session) => session.id !== saved.id)]);
    return saved;
  };

  const handleSaveSession = async (
    input: AttendanceSessionInput,
    editingId?: string,
  ) => {
    setBusy(true);
    try {
      const saved = await persistSessionOnline(input, editingId);
      setEditingSession(null);
      setSelectedRecordSessionId(saved.id);
      setActiveTab('records');
      onlineDraftSessionRef.current = null;
      showSuccess('Attendance saved online.');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not save attendance online. Check your connection and try again.');
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const handleAutoSaveSession = async (
    input: AttendanceSessionInput,
    editingId?: string,
  ): Promise<AttendanceSession> => persistSessionOnline(input, editingId);

  const handleSaveSessionCorrections = async (
    id: string,
    input: AttendanceSessionInput,
  ) => {
    setBusy(true);
    try {
      const updated = await updateSessionApi(id, input);
      setSessions((prev) => prev.map((s) => (s.id === id ? updated : s)));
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
    <div className="min-h-[100dvh] flex flex-col lg:flex-row app-canvas text-[var(--text-primary)]">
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

      <main className="flex-1 min-w-0 px-3.5 pt-3 pb-[calc(4rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 sm:pb-8 lg:px-8 lg:py-8">
        {!loading && activeTab !== 'settings' && (
          <div className="lg:hidden max-w-xl mx-auto mb-3.5 sm:mb-4">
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

        {!isOnline && (
          <div className="max-w-6xl mx-auto mb-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100" role="alert">
            Internet connection lost. Attendance changes cannot be saved until you reconnect.
          </div>
        )}

        {(pendingSyncCount > 0 || isSyncingOffline || offlineSyncFailed) && (
          <div className="max-w-6xl mx-auto mb-2 flex justify-end">
            <span
              role="status"
              aria-live="polite"
              className={`inline-flex items-center gap-1.5 text-[10px] sm:text-xs font-medium ${offlineSyncFailed ? 'text-amber-700 dark:text-amber-300' : 'text-[var(--text-secondary)]'}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${offlineSyncFailed ? 'bg-amber-500' : 'bg-[var(--brand-primary)] animate-pulse'}`} />
              {offlineSyncFailed
                ? `Older queued attendance needs attention (${pendingSyncCount} remaining)`
                : isSyncingOffline
                  ? `Finishing attendance saved before online-only mode (${pendingSyncCount} remaining)`
                  : `Attendance saved before online-only mode (${pendingSyncCount} remaining)`}
            </span>
            {offlineSyncFailed && syncConflicts.length === 0 && isOnline && (
              <button
                type="button"
                onClick={() => { void retryBlockedPendingSessions().then(() => schedulePendingSync(0)); }}
                className="ml-2 min-h-[32px] rounded-lg border border-[var(--border-subtle)] px-2.5 text-[10px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {offlineSyncFailed && syncConflicts.length === 0 && offlineSyncError && (
          <p className="max-w-6xl mx-auto mb-2 text-right text-[10px] sm:text-xs text-amber-700 dark:text-amber-300" role="alert">{offlineSyncError}. Older queued marks remain saved on this device.</p>
        )}

        {syncConflicts.length > 0 && (
          <section className="max-w-6xl mx-auto mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100" aria-live="polite">
            <h2 className="text-sm font-bold">Review attendance changes</h2>
            <p className="mt-1 text-xs leading-5">A mark saved before online-only mode conflicts with a newer server value. Choose which value to keep for each member. The older mark stays saved until you choose.</p>
            <div className="mt-3 space-y-2">
              {syncConflicts.map((conflict) => {
                const memberName = members.find((member) => member.id === conflict.memberId)?.fullName ?? 'Member';
                const statusLabel = (status: string | null) => status ? status[0].toUpperCase() + status.slice(1) : 'Unmarked';
                return (
                  <div key={`${conflict.sessionId}:${conflict.memberId}`} className="rounded-lg border border-amber-200 bg-white/70 p-3 dark:border-amber-800 dark:bg-black/10">
                    <p className="text-xs font-semibold">{memberName}</p>
                    <p className="mt-1 text-xs">Your mark: <strong>{statusLabel(conflict.status)}</strong> · Latest saved: <strong>{statusLabel(conflict.latest.status)}</strong></p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" onClick={() => void resolveSyncConflict(conflict, true)} className="min-h-[36px] rounded-lg bg-[var(--brand-primary)] px-3 text-xs font-semibold text-white">Keep my mark</button>
                      <button type="button" onClick={() => void resolveSyncConflict(conflict, false)} className="min-h-[36px] rounded-lg border border-amber-400 px-3 text-xs font-semibold">Use latest mark</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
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
                online={isOnline}
                onSaveSession={handleSaveSession}
                onAutoSaveSession={handleAutoSaveSession}
                onCancelEdit={() => {
                  setEditingSession(null);
                  onlineDraftSessionRef.current = null;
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
                hasMoreSessions={hasMoreSessions}
                loadingMoreSessions={loadingMoreSessions}
                onLoadMoreSessions={() => void handleLoadMoreSessions()}
                onSaveSessionCorrections={handleSaveSessionCorrections}
                onRemoteAttendanceRecord={handleRemoteAttendanceRecord}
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
                onLogout={handleLogout}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default App;
