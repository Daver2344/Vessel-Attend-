import React from 'react';
import {
  ClipboardCheck,
  History,
  LayoutDashboard,
  Moon,
  Settings,
  Sun,
  Users,
} from 'lucide-react';
import { ActiveTab, ChapelSettings, MemberGender } from '../types';
import { ChapelLogo } from './ChapelLogo';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  activePanel: MemberGender;
  onSelectPanel: (panel: MemberGender) => void;
  maleCount: number;
  femaleCount: number;
  settings: ChapelSettings;
  onToggleTheme: () => void;
}

const PRIMARY_NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    mobileLabel: 'Home',
    icon: LayoutDashboard,
  },
  {
    id: 'record',
    label: 'Take Attendance',
    mobileLabel: 'Attend',
    icon: ClipboardCheck,
  },
  {
    id: 'records',
    label: 'Attendance Records',
    mobileLabel: 'Records',
    icon: History,
  },
  {
    id: 'members',
    label: 'Members',
    mobileLabel: 'Members',
    icon: Users,
  },
];

const MOBILE_NAV_ITEMS: Array<{
  id: ActiveTab;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  ...PRIMARY_NAV_ITEMS,
  {
    id: 'settings',
    mobileLabel: 'Settings',
    icon: Settings,
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  activePanel,
  onSelectPanel,
  maleCount,
  femaleCount,
  settings,
  onToggleTheme,
}) => {
  const renderBrand = (compact = false) => (
    <div className="flex items-center gap-3 min-w-0">
      <ChapelLogo
        logoUrl={settings.logoUrl}
        alt={settings.chapelName}
        size="sm"
        className="ring-1 ring-[var(--brand-accent)]/50 shadow-sm"
      />
      <div className="min-w-0">
        <p
          className={`font-display font-bold text-white truncate leading-tight tracking-tight ${
            compact ? 'text-[15px]' : 'text-base'
          }`}
        >
          {settings.appName}
        </p>
        <p className="text-[11px] font-medium text-[var(--nav-muted)] truncate leading-tight mt-0.5">
          {settings.chapelName}
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile & Tablet Compact Top Bar (< lg) */}
      <header
        className="lg:hidden sticky top-0 z-30 text-white px-4 h-14 flex items-center justify-between gap-3 border-b border-white/10 shadow-sm no-print"
        style={{
          background:
            'linear-gradient(135deg, var(--brand-primary-deep) 0%, var(--brand-primary) 100%)',
        }}
      >
        {renderBrand(true)}

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              settings.theme === 'dark'
                ? 'Switch to light mode'
                : 'Switch to dark mode'
            }
            className="tap-press min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/16 border border-white/10"
          >
            {settings.theme === 'dark' ? (
              <Sun className="w-[18px] h-[18px] text-[var(--brand-accent)]" />
            ) : (
              <Moon className="w-[18px] h-[18px] text-white" />
            )}
          </button>
        </div>
      </header>

      {/* Mobile & Tablet Bottom Tab Bar (5 Thumb-Zone Tabs) */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--surface)]/95 backdrop-blur-lg border-t border-[var(--border-subtle)] px-1.5 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] shadow-[0_-10px_30px_-14px_rgba(0,0,0,0.22)] no-print"
      >
        <div className="grid grid-cols-5 gap-1 max-w-xl mx-auto">
          {MOBILE_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const isAttend = item.id === 'record';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`tap-press relative min-h-[48px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold whitespace-nowrap ${
                  isActive
                    ? isAttend
                      ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                      : 'text-[var(--brand-soft-text)] bg-[var(--brand-soft)]/75'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                {isActive && !isAttend && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-5 h-0.5 rounded-full bg-[var(--brand-accent)]"
                  />
                )}
                <Icon
                  className={`w-[18px] h-[18px] shrink-0 ${
                    isActive && isAttend
                      ? 'text-[var(--brand-accent)]'
                      : isActive
                        ? 'text-[var(--brand-soft-text)]'
                        : ''
                  }`}
                />
                <span className="truncate max-w-full tracking-tight">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Desktop Fixed Sidebar (lg+) */}
      <aside
        className="hidden lg:flex lg:flex-col lg:w-[264px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen text-white border-r border-white/10"
        style={{
          background:
            'linear-gradient(180deg, var(--brand-primary-deep) 0%, var(--brand-primary) 58%, var(--brand-primary-deep) 100%)',
        }}
      >
        <div className="px-5 py-5 border-b border-white/10 space-y-4">
          {renderBrand()}

          <div
            role="group"
            aria-label="Member panel"
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/20 border border-white/10"
          >
            <button
              type="button"
              onClick={() => onSelectPanel('male')}
              aria-pressed={activePanel === 'male'}
              className={`tap-press min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                activePanel === 'male'
                  ? 'bg-[var(--brand-accent)] text-[var(--brand-accent-ink)] shadow-xs'
                  : 'text-[var(--nav-text)] hover:bg-white/10 hover:text-white'
              }`}
            >
              <span>Male</span>
              <span
                className={`text-[11px] font-mono tabular-nums ${
                  activePanel === 'male' ? 'opacity-80' : 'text-[var(--nav-muted)]'
                }`}
              >
                {maleCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectPanel('female')}
              aria-pressed={activePanel === 'female'}
              className={`tap-press min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                activePanel === 'female'
                  ? 'bg-[var(--brand-accent)] text-[var(--brand-accent-ink)] shadow-xs'
                  : 'text-[var(--nav-text)] hover:bg-white/10 hover:text-white'
              }`}
            >
              <span>Female</span>
              <span
                className={`text-[11px] font-mono tabular-nums ${
                  activePanel === 'female' ? 'opacity-80' : 'text-[var(--nav-muted)]'
                }`}
              >
                {femaleCount}
              </span>
            </button>
          </div>
        </div>

        <nav aria-label="Main navigation" className="flex-1 space-y-1.5 px-3.5 py-5">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const isTakeAttendance = item.id === 'record';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`tap-press w-full min-h-[46px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-left whitespace-nowrap ${
                  isActive
                    ? isTakeAttendance
                      ? 'bg-[var(--brand-accent)] text-[var(--brand-accent-ink)] shadow-sm'
                      : 'bg-white/14 text-white ring-1 ring-white/15 shadow-xs'
                    : isTakeAttendance
                      ? 'bg-white/8 text-white hover:bg-white/14 border border-[var(--brand-accent)]/40'
                      : 'text-[var(--nav-text)] hover:bg-white/8 hover:text-white'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isTakeAttendance && !isActive ? 'text-[var(--brand-accent)]' : ''
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="px-3.5 py-4 border-t border-white/10 space-y-1">
          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            aria-current={activeTab === 'settings' ? 'page' : undefined}
            className={`tap-press w-full min-h-[42px] flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-semibold text-left ${
              activeTab === 'settings'
                ? 'bg-white/14 text-white ring-1 ring-white/15'
                : 'text-[var(--nav-muted)] hover:bg-white/10 hover:text-white'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>Settings</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="tap-press w-full min-h-[40px] flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-medium text-[var(--nav-muted)] hover:bg-white/10 hover:text-white text-left"
          >
            {settings.theme === 'dark' ? (
              <>
                <Sun className="w-4 h-4 shrink-0 text-[var(--brand-accent)]" />
                <span>Light Mode</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 shrink-0 text-[var(--brand-accent)]" />
                <span>Dark Mode</span>
              </>
            )}
          </button>
        </div>
      </aside>
    </>
  );
};
