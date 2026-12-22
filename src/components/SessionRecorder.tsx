import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CalendarRange,
  Check,
  CheckCheck,
  ClipboardCheck,
  Landmark,
  Search,
  Sunrise,
  Users,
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
  formatDisplayDate,
  getCategoryLabel,
  getGenderLabel,
  getInitials,
  getPanelLabel,
  getSemesterLabel,
  getSessionCounts,
} from '../utils/formatters';

interface SessionRecorderProps {
  activePanel: MemberGender;
  members: Member[];
  settings: ChapelSettings;
  editingSession: AttendanceSession | null;
  saving: boolean;
  online: boolean;
  onSaveSession: (
    input: AttendanceSessionInput,
    editingId?: string,
  ) => Promise<void>;
  onAutoSaveSession: (
    input: AttendanceSessionInput,
    editingId?: string,
  ) => Promise<AttendanceSession>;
  onCancelEdit: () => void;
  onGoToMembers: () => void;
}

const GATHERING_OPTIONS: Array<{
  id: ServiceCategory;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'morning_devotion',
    label: 'Morning Devotion',
    hint: 'Daily morning gathering',
    icon: Sunrise,
  },
  {
    id: 'chapel_service',
    label: 'Chapel Service',
    hint: 'Main chapel worship service',
    icon: Landmark,
  },
  {
    id: 'other',
    label: 'Other Programme',
    hint: 'Special fellowship or meeting',
    icon: CalendarRange,
  },
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const SessionRecorder: React.FC<SessionRecorderProps> = ({
  activePanel,
  members,
  settings,
  editingSession,
  saving,
  online,
  onSaveSession,
  onAutoSaveSession,
  onCancelEdit,
  onGoToMembers,
}) => {
  const [category, setCategory] = useState<ServiceCategory>('morning_devotion');
  const [date, setDate] = useState<string>(getTodayIso);
  const [description, setDescription] = useState<string>('');
  const [records, setRecords] = useState<Record<string, AttendanceStatus>>({});
  const recordsRef = useRef<Record<string, AttendanceStatus>>({});
  const autoSessionRef = useRef<AttendanceSession | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [savingMembers, setSavingMembers] = useState<Set<string>>(() => new Set());
  const [failedMembers, setFailedMembers] = useState<Set<string>>(() => new Set());

  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('all');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (editingSession) {
      setCategory(editingSession.category);
      setDate(editingSession.date);
      setDescription(editingSession.description ?? '');
      setRecords({ ...editingSession.records });
      recordsRef.current = { ...editingSession.records };
      autoSessionRef.current = editingSession;
    } else {
      setCategory('morning_devotion');
      setDate(getTodayIso());
      setDescription('');
      setRecords({});
      recordsRef.current = {};
      autoSessionRef.current = null;
    }
    setReviewOpen(false);
    setFailedMembers(new Set());
    setError('');
  }, [editingSession?.id, activePanel]);

  const rollMembers = useMemo(() => {
    const recordedIds = new Set(Object.keys(records));
    return members
      .filter((m) => m.isActive || recordedIds.has(m.id))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [members, records]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rollMembers.filter((m) => {
      if (levelFilter !== 'all' && (m.academicLevel ?? '') !== levelFilter) {
        return false;
      }
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        (m.academicLevel ?? '').toLowerCase().includes(q)
      );
    });
  }, [rollMembers, search, levelFilter]);

  const counts = useMemo(() => getSessionCounts(records), [records]);
  const unmarkedCount = Math.max(0, rollMembers.length - counts.total);
  const progressPct =
    rollMembers.length > 0
      ? Math.min(100, Math.round((counts.total / rollMembers.length) * 100))
      : 0;

  const handleSetStatus = (memberId: string, status: AttendanceStatus) => {
    if (!online) {
      setError('Connect to the internet before marking attendance. No mark was saved.');
      return;
    }
    const next = { ...recordsRef.current };
    if (next[memberId] === status) delete next[memberId];
    else next[memberId] = status;
    recordsRef.current = next;
    setRecords(next);
    setError('');
    setSavingMembers((prev) => new Set(prev).add(memberId));
    setFailedMembers((prev) => {
      const updated = new Set(prev);
      updated.delete(memberId);
      return updated;
    });

    const input: AttendanceSessionInput = {
      category,
      panel: editingSession?.panel ?? activePanel,
      date,
      description: description.trim(),
      records: next,
    };
    saveQueueRef.current = saveQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        try {
          autoSessionRef.current = await onAutoSaveSession(
            input,
            autoSessionRef.current?.id ?? editingSession?.id,
          );
          setFailedMembers((prev) => {
            const updated = new Set(prev);
            updated.delete(memberId);
            return updated;
          });
        } catch (err) {
          setFailedMembers((prev) => new Set(prev).add(memberId));
          setError(
            err instanceof Error ? err.message : 'Failed to save attendance mark.',
          );
        } finally {
          setSavingMembers((prev) => {
            const nextPending = new Set(prev);
            nextPending.delete(memberId);
            return nextPending;
          });
        }
      });
  };

  const handleMarkAllPresent = () => {
    if (!online) {
      setError('Connect to the internet before marking attendance. No marks were saved.');
      return;
    }
    const target = filteredMembers.length > 0 ? filteredMembers : rollMembers;
    const next = { ...recordsRef.current };
    for (const member of target) next[member.id] = 'present';
    recordsRef.current = next;
    setRecords(next);
  };

  const handleMarkRemainingAbsent = () => {
    if (!online) {
      setError('Connect to the internet before marking attendance. No marks were saved.');
      return;
    }
    const next = { ...recordsRef.current };
    for (const member of rollMembers) if (!next[member.id]) next[member.id] = 'absent';
    recordsRef.current = next;
    setRecords(next);
  };

  const handleOpenReview = () => {
    setError('');
    if (!online) {
      setError('Connect to the internet before saving attendance.');
      return;
    }
    if (savingMembers.size > 0) {
      setError('Please wait for the current attendance marks to finish saving.');
      return;
    }
    if (!date) {
      setError('Please select an attendance date.');
      return;
    }
    if (rollMembers.length === 0) {
      setError('Add registered members before saving an attendance session.');
      return;
    }
    if (counts.total === 0) {
      setError('Mark at least one member Present, Absent, or Excused.');
      return;
    }
    setReviewOpen(true);
  };

  const handleConfirmSave = async () => {
    setError('');
    if (!online) {
      setError('Connect to the internet before saving attendance.');
      return;
    }
    try {
      await onSaveSession(
        {
          category,
          panel: editingSession?.panel ?? activePanel,
          date,
          description: description.trim(),
          records,
        },
        editingSession?.id ?? autoSessionRef.current?.id,
      );
      setReviewOpen(false);
      if (!editingSession) {
        setDescription('');
        setRecords({});
        recordsRef.current = {};
        autoSessionRef.current = null;
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save attendance session.',
      );
    }
  };

  const panelLabel = getPanelLabel(editingSession?.panel ?? activePanel);
  const genderLower = getGenderLabel(editingSession?.panel ?? activePanel).toLowerCase();

  return (
    <div className="max-w-6xl mx-auto space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)] tracking-tight">
              {editingSession ? `Edit Session · ${panelLabel}` : `Take Attendance · ${panelLabel}`}
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--brand-soft)] text-[var(--brand-soft-text)] border border-[var(--brand-primary)]/20">
              {getSemesterLabel(settings.semesterNumber, settings.semesterName)}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
            Marking {genderLower} members for {getSemesterLabel(settings.semesterNumber, settings.semesterName)} — search for each member and tap a status to save it immediately.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {editingSession && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="tap-press min-h-[44px] px-4 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] whitespace-nowrap"
            >
              Cancel Editing
            </button>
          )}
          {rollMembers.length > 0 && counts.total > 0 && (
            <button
              type="button"
              onClick={handleOpenReview}
              disabled={!online || saving || savingMembers.size > 0}
              className="tap-press min-h-[44px] px-4 py-2 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-deep)] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shadow-xs"
            >
              <ClipboardCheck className="w-4 h-4 text-[var(--brand-accent)]" />
              <span>
                {editingSession ? 'Review & Update' : `Review Attendance (${counts.total})`}
              </span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-3 text-xs sm:text-sm text-rose-700 dark:text-rose-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Steps 1 - 3: Session Setup */}
      <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4 sm:p-6 shadow-[var(--card-shadow)] space-y-5">
        <div className="space-y-3">
          <p className="text-xs font-bold text-[var(--text-secondary)]">
            01. Select Gathering
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
            {GATHERING_OPTIONS.map((opt) => {
              const selected = category === opt.id;
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCategory(opt.id)}
                  aria-pressed={selected}
                  className={`tap-press min-h-[56px] sm:min-h-[68px] px-3.5 py-3 sm:p-3.5 rounded-xl border text-left transition-all flex items-center sm:items-start gap-3 ${
                    selected
                      ? 'bg-[var(--brand-primary)] border-[var(--brand-primary)] text-white shadow-sm'
                      : 'bg-[var(--surface-muted)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--brand-primary)]/50 hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      selected
                        ? 'bg-white/14 text-[var(--brand-accent)]'
                        : 'bg-[var(--brand-soft)] text-[var(--brand-soft-text)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold leading-snug">{opt.label}</p>
                    <p
                      className={`text-xs mt-0.5 leading-snug ${
                        selected
                          ? 'text-[var(--nav-text)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {opt.hint}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--text-secondary)] block">
                02. Attendance Date
              </span>
              <span className="text-[11px] font-semibold text-[var(--brand-soft-text)] font-mono">
                {formatDisplayDate(date, settings.dateFormat)}
              </span>
            </div>
            <div className="relative">
              <CalendarDays className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
              />
            </div>
            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => setDate(getTodayIso())}
                className={`tap-press px-2 py-0.5 rounded text-[11px] font-medium border transition-colors ${
                  date === getTodayIso()
                    ? 'bg-[var(--brand-soft)] border-[var(--brand-primary)]/40 text-[var(--brand-soft-text)] font-semibold'
                    : 'bg-[var(--surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => {
                  const d = new Date();
                  d.setDate(d.getDate() - 1);
                  const y = d.getFullYear();
                  const m = String(d.getMonth() + 1).padStart(2, '0');
                  const day = String(d.getDate()).padStart(2, '0');
                  setDate(`${y}-${m}-${day}`);
                }}
                className="tap-press px-2 py-0.5 rounded text-[11px] font-medium border bg-[var(--surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
              >
                Yesterday
              </button>
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-[var(--text-secondary)] block">
              03. Session Description (Optional)
            </span>
            <input
              type="text"
              maxLength={240}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Tuesday Prayer or Midweek Service"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
            />
          </label>
        </div>
      </section>

      {/* Steps 4 - 5: Member Roll Call */}
      <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] shadow-[var(--card-shadow)] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5">
                <p className="text-xs font-bold text-[var(--text-secondary)]">
                  04. Mark Members ({rollMembers.length})
                </p>
                {rollMembers.length > 0 && (
                  <span className="text-xs font-mono font-semibold tabular-nums text-[var(--brand-soft-text)]">
                    {progressPct}% marked
                  </span>
                )}
              </div>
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
                <span aria-hidden="true" className="text-[var(--border-input)]">
                  ·
                </span>
                <span className="text-[var(--text-secondary)]">
                  Unmarked {unmarkedCount}
                </span>
              </div>
            </div>

            {rollMembers.length > 0 && (
              <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleMarkAllPresent}
                  disabled={!online}
                  className="tap-press min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl bg-[var(--brand-soft)] hover:opacity-90 text-[var(--brand-soft-text)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-opacity whitespace-nowrap"
                >
                  <CheckCheck className="w-4 h-4 shrink-0" />
                  <span>Mark All Present</span>
                </button>
                {unmarkedCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkRemainingAbsent}
                    disabled={!online}
                    className="tap-press min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl border border-[var(--border-input)] hover:bg-[var(--surface-hover)] text-[var(--text-primary)] text-xs font-semibold inline-flex items-center justify-center transition-colors whitespace-nowrap"
                  >
                    Mark Unmarked Absent
                  </button>
                )}
              </div>
            )}
          </div>

          {rollMembers.length > 0 && (
            <>
              <div className="h-1.5 rounded-full bg-[var(--surface-hover)] overflow-hidden">
                <div
                  className="h-full transition-all duration-200"
                  style={{
                    width: `${progressPct}%`,
                    background: 'var(--brand-primary)',
                  }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8 relative">
                  <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by full name or level..."
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
                  />
                </div>

                <select
                  aria-label="Filter by level"
                  value={levelFilter}
                  onChange={(e) => setLevelFilter(e.target.value)}
                  className="sm:col-span-4 min-h-[44px] px-3 py-2 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
                >
                  <option value="all">All Levels</option>
                  <option value="">No level assigned</option>
                  {ACADEMIC_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl} Level
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>

        {rollMembers.length === 0 ? (
          <div className="p-8 sm:p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)] flex items-center justify-center mx-auto">
              <Users className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              No {genderLower} members available
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-md mx-auto">
              Add {genderLower} members individually, paste names, or import an Excel, CSV, or PDF list before taking attendance for the {panelLabel}.
            </p>
            <button
              type="button"
              onClick={onGoToMembers}
              className="tap-press min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-deep)] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <span>Go to {getGenderLabel(activePanel)} Members</span>
            </button>
          </div>
        ) : filteredMembers.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
            No registered members match your search or level filter.
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)]">
            {filteredMembers.map((member) => {
              const current = records[member.id];
              return (
                <li
                  key={member.id}
                  className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-[var(--surface-hover)]/60 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-[var(--brand-soft)] text-[var(--brand-soft-text)] text-xs font-bold flex items-center justify-center shrink-0">
                      {getInitials(member.fullName)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {member.fullName}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-[var(--text-secondary)] mt-0.5">
                        {member.academicLevel
                          ? `${member.academicLevel} Level`
                          : 'Level not set'}
                      </p>
                      {current && (
                        <p className="text-[11px] font-medium text-[var(--brand-soft-text)] mt-0.5">
                          {savingMembers.has(member.id) ? 'Saving…' : failedMembers.has(member.id) ? 'Not saved' : 'Saved'}
                        </p>
                      )}
                    </div>
                  </div>

                  <div
                    className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--surface-muted)] shrink-0 sm:w-auto"
                    role="group"
                    aria-label={`Attendance status for ${member.fullName}`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSetStatus(member.id, 'present')}
                      disabled={!online || savingMembers.has(member.id)}
                      aria-pressed={current === 'present'}
                      className={`tap-press min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        current === 'present'
                          ? 'bg-emerald-700 dark:bg-emerald-600 text-white shadow-xs'
                          : 'text-[var(--text-primary)] hover:bg-[var(--surface)]'
                      }`}
                    >
                      Present
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetStatus(member.id, 'absent')}
                      disabled={!online || savingMembers.has(member.id)}
                      aria-pressed={current === 'absent'}
                      className={`tap-press min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        current === 'absent'
                          ? 'bg-rose-600 text-white shadow-xs'
                          : 'text-[var(--text-primary)] hover:bg-[var(--surface)]'
                      }`}
                    >
                      Absent
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetStatus(member.id, 'excused')}
                      disabled={!online || savingMembers.has(member.id)}
                      aria-pressed={current === 'excused'}
                      className={`tap-press min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        current === 'excused'
                          ? 'bg-amber-600 text-white shadow-xs'
                          : 'text-[var(--text-primary)] hover:bg-[var(--surface)]'
                      }`}
                    >
                      Excused
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Footer Save Trigger */}
        {rollMembers.length > 0 && (
          <div className="px-4 sm:px-5 py-4 bg-[var(--surface-muted)] border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-xs font-mono tabular-nums text-[var(--text-secondary)]">
              {counts.total} of {rollMembers.length} members marked
            </p>
            <button
              type="button"
              onClick={handleOpenReview}
              disabled={!online || saving || savingMembers.size > 0}
              className="tap-press w-full sm:w-auto min-h-[48px] px-6 py-2.5 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-deep)] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shadow-xs"
            >
              <ClipboardCheck className="w-4 h-4 text-[var(--brand-accent)]" />
              <span>
                {editingSession
                  ? 'Review & Update Session'
                  : 'Review Attendance'}
              </span>
            </button>
          </div>
        )}
      </section>

      {/* Step 6: Review Summary Modal (Bottom Sheet on Phone) */}
      {reviewOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-session-title"
          onClick={() => setReviewOpen(false)}
        >
          <div
            className="bg-[var(--surface)] rounded-t-3xl sm:rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto px-5 pt-3 pb-6 sm:p-6 border border-[var(--border-subtle)] shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="w-10 h-1 rounded-full bg-[var(--border-input)] mx-auto sm:hidden"
              aria-hidden="true"
            />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="review-session-title"
                  className="font-display text-lg font-bold text-[var(--text-primary)]"
                >
                  Review Attendance Summary
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Confirm details before saving this session.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewOpen(false)}
                aria-label="Close review modal"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-[var(--surface-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[var(--surface-muted)] p-4 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-[var(--text-secondary)]">Gathering</span>
                <span className="font-semibold text-[var(--text-primary)]">
                  {getCategoryLabel(category)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[var(--text-secondary)]">Date</span>
                <span className="font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                  {formatDisplayDate(date, settings.dateFormat)}
                </span>
              </div>
              {description.trim() && (
                <div className="flex justify-between gap-3">
                  <span className="text-[var(--text-secondary)]">
                    Description
                  </span>
                  <span className="font-medium text-[var(--text-primary)] text-right">
                    {description.trim()}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-3">
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  Present
                </p>
                <p className="text-xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-200 mt-0.5">
                  {counts.present}
                </p>
              </div>
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 p-3">
                <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                  Absent
                </p>
                <p className="text-xl font-extrabold font-mono tabular-nums text-rose-700 dark:text-rose-200 mt-0.5">
                  {counts.absent}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 p-3">
                <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                  Excused
                </p>
                <p className="text-xl font-extrabold font-mono tabular-nums text-amber-700 dark:text-amber-200 mt-0.5">
                  {counts.excused}
                </p>
              </div>
            </div>

            {unmarkedCount > 0 && (
              <p className="text-xs text-[var(--text-secondary)]">
                {unmarkedCount} active member{unmarkedCount === 1 ? '' : 's'} remain unmarked and will not be included in this session unless marked above.
              </p>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setReviewOpen(false)}
                className="tap-press w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl border border-[var(--border-input)] text-xs sm:text-sm font-semibold text-[var(--text-primary)]"
              >
                Back to Edit
              </button>
              <button
                type="button"
                disabled={!online || saving}
                onClick={handleConfirmSave}
                className="tap-press w-full sm:w-auto min-h-[44px] px-5 py-2 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-deep)] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4 text-[var(--brand-accent)]" />
                <span>{saving ? 'Saving...' : 'Confirm & Save'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
