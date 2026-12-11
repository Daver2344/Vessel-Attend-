import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import {
  ActiveTab,
  AttendanceSession,
  AttendanceSessionInput,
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
  createSessionApi,
  deleteMemberApi,
  deleteSessionApi,
  fetchBootstrap,
  saveSettingsApi,
  updateMemberApi,
  updateSessionApi,
} from './services/api';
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

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await fetchBootstrap();
      setSupabaseConfigured(payload.supabaseConfigured);
      setSchemaReady(payload.schemaReady);
      setSetupError(payload.error);
      setSettings(payload.settings);
      setMembers(payload.members);
      setSessions(payload.sessions);
    } catch (err) {
      setNotice({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to load attendance records.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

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
    } catch {
      // Keep visual theme preference locally in session if DB is unavailable
    }
  };

  const handleSaveSettings = async (next: ChapelSettings) => {
    setBusy(true);
    try {
      const saved = await saveSettingsApi(next);
      setSettings(saved);
      showSuccess('Settings saved.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async (input: MemberInput) => {
    setBusy(true);
    try {
      const created = await createMemberApi(input);
      setMembers((prev) => [...prev, created]);
      showSuccess(`${created.fullName} added to ${getPanelLabel(created.gender)}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateMember = async (id: string, input: MemberInput) => {
    setBusy(true);
    try {
      const updated = await updateMemberApi(id, input);
      setMembers((prev) => prev.map((m) => (m.id === id ? updated : m)));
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
      setMembers((prev) => [...prev, ...result.members]);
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
      setMembers((prev) => prev.filter((m) => m.id !== id));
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
      if (editingId) {
        const updated = await updateSessionApi(editingId, input);
        setSessions((prev) =>
          prev.map((s) => (s.id === editingId ? updated : s)),
        );
        setEditingSession(null);
        setSelectedRecordSessionId(updated.id);
        setActiveTab('records');
        showSuccess('Attendance session updated.');
      } else {
        const created = await createSessionApi(input);
        setSessions((prev) => [created, ...prev]);
        setSelectedRecordSessionId(created.id);
        setActiveTab('records');
        showSuccess('Attendance session saved.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAutoSaveSession = async (
    input: AttendanceSessionInput,
    editingId?: string,
  ): Promise<AttendanceSession> => {
    setBusy(true);
    try {
      if (editingId) {
        const updated = await updateSessionApi(editingId, input);
        setSessions((prev) =>
          prev.map((session) => (session.id === editingId ? updated : session)),
        );
        return updated;
      }
      const created = await createSessionApi(input);
      setSessions((prev) => [created, ...prev]);
      return created;
    } finally {
      setBusy(false);
    }
  };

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
