import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  CalendarRange,
  Check,
  ChevronDown,
  Download,
  Eye,
  FileSpreadsheet,
  History,
  Landmark,
  Pencil,
  Printer,
  Search,
  SlidersHorizontal,
  Sunrise,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  ACADEMIC_LEVELS,
  AttendanceSession,
  AttendanceSessionInput,
  AttendanceStatus,
  ChapelSettings,
  Member,
  MemberGender,
  ServiceCategory,
} from '../types';
import {
  exportAttendanceCsv,
  exportAttendanceXlsx,
} from '../utils/excel';
import {
  formatDisplayDate,
  getCategoryLabel,
  getInitials,
  getPanelLabel,
  getSemesterLabel,
  getSessionCounts,
  getStatusLabel,
} from '../utils/formatters';
import { ConfirmDialog } from './ConfirmDialog';
import { ApiError } from '../services/api';

interface HistoryViewProps {
  activePanel: MemberGender;
  sessions: AttendanceSession[];
  members: Member[];
  allMembers: Member[];
  settings: ChapelSettings;
  initialSessionId?: string | null;
  busy: boolean;
  hasMoreSessions: boolean;
  loadingMoreSessions: boolean;
  onLoadMoreSessions: () => void;
  onSaveSessionCorrections: (
    id: string,
    input: AttendanceSessionInput,
  ) => Promise<void>;
  onRemoteAttendanceRecord: (
    sessionId: string,
    memberId: string,
    status: AttendanceStatus | null,
    version: number,
  ) => void;
  onEditFullSession: (session: AttendanceSession) => void;
  onDeleteSession: (id: string) => Promise<void>;
  onClearInitialSession: () => void;
}

function CategoryIcon({ category }: { category: ServiceCategory | string }) {
  if (category === 'morning_devotion') {
    return <Sunrise className="w-4 h-4 shrink-0" />;
  }
  if (category === 'chapel_service') {
    return <Landmark className="w-4 h-4 shrink-0" />;
  }
  return <CalendarRange className="w-4 h-4 shrink-0" />;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  activePanel,
  sessions,
  members,
  allMembers,
  settings,
  initialSessionId,
  busy,
  hasMoreSessions,
  loadingMoreSessions,
  onLoadMoreSessions,
  onSaveSessionCorrections,
  onRemoteAttendanceRecord,
  onEditFullSession,
  onDeleteSession,
  onClearInitialSession,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | ServiceCategory>(
    'all',
  );
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [memberFilter, setMemberFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState('all');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [activeSession, setActiveSession] = useState<AttendanceSession | null>(
    null,
  );
  const [draftRecords, setDraftRecords] = useState<
    Record<string, AttendanceStatus>
  >({});
  const activeSessionRef = useRef<AttendanceSession | null>(activeSession);
  const draftRecordsRef = useRef(draftRecords);
  useEffect(() => { activeSessionRef.current = activeSession; }, [activeSession]);
  useEffect(() => { draftRecordsRef.current = draftRecords; }, [draftRecords]);

  useEffect(() => {
    if (!activeSession) return;
    const sessionId = activeSession.id;
    const source = new EventSource(`/api/sessions/${encodeURIComponent(sessionId)}/events`);
    source.addEventListener('attendance', (message) => {
      try {
        const update = JSON.parse((message as MessageEvent<string>).data) as {
          memberId?: string;
          status?: AttendanceStatus | null;
          version?: number;
        };
        if (!update.memberId || !Number.isSafeInteger(update.version)) return;
        const current = activeSessionRef.current;
        if (!current || current.id !== sessionId) return;
        const previousStatus = current.records[update.memberId] ?? null;
        const remoteStatus = update.status ?? null;
        const records = { ...current.records };
        if (remoteStatus === null) delete records[update.memberId];
        else records[update.memberId] = remoteStatus;
        const nextSession = {
          ...current,
          records,
          recordVersions: { ...(current.recordVersions ?? {}), [update.memberId]: update.version as number },
        };
        activeSessionRef.current = nextSession;
        setActiveSession(nextSession);
        if ((draftRecordsRef.current[update.memberId] ?? null) === previousStatus) {
          const nextDraft = { ...draftRecordsRef.current };
          if (remoteStatus === null) delete nextDraft[update.memberId];
          else nextDraft[update.memberId] = remoteStatus;
          draftRecordsRef.current = nextDraft;
          setDraftRecords(nextDraft);
        }
        onRemoteAttendanceRecord(sessionId, update.memberId, remoteStatus, update.version as number);
      } catch {
        // Ignore an invalid event and keep listening for later updates.
      }
    });
    return () => source.close();
  }, [activeSession?.id, onRemoteAttendanceRecord]);
  const [modalSearch, setModalSearch] = useState('');
  const [modalError, setModalError] = useState('');
  const [modalSaved, setModalSaved] = useState('');
  const [recordConflicts, setRecordConflicts] = useState<Array<{ memberId: string; latestStatus: AttendanceStatus | null; latestVersion: number }>>([]);

  const [memberHistoryTarget, setMemberHistoryTarget] = useState<Member | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = useState<AttendanceSession | null>(
    null,
  );

  const memberMap = useMemo(
    () => new Map(allMembers.map((m) => [m.id, m])),
    [allMembers],
  );

  useEffect(() => {
    setMemberFilter('all');
  }, [activePanel]);

  useEffect(() => {
    if (!initialSessionId) return;
    const found = sessions.find((s) => s.id === initialSessionId);
    if (found) {
      setActiveSession(found);
      setDraftRecords({ ...found.records });
      setModalSearch('');
      setModalError('');
      setModalSaved('');
      setRecordConflicts([]);
    }
    onClearInitialSession();
  }, [initialSessionId, sessions, onClearInitialSession]);

  const filteredSessions = useMemo(() => {
    return [...sessions]
      .sort((a, b) => {
        const cmp = b.date.localeCompare(a.date);
        return cmp !== 0 ? cmp : (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
      })
      .filter((session) => {
        if (categoryFilter !== 'all' && session.category !== categoryFilter) {
          return false;
        }
        if (dateFrom && session.date < dateFrom) return false;
        if (dateTo && session.date > dateTo) return false;
        if (memberFilter !== 'all' && !session.records[memberFilter]) {
          return false;
        }
        if (levelFilter !== 'all') {
          const hasLevelMember = Object.keys(session.records).some((memberId) => {
            const member = memberMap.get(memberId);
            return (member?.academicLevel ?? '') === levelFilter;
          });
          if (!hasLevelMember) return false;
        }
        return true;
      });
  }, [
    sessions,
    categoryFilter,
    dateFrom,
    dateTo,
    memberFilter,
    levelFilter,
    memberMap,
  ]);

  const getFilteredSessionCounts = (session: AttendanceSession) => {
    const filteredRecords: Record<string, AttendanceStatus> = {};
    for (const [memberId, status] of Object.entries(session.records)) {
      if (memberFilter !== 'all' && memberId !== memberFilter) continue;
      if (levelFilter !== 'all') {
        const m = memberMap.get(memberId);
        if ((m?.academicLevel ?? '') !== levelFilter) continue;
      }
      filteredRecords[memberId] = status;
    }
    return getSessionCounts(filteredRecords);
  };

  const openSessionDetail = (session: AttendanceSession) => {
    activeSessionRef.current = session;
    draftRecordsRef.current = { ...session.records };
    setActiveSession(session);
    setDraftRecords({ ...session.records });
    setModalSearch('');
    setModalError('');
    setModalSaved('');
    setRecordConflicts([]);
  };

  const modalMembers = useMemo(() => {
    if (!activeSession) return [];
    const q = modalSearch.trim().toLowerCase();
    return allMembers
      .filter(
        (m) =>
          Boolean(draftRecords[m.id]) ||
          Boolean(activeSession.records[m.id]) ||
          (m.gender === activeSession.panel && m.isActive),
      )
      .filter((m) => {
        if (levelFilter !== 'all' && (m.academicLevel ?? '') !== levelFilter) {
          return false;
        }
        if (!q) return true;
        return (
          m.fullName.toLowerCase().includes(q) ||
          (m.academicLevel ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [activeSession, allMembers, draftRecords, levelFilter, modalSearch]);

  const handleSaveCorrections = async () => {
    if (!activeSession) return;
    if (recordConflicts.length > 0) {
      setModalError('Review each conflict below, then save again.');
      return;
    }
    setModalError('');
    setModalSaved('');
    try {
      await onSaveSessionCorrections(activeSession.id, {
        category: activeSession.category,
        panel: activeSession.panel,
        date: activeSession.date,
        description: activeSession.description ?? '',
        records: draftRecords,
        recordVersions: activeSession.recordVersions ?? {},
      });
      setActiveSession((prev) =>
        prev ? { ...prev, records: { ...draftRecords } } : null,
      );
      setModalSaved('Attendance corrections saved.');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ATTENDANCE_CONFLICT' && err.details) {
        const latestSession = err.details.session as Partial<AttendanceSession> | undefined;
        const conflicts = Array.isArray(err.details.conflicts)
          ? err.details.conflicts as Array<{ memberId: string; latestStatus: AttendanceStatus | null; latestVersion: number }>
          : [];
        if (latestSession?.records && latestSession.recordVersions) {
          const refreshed = { ...activeSession, ...latestSession } as AttendanceSession;
          activeSessionRef.current = refreshed;
          setActiveSession(refreshed);
          setRecordConflicts(conflicts);
          setModalError('Some marks changed while you were editing. Review the latest values below. Your edits are still in the form.');
          return;
        }
      }
      setModalError(
        err instanceof Error ? err.message : 'Failed to save corrections.',
      );
    }
  };

  const memberHistoryEntries = useMemo(() => {
    if (!memberHistoryTarget) return [];
    return [...sessions]
      .sort((a, b) => b.date.localeCompare(a.date))
      .filter((s) => Boolean(s.records[memberHistoryTarget.id]))
      .map((s) => ({
        session: s,
        status: s.records[memberHistoryTarget.id],
      }));
  }, [memberHistoryTarget, sessions]);

  const memberHistoryCounts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let excused = 0;
    for (const entry of memberHistoryEntries) {
      if (entry.status === 'present') present += 1;
      else if (entry.status === 'absent') absent += 1;
      else excused += 1;
    }
    return { present, absent, excused, total: memberHistoryEntries.length };
  }, [memberHistoryEntries]);

  const activeFilterCount =
    (categoryFilter !== 'all' ? 1 : 0) +
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0) +
    (memberFilter !== 'all' ? 1 : 0) +
    (levelFilter !== 'all' ? 1 : 0);

  const hasActiveFilters = activeFilterCount > 0;

  const panelLabel = getPanelLabel(activePanel);

  return (
    <div className="max-w-6xl mx-auto space-y-5 sm:space-y-6">
      {/* Header & Exports */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 no-print">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)] tracking-tight">
              Attendance Records · {panelLabel}
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--brand-soft)] text-[var(--brand-soft-text)] border border-[var(--brand-primary)]/20">
              {getSemesterLabel(settings.semesterNumber, settings.semesterName)}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
            Review saved {panelLabel.toLowerCase()} sessions for {getSemesterLabel(settings.semesterNumber, settings.semesterName)}, make corrections, inspect member history, and export reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            aria-expanded={mobileFiltersOpen}
            className={`sm:hidden tap-press min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
              mobileFiltersOpen || hasActiveFilters
                ? 'bg-[var(--brand-soft)] border-[var(--brand-primary)]/40 text-[var(--brand-soft-text)]'
                : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>
              Filters{activeFilterCount > 0 ? ` · ${activeFilterCount}` : ''}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${
                mobileFiltersOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {filteredSessions.length > 0 && (
            <div className="flex flex-1 sm:flex-initial items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportAttendanceCsv(
                    filteredSessions,
                    allMembers,
                    settings,
                    activePanel,
                  )
                }
                className="tap-press flex-1 sm:flex-initial min-h-[42px] px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-4 h-4 text-[var(--brand-soft-text)] shrink-0" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void exportAttendanceXlsx(
                    filteredSessions,
                    allMembers,
                    settings,
                    activePanel,
                  )
                }
                className="tap-press flex-1 sm:flex-initial min-h-[42px] px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4 text-[var(--brand-soft-text)] shrink-0" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="tap-press flex-1 sm:flex-initial min-h-[42px] px-3.5 py-2 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-deep)] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shadow-xs"
              >
                <Printer className="w-4 h-4 text-[var(--brand-accent)] shrink-0" />
                <span>Print</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Filters (Collapsible on Phone, Always Open on Tablet & Desktop) */}
      <section
        className={`no-print rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4 sm:p-5 shadow-[var(--card-shadow)] space-y-3 ${
          mobileFiltersOpen ? 'block' : 'hidden sm:block'
        }`}
      >
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <label className="col-span-2 sm:col-span-1 block space-y-1">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Gathering
            </span>
            <select
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as 'all' | ServiceCategory)
              }
              className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-xs sm:text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
            >
              <option value="all">All Gatherings</option>
              <option value="morning_devotion">Morning Devotion</option>
              <option value="chapel_service">Chapel Service</option>
              <option value="other">Other Programme</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              From Date
            </span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full min-h-[42px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-xs sm:text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              To Date
            </span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full min-h-[42px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-xs sm:text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Member
            </span>
            <select
              value={memberFilter}
              onChange={(e) => setMemberFilter(e.target.value)}
              className="w-full min-h-[42px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-xs sm:text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
            >
              <option value="all">All Members</option>
              {[...members]
                .sort((a, b) => a.fullName.localeCompare(b.fullName))
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                    {m.academicLevel ? ` (${m.academicLevel} Level)` : ''}
                  </option>
                ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Level
            </span>
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="w-full min-h-[42px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-xs sm:text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
            >
              <option value="all">All Levels</option>
              <option value="">No level assigned</option>
              {ACADEMIC_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl} Level
                </option>
              ))}
            </select>
          </label>
        </div>

        {(hasActiveFilters || memberFilter !== 'all') && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {memberFilter !== 'all' && memberMap.get(memberFilter) ? (
              <button
                type="button"
                onClick={() =>
                  setMemberHistoryTarget(memberMap.get(memberFilter) ?? null)
                }
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[var(--brand-soft)] text-xs font-semibold text-[var(--brand-soft-text)] inline-flex items-center gap-1.5"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>
                  View {memberMap.get(memberFilter)?.fullName}'s Full History
                </span>
              </button>
            ) : (
              <span />
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('all');
                  setDateFrom('');
                  setDateTo('');
                  setMemberFilter('all');
                  setLevelFilter('all');
                }}
                className="min-h-[36px] px-2 text-xs font-semibold text-[var(--text-secondary)] hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
        )}
        {hasMoreSessions && (
          <div className="border-t border-[var(--border-subtle)] p-3 flex justify-center">
            <button
              type="button"
              onClick={onLoadMoreSessions}
              disabled={loadingMoreSessions}
              className="tap-press min-h-[42px] rounded-xl border border-[var(--border-input)] px-4 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-60"
            >
              {loadingMoreSessions ? 'Loading older records…' : 'Load older attendance records'}
            </button>
          </div>
        )}
      </section>

      {/* Printable Header (visible during print) */}
      <div className="hidden print:block space-y-1 pb-2 border-b border-slate-300">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {settings.chapelName} ({panelLabel}) — Attendance Report
          </h2>
          <span className="text-xs font-semibold px-2.5 py-0.5 border border-slate-400 rounded">
            {getSemesterLabel(settings.semesterNumber, settings.semesterName)}
          </span>
        </div>
        <p className="text-xs text-slate-600">
          Generated from {settings.appName} · {getSemesterLabel(settings.semesterNumber, settings.semesterName)} · {filteredSessions.length} session
          {filteredSessions.length === 1 ? '' : 's'}
        </p>
      </div>

      {/* Sessions List */}
      <section className="printable-report rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] shadow-[var(--card-shadow)] overflow-hidden">
        {sessions.length === 0 ? (
          <div className="p-8 sm:p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)] flex items-center justify-center mx-auto">
              <History className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              No attendance records yet
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-md mx-auto">
              Completed sessions from Take Attendance will appear here for review, corrections, and export.
            </p>
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
            No attendance sessions match the selected filters.
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)]">
            {filteredSessions.map((session) => {
              const counts = getFilteredSessionCounts(session);
              return (
                <li
                  key={session.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5 hover:bg-[var(--surface-hover)]/50 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)] flex items-center justify-center shrink-0 mt-0.5">
                      <CategoryIcon category={session.category} />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                          {getCategoryLabel(session.category)}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-[var(--text-secondary)] inline-flex items-center gap-1">
                          <CalendarDays className="w-3.5 h-3.5" />
                          {formatDisplayDate(session.date, settings.dateFormat)}
                        </span>
                      </div>

                      {session.description && (
                        <p className="text-xs text-[var(--text-secondary)] break-words">
                          {session.description}
                        </p>
                      )}

                      {counts.total > 0 && (
                        <div className="max-w-xs h-1.5 rounded-full bg-[var(--surface-hover)] overflow-hidden flex">
                          <div
                            className="bg-emerald-600 dark:bg-emerald-500 h-full"
                            style={{
                              width: `${(counts.present / counts.total) * 100}%`,
                            }}
                          />
                          <div
                            className="bg-amber-500 h-full"
                            style={{
                              width: `${(counts.excused / counts.total) * 100}%`,
                            }}
                          />
                          <div
                            className="bg-rose-500 h-full"
                            style={{
                              width: `${(counts.absent / counts.total) * 100}%`,
                            }}
                          />
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono font-semibold tabular-nums">
                        <span className="text-emerald-700 dark:text-emerald-300">
                          Present {counts.present}
                        </span>
                        <span aria-hidden="true" className="text-[var(--border-input)]">
                          ·
                        </span>
                        <span className="text-rose-700 dark:text-rose-300">
                          Absent {counts.absent}
                        </span>
                        <span aria-hidden="true" className="text-[var(--border-input)]">
                          ·
                        </span>
                        <span className="text-amber-700 dark:text-amber-300">
                          Excused {counts.excused}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openSessionDetail(session)}
                      className="tap-press flex-1 sm:flex-initial min-h-[42px] sm:min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[var(--brand-soft)] hover:opacity-90 text-[var(--brand-soft-text)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Open / Correct</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        exportAttendanceCsv(
                          [session],
                          allMembers,
                          settings,
                          activePanel,
                        )
                      }
                      aria-label={`Download ${getCategoryLabel(session.category)} on ${formatDisplayDate(session.date, settings.dateFormat)} as CSV`}
                      className="tap-press min-h-[42px] sm:min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--border-input)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>CSV</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void exportAttendanceXlsx(
                          [session],
                          allMembers,
                          settings,
                          activePanel,
                        )
                      }
                      aria-label={`Download ${getCategoryLabel(session.category)} on ${formatDisplayDate(session.date, settings.dateFormat)} as Excel`}
                      className="tap-press min-h-[42px] sm:min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--border-input)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Excel</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onEditFullSession(session)}
                      className="tap-press min-h-[42px] sm:min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--border-input)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(session)}
                      aria-label={`Delete ${getCategoryLabel(session.category)} session`}
                      className="tap-press min-w-[42px] min-h-[42px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-xl border border-rose-200 dark:border-rose-900/70 text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Session Detail & Correction Modal (Bottom Sheet on Phone) */}
      {activeSession && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="session-detail-title"
          onClick={() => setActiveSession(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--surface)] rounded-t-3xl sm:rounded-2xl max-w-2xl w-full max-h-[92vh] sm:max-h-[88vh] flex flex-col border border-[var(--border-subtle)] shadow-2xl overflow-hidden"
          >
            <div className="pt-2.5 sm:pt-0">
              <div
                className="w-10 h-1 rounded-full bg-[var(--border-input)] mx-auto sm:hidden"
                aria-hidden="true"
              />
            </div>
            <div className="px-4 py-3.5 sm:p-5 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="session-detail-title"
                  className="font-display text-lg font-bold text-[var(--text-primary)]"
                >
                  {getCategoryLabel(activeSession.category)}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5 font-mono tabular-nums">
                  {formatDisplayDate(activeSession.date, settings.dateFormat)}
                  {activeSession.description
                    ? ` · ${activeSession.description}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSession(null)}
                aria-label="Close session detail"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-[var(--surface-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-[var(--border-subtle)] space-y-3 bg-[var(--surface-muted)]">
              {(() => {
                const counts = getSessionCounts(draftRecords);
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono font-semibold tabular-nums">
                    <div className="flex items-center gap-2.5">
                      <span className="text-emerald-700 dark:text-emerald-300">
                        Present {counts.present}
                      </span>
                      <span aria-hidden="true" className="text-[var(--border-input)]">
                        ·
                      </span>
                      <span className="text-rose-700 dark:text-rose-300">
                        Absent {counts.absent}
                      </span>
                      <span aria-hidden="true" className="text-[var(--border-input)]">
                        ·
                      </span>
                      <span className="text-amber-700 dark:text-amber-300">
                        Excused {counts.excused}
                      </span>
                    </div>
                    <span className="text-[var(--text-secondary)] font-sans">
                      Tap a member name to view history
                    </span>
                  </div>
                );
              })()}

              <div className="relative">
                <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={modalSearch}
                  onChange={(e) => setModalSearch(e.target.value)}
                  placeholder="Search member in this session..."
                  className="w-full min-h-[42px] pl-9 pr-3 py-1.5 rounded-xl border border-[var(--border-input)] bg-[var(--surface)] text-xs sm:text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
                />
              </div>

              {modalError && (
                <p className="text-xs text-rose-600 dark:text-rose-300 font-semibold">
                  {modalError}
                </p>
              )}
              {recordConflicts.map((conflict) => {
                const member = memberMap.get(conflict.memberId);
                const draftStatus = draftRecords[conflict.memberId] ?? null;
                const describe = (status: AttendanceStatus | null) => status ? getStatusLabel(status) : 'Unmarked';
                return (
                  <div key={conflict.memberId} className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">
                    <p className="text-xs font-bold">{member?.fullName ?? 'Member'} changed in another session</p>
                    <p className="mt-1 text-xs">Your edit: <strong>{describe(draftStatus)}</strong> · Latest saved: <strong>{describe(conflict.latestStatus)}</strong></p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setRecordConflicts((current) => current.filter((item) => item.memberId !== conflict.memberId))}
                        className="min-h-[36px] rounded-lg bg-[var(--brand-primary)] px-3 text-xs font-semibold text-white"
                      >Keep my edit</button>
                      <button
                        type="button"
                        onClick={() => {
                          setDraftRecords((current) => {
                            const next = { ...current };
                            if (conflict.latestStatus === null) delete next[conflict.memberId];
                            else next[conflict.memberId] = conflict.latestStatus;
                            draftRecordsRef.current = next;
                            return next;
                          });
                          setRecordConflicts((current) => current.filter((item) => item.memberId !== conflict.memberId));
                        }}
                        className="min-h-[36px] rounded-lg border border-amber-400 px-3 text-xs font-semibold"
                      >Use latest saved</button>
                    </div>
                  </div>
                );
              })}
              {modalSaved && (
                <p className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                  {modalSaved}
                </p>
              )}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
              {modalMembers.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--text-secondary)]">
                  No members match "{modalSearch}".
                </div>
              ) : (
                modalMembers.map((member) => {
                  const status = draftRecords[member.id];
                  return (
                    <div
                      key={member.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => setMemberHistoryTarget(member)}
                        className="text-left min-w-0 group flex items-center gap-3"
                      >
                        <div className="w-8 h-8 rounded-full bg-[var(--brand-soft)] text-[var(--brand-soft-text)] text-xs font-bold flex items-center justify-center shrink-0">
                          {getInitials(member.fullName)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--text-primary)] group-hover:underline truncate">
                            {member.fullName}
                          </p>
                          {member.academicLevel ? (
                            <p className="text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                              {member.academicLevel} Level
                            </p>
                          ) : null}
                        </div>
                      </button>

                      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--surface-muted)] shrink-0">
                        {(['present', 'absent', 'excused'] as AttendanceStatus[]).map(
                          (option) => {
                            const selected = status === option;
                            const activeStyle =
                              option === 'present'
                                ? 'bg-emerald-700 dark:bg-emerald-600 text-white'
                                : option === 'absent'
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-amber-600 text-white';
                            return (
                              <button
                                key={option}
                                type="button"
                                onClick={() => {
                                  setModalSaved('');
                                  setDraftRecords((prev) => {
                                    if (prev[member.id] === option) {
                                      const next = { ...prev };
                                      delete next[member.id];
                                      return next;
                                    }
                                    return { ...prev, [member.id]: option };
                                  });
                                }}
                                className={`tap-press min-h-[42px] sm:min-h-[38px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                                  selected
                                    ? activeStyle
                                    : 'text-[var(--text-primary)] hover:bg-[var(--surface)]'
                                }`}
                              >
                                {getStatusLabel(option)}
                              </button>
                            );
                          },
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-[var(--surface-muted)]">
              <button
                type="button"
                onClick={() => {
                  const target = activeSession;
                  setActiveSession(null);
                  onEditFullSession(target);
                }}
                className="tap-press min-h-[44px] sm:min-h-[42px] px-3.5 py-2 rounded-xl border border-[var(--border-input)] text-xs font-semibold text-[var(--brand-soft-text)]"
              >
                Open Full Editor
              </button>

              <div className="grid grid-cols-2 sm:flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveSession(null)}
                  className="tap-press min-h-[44px] sm:min-h-[42px] px-4 py-2 rounded-xl border border-[var(--border-input)] text-xs font-semibold text-[var(--text-primary)]"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveCorrections()}
                  className="tap-press min-h-[44px] sm:min-h-[42px] px-4 py-2 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-deep)] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Check className="w-4 h-4 text-[var(--brand-accent)]" />
                  <span>{busy ? 'Saving...' : 'Save Corrections'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Individual Member Attendance History Modal (Bottom Sheet on Phone) */}
      {memberHistoryTarget && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-history-title"
          onClick={() => setMemberHistoryTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--surface)] rounded-t-3xl sm:rounded-2xl max-w-lg w-full max-h-[88vh] flex flex-col border border-[var(--border-subtle)] shadow-2xl overflow-hidden"
          >
            <div className="pt-2.5 sm:pt-0">
              <div
                className="w-10 h-1 rounded-full bg-[var(--border-input)] mx-auto sm:hidden"
                aria-hidden="true"
              />
            </div>
            <div className="px-4 py-3.5 sm:p-5 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-[var(--brand-soft)] text-[var(--brand-soft-text)] text-xs font-bold flex items-center justify-center shrink-0">
                  {getInitials(memberHistoryTarget.fullName)}
                </div>
                <div className="min-w-0">
                  <h2
                    id="member-history-title"
                    className="font-display text-base font-bold text-[var(--text-primary)] truncate"
                  >
                    {memberHistoryTarget.fullName}
                  </h2>
                  {memberHistoryTarget.academicLevel ? (
                    <p className="text-xs font-mono tabular-nums text-[var(--text-secondary)] mt-0.5">
                      {memberHistoryTarget.academicLevel} Level
                    </p>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMemberHistoryTarget(null)}
                aria-label="Close member history"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-[var(--surface-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 p-4 bg-[var(--surface-muted)] border-b border-[var(--border-subtle)] text-center text-xs font-mono font-semibold tabular-nums">
              <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 py-2 text-emerald-700 dark:text-emerald-300">
                Present {memberHistoryCounts.present}
              </div>
              <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 py-2 text-rose-700 dark:text-rose-300">
                Absent {memberHistoryCounts.absent}
              </div>
              <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 py-2 text-amber-700 dark:text-amber-300">
                Excused {memberHistoryCounts.excused}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
              {memberHistoryEntries.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--text-secondary)]">
                  No attendance entries recorded for this member yet.
                </div>
              ) : (
                memberHistoryEntries.map(({ session, status }) => (
                  <div
                    key={session.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
                        {getCategoryLabel(session.category)}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                        {formatDisplayDate(session.date, settings.dateFormat)}
                        {session.description ? ` · ${session.description}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        status === 'present'
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : status === 'absent'
                            ? 'text-rose-700 dark:text-rose-300'
                            : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {getStatusLabel(status)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Attendance Session"
        message={
          deleteTarget
            ? `Delete the ${getCategoryLabel(deleteTarget.category)} session from ${formatDisplayDate(deleteTarget.date, settings.dateFormat)}? This removes all attendance marks saved in this session.`
            : ''
        }
        confirmLabel="Delete Session"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (target) {
            void onDeleteSession(target.id);
          }
        }}
      />
    </div>
  );
};
