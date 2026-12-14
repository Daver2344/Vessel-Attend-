import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  History,
  Users,
} from 'lucide-react';
import { AttendanceSession, ChapelSettings, Member, MemberGender } from '../types';
import {
  formatDisplayDate,
  getCategoryLabel,
  getGenderLabel,
  getPanelLabel,
  getSemesterLabel,
  getSessionCounts,
  formatToday,
} from '../utils/formatters';
import { ChapelLogo } from './ChapelLogo';

interface DashboardProps {
  settings: ChapelSettings;
  activePanel: MemberGender;
  maleCount: number;
  femaleCount: number;
  members: Member[];
  sessions: AttendanceSession[];
  supabaseConfigured: boolean;
  schemaReady: boolean;
  setupError?: string;
  onSwitchPanel: (panel: MemberGender) => void;
  onTakeAttendance: () => void;
  onOpenRecords: (sessionId?: string) => void;
  onOpenMembers: () => void;
  onRetryConnection?: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  settings,
  activePanel,
  maleCount,
  femaleCount,
  members,
  sessions,
  supabaseConfigured,
  schemaReady,
  setupError,
  onSwitchPanel,
  onTakeAttendance,
  onOpenRecords,
  onOpenMembers,
  onRetryConnection,
}) => {
  const activeMembersCount = members.filter((m) => m.isActive).length;
  const panelLabel = getPanelLabel(activePanel);
  const otherPanel: MemberGender = activePanel === 'female' ? 'male' : 'female';
  const otherPanelCount = otherPanel === 'female' ? femaleCount : maleCount;
  const sortedSessions = [...sessions].sort((a, b) => {
    const dateCompare = b.date.localeCompare(a.date);
    if (dateCompare !== 0) return dateCompare;
    return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
  });

  const latestSession = sortedSessions[0] ?? null;
  const recentSessions = sortedSessions.slice(0, 6);
  const latestCounts = latestSession
    ? getSessionCounts(latestSession.records)
    : null;
  const latestRate =
    latestCounts && latestCounts.total > 0
      ? Math.round((latestCounts.present / latestCounts.total) * 100)
      : null;

  return (
    <div className="space-y-5 sm:space-y-6 max-w-6xl mx-auto">
      {(!supabaseConfigured || !schemaReady) && (
        <div className="rounded-2xl border border-[var(--brand-accent)] bg-[#FBF6EA] dark:bg-[#292313] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#8A671F] dark:text-[var(--brand-accent)] shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-[#4F3B12] dark:text-[#EFE0BD] space-y-1">
              <p className="font-bold">
                {!supabaseConfigured
                  ? 'Supabase connection required to save records'
                  : 'Supabase schema setup required'}
              </p>
              <p className="leading-relaxed">
                {setupError ||
                  'Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your environment Secrets, then run supabase/schema.sql in the Supabase SQL Editor.'}
              </p>
            </div>
          </div>
          {onRetryConnection && (
            <button
              type="button"
              onClick={onRetryConnection}
              className="tap-press min-h-[40px] px-4 py-2 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-deep)] text-white text-xs font-semibold shrink-0 self-start sm:self-center"
            >
              Retry Connection
            </button>
          )}
        </div>
      )}

      {/* Sanctuary Welcome Hero */}
      <section
        className="relative overflow-hidden rounded-2xl p-4 sm:p-8 text-white shadow-[var(--hero-shadow)] flex flex-col md:flex-row md:items-center md:justify-between gap-3.5 sm:gap-6 border border-white/10"
        style={{
          background:
            'linear-gradient(135deg, var(--brand-primary-deep) 0%, var(--brand-primary) 54%, var(--brand-primary-mid) 100%)',
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-20 w-72 h-72 rounded-full opacity-25 blur-3xl"
          style={{ background: 'var(--brand-accent)' }}
        />

        <div className="relative flex items-start sm:items-center gap-3.5 sm:gap-5 min-w-0">
          <ChapelLogo
            logoUrl={settings.logoUrl}
            alt={settings.chapelName}
            size="md"
            className="hidden ring-2 ring-[var(--brand-accent)]/45 shrink-0"
          />
          <ChapelLogo
            logoUrl={settings.logoUrl}
            alt={settings.chapelName}
            size="lg"
            className="hidden sm:flex ring-2 ring-[var(--brand-accent)]/45 shrink-0"
          />
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <p className="text-[11px] sm:text-xs font-semibold tracking-wide text-[var(--brand-accent)]">
                <span className="sm:hidden">{panelLabel} overview</span>
                <span className="hidden sm:inline">{settings.chapelName} · {panelLabel}</span>
              </p>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/15 text-[var(--brand-accent)] border border-white/20">
                {getSemesterLabel(settings.semesterNumber, settings.semesterName)}
              </span>
              {settings.academicSession && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/10 text-white/90 border border-white/15 font-mono">
                  {settings.academicSession}
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/10 text-white/90 border border-white/15 font-mono">
                <span className="hidden sm:inline">Today: </span>{formatToday(settings.dateFormat)}
              </span>
            </div>
            <h1 className="font-display text-[1.35rem] sm:text-3xl font-bold text-white tracking-tight text-balance">
              Welcome to {settings.appName}
            </h1>
            <p className="text-xs sm:text-sm text-[var(--nav-text)]/90 max-w-xl leading-relaxed">
              Mark Morning Devotion, Chapel Service, and programme attendance for the {panelLabel}, manage members, and export clean records.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onTakeAttendance}
          className="tap-press relative w-full md:w-auto min-h-[48px] px-6 py-3 rounded-xl bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-[var(--brand-accent-ink)] font-bold text-sm inline-flex items-center justify-center gap-2.5 shadow-md shrink-0 whitespace-nowrap"
        >
          <ClipboardCheck className="w-5 h-5" />
          <span>Take Attendance</span>
        </button>
      </section>

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={onOpenMembers}
          className="tap-press text-left rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] hover:border-[var(--brand-primary)]/40 p-3.5 sm:p-5 shadow-[var(--card-shadow)] flex flex-col justify-between gap-2"
        >
          <span className="text-xs font-semibold text-[var(--text-secondary)]">
            {getGenderLabel(activePanel)} Members
          </span>
          <div>
            <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums text-[var(--text-primary)]">
              {members.length}
            </p>
            <p className="text-[11px] sm:text-xs text-[var(--text-secondary)] mt-0.5 tabular-nums">
              {activeMembersCount} active on roll
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenRecords()}
          className="tap-press text-left rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] hover:border-[var(--brand-primary)]/40 p-3.5 sm:p-5 shadow-[var(--card-shadow)] flex flex-col justify-between gap-2"
        >
          <span className="text-xs font-semibold text-[var(--text-secondary)]">
            Saved Sessions
          </span>
          <div>
            <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums text-[var(--text-primary)]">
              {sessions.length}
            </p>
            <p className="text-[11px] sm:text-xs text-[var(--text-secondary)] mt-0.5">
              {sessions.length === 1 ? 'Recorded gathering' : 'Recorded gatherings'}
            </p>
          </div>
        </button>

        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-3.5 sm:p-5 shadow-[var(--card-shadow)] flex flex-col justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--text-secondary)]">
            Latest Turnout
          </span>
          <div>
            <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums text-[var(--text-primary)]">
              {latestRate !== null ? `${latestRate}%` : '—'}
            </p>
            <p className="text-[11px] sm:text-xs text-[var(--text-secondary)] mt-0.5 font-mono tabular-nums">
              {latestCounts && latestCounts.total > 0
                ? `${latestCounts.present} present of ${latestCounts.total}`
                : 'No marks yet'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onOpenRecords(latestSession?.id)}
          className="tap-press text-left rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] hover:border-[var(--brand-primary)]/40 p-3.5 sm:p-5 shadow-[var(--card-shadow)] flex flex-col justify-between gap-2"
        >
          <span className="text-xs font-semibold text-[var(--text-secondary)]">
            Most Recent Service
          </span>
          <div className="min-w-0">
            <p className="text-sm sm:text-base font-bold text-[var(--text-primary)] truncate">
              {latestSession
                ? getCategoryLabel(latestSession.category)
                : 'None recorded'}
            </p>
            <p className="text-[11px] sm:text-xs text-[var(--text-secondary)] mt-1 font-mono tabular-nums truncate">
              {latestSession
                ? formatDisplayDate(latestSession.date, settings.dateFormat)
                : 'Tap Take Attendance'}
            </p>
          </div>
        </button>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* Recent Attendance Sessions */}
        <section className="lg:col-span-8 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] shadow-[var(--card-shadow)] overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[var(--brand-soft-text)]" />
              <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                Recent Attendance Sessions
              </h2>
            </div>
            {sessions.length > 0 && (
              <button
                type="button"
                onClick={() => onOpenRecords()}
                className="min-h-[34px] px-2 text-xs font-semibold text-[var(--brand-soft-text)] hover:underline whitespace-nowrap"
              >
                View all ({sessions.length})
              </button>
            )}
          </div>

          {recentSessions.length === 0 ? (
            <div className="p-8 sm:p-10 text-center space-y-2.5">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                No attendance sessions saved yet
              </p>
              <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
                Once you record attendance for a Morning Devotion, Chapel Service, or Other Programme, recent sessions will appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {recentSessions.map((session) => {
                const counts = getSessionCounts(session.records);
                return (
                  <li key={session.id}>
                    <button
                      type="button"
                      onClick={() => onOpenRecords(session.id)}
                      className="w-full px-4 sm:px-5 py-4 text-left hover:bg-[var(--surface-hover)] transition-colors flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                    >
                      <div className="min-w-0 space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-sm font-semibold text-[var(--text-primary)]">
                            {getCategoryLabel(session.category)}
                          </span>
                          {session.description ? (
                            <span className="text-xs text-[var(--text-secondary)] truncate">
                              · {session.description}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-xs text-[var(--text-secondary)] font-mono tabular-nums inline-flex items-center gap-1">
                            <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                            {formatDisplayDate(session.date, settings.dateFormat)}
                          </span>
                          {counts.total > 0 && (
                            <div className="w-24 sm:w-28 h-1.5 rounded-full bg-[var(--surface-hover)] overflow-hidden flex">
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
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono font-semibold tabular-nums shrink-0">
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
                        <ArrowRight className="w-4 h-4 text-[var(--text-secondary)] ml-1 hidden sm:inline-block" />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Quick Workspace Actions */}
        <aside className="lg:col-span-4 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] shadow-[var(--card-shadow)] overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-[var(--border-subtle)]">
            <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
              Quick Actions
            </h2>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            <button
              type="button"
              onClick={onTakeAttendance}
              className="w-full px-4 sm:px-5 py-3.5 text-left hover:bg-[var(--surface-hover)] transition-colors flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)] flex items-center justify-center shrink-0">
                  <ClipboardCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Start Roll Call
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] truncate">
                    Mark Present, Absent, or Excused
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
            </button>

            <button
              type="button"
              onClick={onOpenMembers}
              className="w-full px-4 sm:px-5 py-3.5 text-left hover:bg-[var(--surface-hover)] transition-colors flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)] flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Manage {getGenderLabel(activePanel)} Members
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] truncate">
                    Add, paste 500, or import Excel / PDF
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onOpenRecords(latestSession?.id)}
              className="w-full px-4 sm:px-5 py-3.5 text-left hover:bg-[var(--surface-hover)] transition-colors flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    {latestSession ? 'Inspect Latest Session' : 'Attendance Records'}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] truncate">
                    {latestSession
                      ? `${getCategoryLabel(latestSession.category)} · ${formatDisplayDate(latestSession.date, settings.dateFormat)}`
                      : 'Review, edit, or export reports'}
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onSwitchPanel(otherPanel)}
              className="w-full px-4 sm:px-5 py-3.5 text-left hover:bg-[var(--surface-hover)] transition-colors flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)] flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Switch to {getPanelLabel(otherPanel)}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] font-mono tabular-nums truncate">
                    {otherPanelCount} registered {getGenderLabel(otherPanel).toLowerCase()} member
                    {otherPanelCount === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
