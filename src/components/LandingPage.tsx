import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FolderKanban,
  History,
  LayoutDashboard,
  Menu,
  Smartphone,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { ChapelLogo } from './ChapelLogo';
import { PUBLIC_BRANDING_CHANNEL, PublicBranding } from '../utils/publicBranding';

const DEFAULT_PUBLIC_BRANDING: PublicBranding = {
  appName: 'DEVOTION',
  chapelName: 'Vessels Of His Mercy Chapel',
  logoUrl: '',
  theme: 'light',
};

const links = [
  { label: 'Home', href: '#home' },
  { label: 'Features', href: '#features' },
  { label: 'About', href: '#about' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'Login', href: '/app' },
];

const features = [
  {
    icon: ClipboardCheck,
    title: 'Attendance Tracking',
    description: 'Mark present, absent or excused for each chapel service and gathering.',
  },
  {
    icon: Users,
    title: 'Member Management',
    description: 'Keep member names, academic levels, panels and active status together.',
  },
  {
    icon: CalendarDays,
    title: 'Service Records',
    description: 'Review attendance sessions by date, panel and gathering type.',
  },
  {
    icon: BarChart3,
    title: 'Attendance Statistics',
    description: 'See turnout summaries and present, absent and excused counts at a glance.',
  },
  {
    icon: FolderKanban,
    title: 'Organized Records',
    description: 'Find a service session, correct a mark and export its attendance list.',
  },
  {
    icon: Smartphone,
    title: 'Responsive Interface',
    description: 'Work with the same chapel records on a phone, tablet or laptop.',
  },
];

const steps = [
  {
    number: '01',
    title: 'Organize Members',
    description: 'Build a clear member list with names, levels, panels and active status.',
    icon: Users,
  },
  {
    number: '02',
    title: 'Record Attendance',
    description: 'Choose a gathering and record each member as present, absent or excused.',
    icon: ClipboardCheck,
  },
  {
    number: '03',
    title: 'Review the Records',
    description: 'Return to past sessions, check turnout and download attendance reports.',
    icon: History,
  },
];

function Brand({
  light = false,
  branding,
}: {
  light?: boolean;
  branding: PublicBranding;
}) {
  return (
    <a href="#home" className="inline-flex min-w-0 items-center gap-2.5 rounded-xl" aria-label={`${branding.appName} home`}>
      <ChapelLogo
        logoUrl={branding.logoUrl}
        alt={branding.chapelName}
        size="sm"
        className="ring-1 ring-[#d9b15b]/50 shadow-sm"
      />
      <span className={`truncate text-[15px] font-extrabold tracking-[0.12em] sm:tracking-[0.18em] ${light || branding.theme === 'dark' ? 'text-white' : 'text-[#111b39]'}`}>
        {branding.appName}
      </span>
    </a>
  );
}

function DashboardPreview({ appName }: { appName: string }) {
  return (
    <div className="devotion-float relative mx-auto w-full max-w-[590px] lg:mr-0" aria-label={`Illustrative preview of the ${appName} dashboard`}>
      <div aria-hidden="true" className="absolute -inset-5 rounded-[2.5rem] bg-[#d6b66e]/15 blur-2xl" />
      <div className="relative rounded-[1.7rem] border border-white/15 bg-[#101a38] p-2.5 shadow-[0_32px_90px_-30px_rgba(13,25,55,0.6)] sm:p-3.5">
        <div className="flex h-10 items-center justify-between px-2.5 sm:px-3">
          <div className="flex items-center gap-2">
            <span className="flex gap-1.5" aria-hidden="true">
              <i className="h-2 w-2 rounded-full bg-[#e8b84f]" />
              <i className="h-2 w-2 rounded-full bg-white/30" />
              <i className="h-2 w-2 rounded-full bg-white/20" />
            </span>
            <span className="ml-1 text-[10px] font-semibold tracking-wide text-white/75">{appName} / Overview</span>
          </div>
          <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[9px] font-semibold text-white/80">Illustrative preview</span>
        </div>

        <div className="overflow-hidden rounded-[1.2rem] bg-[#f7f8fb] p-3.5 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#a17a2d]">Chapel overview</p>
              <h2 className="mt-1 font-display text-lg font-bold tracking-tight text-[#15203e] sm:text-xl">A clearer view of every service</h2>
            </div>
            <div className="hidden h-9 w-9 items-center justify-center rounded-xl bg-[#ebe6d9] text-[#887044] sm:flex">
              <CalendarDays className="h-4 w-4" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ['Members', '248', 'active on roll'],
              ['Saved sessions', '32', 'recorded gatherings'],
              ['Latest turnout', '92%', 'present at latest service'],
              ['Most recent', 'Chapel', 'service recorded'],
            ].map(([label, value, note]) => (
              <div key={label} className="min-h-[76px] rounded-xl border border-[#e5e8ef] bg-white p-2.5 sm:p-3">
                <p className="text-[9px] font-semibold text-[#727c92]">{label}</p>
                <p className="mt-1 font-display text-lg font-bold leading-none text-[#162141] sm:text-xl">{value}</p>
                <p className="mt-1 text-[8px] leading-tight text-[#8991a3]">{note}</p>
              </div>
            ))}
          </div>

          <div className="mt-3 rounded-xl border border-[#e5e8ef] bg-white">
            <div className="flex items-center justify-between border-b border-[#eef0f4] px-3 py-2.5">
              <div className="flex items-center gap-2 text-[#273454]">
                <History className="h-3.5 w-3.5 text-[#b18b43]" />
                <span className="text-[10px] font-bold">Recent attendance sessions</span>
              </div>
              <span className="text-[8px] font-semibold text-[#8a92a2]">VIEW RECORDS</span>
            </div>
            {[
              ['Morning Devotion', 'Today', '112 present', '86%'],
              ['Chapel Service', 'Sunday', '138 present', '91%'],
            ].map(([name, date, total, rate], index) => (
              <div key={name} className={`flex items-center justify-between gap-2 px-3 py-2.5 ${index === 0 ? 'border-b border-[#f0f1f4]' : ''}`}>
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#f4efe4] text-[#a17a2d]">
                    {index === 0 ? <Sparkles className="h-3.5 w-3.5" /> : <CalendarDays className="h-3.5 w-3.5" />}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[9px] font-bold text-[#26324f]">{name}</p>
                    <p className="text-[8px] text-[#8c94a4]">{date} · {total}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <div className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-[#edf0f5] sm:block">
                    <span className="block h-full rounded-full bg-[#b69a5c]" style={{ width: rate }} />
                  </div>
                  <span className="text-[9px] font-bold text-[#62704c]">{rate}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="absolute -bottom-4 -left-3 hidden items-center gap-2 rounded-2xl border border-[#e9e5db] bg-white px-3.5 py-3 shadow-[0_18px_42px_-24px_rgba(17,27,57,0.45)] sm:flex">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#eef4eb] text-[#547346]"><CheckCircle2 className="h-4 w-4" /></span>
        <span className="text-[10px] font-bold text-[#24304d]">Clear records, ready when you need them</span>
      </div>
    </div>
  );
}

function ProductPanels() {
  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <article className="devotion-reveal overflow-hidden rounded-[1.7rem] border border-[#e9e6df] bg-white p-5 shadow-[0_14px_38px_-30px_rgba(17,27,57,0.42)] sm:p-7 lg:col-span-7">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#a17a2d]">Dashboard</span>
            <h3 className="mt-2 font-display text-xl font-bold text-[#162141]">The whole picture, at a glance.</h3>
            <p className="mt-2 max-w-md text-sm leading-6 text-[#68738a]">Member totals, saved sessions and the latest turnout are easy to find in one view.</p>
          </div>
          <span className="hidden h-10 w-10 items-center justify-center rounded-xl bg-[#f5f1e7] text-[#9b7938] sm:flex"><LayoutDashboard className="h-5 w-5" /></span>
        </div>
        <div className="mt-6 rounded-2xl bg-[#f6f7fa] p-3 sm:p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[10px] font-bold text-[#26324f]">Attendance at a glance</span>
            <span className="rounded-full bg-white px-2.5 py-1 text-[8px] font-semibold text-[#838da1]">SAMPLE VIEW</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              ['Present', '112', 'bg-[#547346]'],
              ['Absent', '14', 'bg-[#ba6262]'],
              ['Excused', '4', 'bg-[#bc9146]'],
            ].map(([label, amount, color]) => (
              <div key={label} className="rounded-xl border border-[#e9ebf0] bg-white p-3">
                <span className={`inline-block h-1.5 w-1.5 rounded-full ${color}`} />
                <p className="mt-2 font-display text-xl font-bold text-[#182342]">{amount}</p>
                <p className="text-[9px] font-medium text-[#81899a]">{label}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-[#e8ebf1]">
            <span className="w-[86%] bg-[#6f8a5e]" />
            <span className="w-[11%] bg-[#c36f6a]" />
            <span className="w-[3%] bg-[#c6a05c]" />
          </div>
        </div>
      </article>

      <article className="devotion-reveal rounded-[1.7rem] border border-[#e9e6df] bg-[#f1f3f8] p-5 sm:p-7 lg:col-span-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#a17a2d]">Attendance</span>
            <h3 className="mt-2 font-display text-xl font-bold text-[#162141]">Simple, clear roll call.</h3>
            <p className="mt-2 text-sm leading-6 text-[#68738a]">Find a member and record their status for the selected service.</p>
          </div>
          <span className="hidden h-10 w-10 items-center justify-center rounded-xl bg-white text-[#9b7938] sm:flex"><ClipboardCheck className="h-5 w-5" /></span>
        </div>
        <div className="mt-6 rounded-2xl border border-[#e4e7ed] bg-white p-3.5">
          <div className="mb-3 flex items-center justify-between border-b border-[#eef0f4] pb-3">
            <div>
              <p className="text-[9px] font-bold text-[#26324f]">Morning Devotion</p>
              <p className="mt-1 text-[8px] text-[#9399a7]">Male panel · 100 Level</p>
            </div>
            <span className="rounded-full bg-[#f5f1e7] px-2 py-1 text-[8px] font-semibold text-[#947337]">11 / 248</span>
          </div>
          {[
            ['Member 01', 'Present'],
            ['Member 02', 'Absent'],
            ['Member 03', 'Present'],
          ].map(([name, status]) => (
            <div key={name} className="flex items-center justify-between border-b border-[#f2f3f5] py-2 last:border-0">
              <span className="text-[9px] font-semibold text-[#35405a]">{name}</span>
              <span className={`inline-flex items-center gap-1 text-[8px] font-bold ${status === 'Present' ? 'text-[#58714d]' : 'text-[#b35f5c]'}`}>
                <Check className="h-3 w-3" /> {status}
              </span>
            </div>
          ))}
        </div>
      </article>

      <article className="devotion-reveal rounded-[1.7rem] border border-[#e9e6df] bg-[#111b39] p-5 text-white shadow-[0_20px_50px_-38px_rgba(17,27,57,0.75)] sm:p-7 lg:col-span-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#dfb85d]">Member directory</span>
            <h3 className="mt-2 font-display text-xl font-bold">A well-kept roll.</h3>
            <p className="mt-2 text-sm leading-6 text-white/65">Keep names, academic levels and panel membership organized.</p>
          </div>
          <span className="hidden h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-[#e4c474] sm:flex"><Users className="h-5 w-5" /></span>
        </div>
        <div className="mt-6 overflow-hidden rounded-2xl border border-white/10 bg-white">
          <div className="grid grid-cols-[1fr_auto_auto] gap-3 bg-[#f6f7fa] px-3.5 py-2.5 text-[8px] font-bold uppercase tracking-wide text-[#81899a]">
            <span>Member</span><span>Level</span><span>Panel</span>
          </div>
          {[
            ['Member 01', '100', 'Male'],
            ['Member 02', '200', 'Female'],
            ['Member 03', '300', 'Male'],
          ].map(([name, level, panel]) => (
            <div key={name} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 border-t border-[#edf0f4] px-3.5 py-3 text-[9px]">
              <span className="font-semibold text-[#35405a]">{name}</span>
              <span className="text-[#6e7890]">{level} Level</span>
              <span className="rounded-full bg-[#f3f0e8] px-2 py-1 font-semibold text-[#826a3c]">{panel}</span>
            </div>
          ))}
        </div>
      </article>

      <article className="devotion-reveal rounded-[1.7rem] border border-[#e9e6df] bg-white p-5 shadow-[0_14px_38px_-30px_rgba(17,27,57,0.42)] sm:p-7 lg:col-span-7">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#a17a2d]">Service records</span>
            <h3 className="mt-2 font-display text-xl font-bold text-[#162141]">Every gathering, easy to revisit.</h3>
            <p className="mt-2 text-sm leading-6 text-[#68738a]">Review a full session, correct records and export attendance for that day.</p>
          </div>
          <span className="hidden h-10 w-10 items-center justify-center rounded-xl bg-[#f5f1e7] text-[#9b7938] sm:flex"><History className="h-5 w-5" /></span>
        </div>
        <div className="mt-6 grid gap-2 sm:grid-cols-2">
          {[
            ['Morning Devotion', 'Today · Male panel', '112 present · 14 absent'],
            ['Chapel Service', 'Sunday · Female panel', '138 present · 9 absent'],
          ].map(([title, meta, detail]) => (
            <div key={title} className="flex items-center gap-3 rounded-xl border border-[#e9ebf0] bg-[#fafbfc] p-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f3efe4] text-[#9b7938]"><CalendarDays className="h-4 w-4" /></span>
              <div className="min-w-0">
                <p className="truncate text-[10px] font-bold text-[#293551]">{title}</p>
                <p className="mt-0.5 text-[8px] text-[#8790a1]">{meta}</p>
                <p className="mt-1 text-[8px] font-medium text-[#5d704f]">{detail}</p>
              </div>
            </div>
          ))}
        </div>
      </article>
    </div>
  );
}

export function LandingPage() {
  const [branding, setBranding] = useState(DEFAULT_PUBLIC_BRANDING);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuMounted, setMenuMounted] = useState(false);
  const [hasScrolled, setHasScrolled] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const menuCloseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    const applyBranding = (value?: Partial<PublicBranding>) => {
      if (!active || !value) return;
      setBranding({
        appName: typeof value.appName === 'string' && value.appName.trim() ? value.appName.trim() : DEFAULT_PUBLIC_BRANDING.appName,
        chapelName: typeof value.chapelName === 'string' && value.chapelName.trim() ? value.chapelName.trim() : DEFAULT_PUBLIC_BRANDING.chapelName,
        logoUrl: typeof value.logoUrl === 'string' ? value.logoUrl : '',
        theme: value.theme === 'dark' ? 'dark' : 'light',
      });
    };
    const refreshBranding = async () => {
      try {
        const response = await fetch('/api/public-branding', {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) return;
        const payload = await response.json() as { branding?: Partial<PublicBranding> };
        applyBranding(payload.branding);
      } catch {
        // Keep the last known public branding while the network is unavailable.
      }
    };
    const channel = typeof BroadcastChannel === 'undefined'
      ? undefined
      : new BroadcastChannel(PUBLIC_BRANDING_CHANNEL);
    if (channel) {
      channel.onmessage = (event: MessageEvent<{ type?: string; branding?: Partial<PublicBranding> }>) => {
        if (event.data?.type === 'branding-updated') applyBranding(event.data.branding);
      };
    }
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshBranding();
    };
    void refreshBranding();
    const intervalId = window.setInterval(refreshWhenVisible, 5000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      channel?.close();
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reducedMotion) root.classList.add('devotion-smooth-scroll');

    const elements = document.querySelectorAll<HTMLElement>('.devotion-reveal');
    if (reducedMotion || !('IntersectionObserver' in window)) {
      elements.forEach((element) => element.classList.add('is-visible'));
      return () => root.classList.remove('devotion-smooth-scroll');
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    elements.forEach((element) => observer.observe(element));

    return () => {
      observer.disconnect();
      root.classList.remove('devotion-smooth-scroll');
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeMenu();
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  useEffect(() => {
    const updateScrollState = () => setHasScrolled(window.scrollY > 12);
    updateScrollState();
    window.addEventListener('scroll', updateScrollState, { passive: true });
    return () => window.removeEventListener('scroll', updateScrollState);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !headerRef.current?.contains(event.target)) closeMenu();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [menuOpen]);

  const openMenu = () => {
    if (menuCloseTimerRef.current !== null) window.clearTimeout(menuCloseTimerRef.current);
    setMenuMounted(true);
    setMenuOpen(true);
  };

  const closeMenu = () => {
    setMenuOpen(false);
    if (menuCloseTimerRef.current !== null) window.clearTimeout(menuCloseTimerRef.current);
    menuCloseTimerRef.current = window.setTimeout(() => setMenuMounted(false), 180);
  };

  useEffect(() => () => {
    if (menuCloseTimerRef.current !== null) window.clearTimeout(menuCloseTimerRef.current);
  }, []);

  return (
    <div className="devotion-landing min-h-screen overflow-x-clip bg-[#fbfaf7] text-[#17213d] antialiased" data-theme={branding.theme}>
      <style>{`
        html.devotion-smooth-scroll { scroll-behavior: smooth; }
        .devotion-reveal { opacity: 0; transform: translateY(18px); transition: opacity 700ms ease, transform 700ms cubic-bezier(.2,.75,.25,1); }
        .devotion-reveal.is-visible { opacity: 1; transform: translateY(0); }
        .devotion-float { animation: devotion-float 7s ease-in-out infinite; will-change: transform; }
        @keyframes devotion-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-7px); } }
        .devotion-menu-open { animation: devotion-menu-in 180ms ease-out both; transform-origin: top center; }
        .devotion-menu-close { animation: devotion-menu-out 180ms ease-in both; transform-origin: top center; pointer-events: none; }
        @keyframes devotion-menu-in { from { opacity: 0; transform: translateY(-7px) scale(.985); } to { opacity: 1; transform: translateY(0) scale(1); } }
        @keyframes devotion-menu-out { from { opacity: 1; transform: translateY(0) scale(1); } to { opacity: 0; transform: translateY(-7px) scale(.985); } }
        @media (max-width: 639px) {
          .devotion-float { animation: none; will-change: auto; }
          .devotion-reveal { transition-duration: 420ms; }
        }
        .devotion-landing[data-theme="dark"] { background: #0c142b !important; color: #edf1fa; }
        .devotion-landing[data-theme="dark"] header > div { background: rgba(17,27,57,.94) !important; border-color: rgba(230,221,195,.2) !important; }
        .devotion-landing[data-theme="dark"] header nav a { color: #e3e8f3 !important; }
        .devotion-landing[data-theme="dark"] header nav a:hover { background: rgba(255,255,255,.1) !important; }
        .devotion-landing[data-theme="dark"] header nav[aria-label="Mobile navigation"] { background: rgba(23,33,61,.98) !important; border-color: #34405e !important; }
        .devotion-landing[data-theme="dark"] header button { background: rgba(255,255,255,.1) !important; border-color: rgba(255,255,255,.18) !important; color: #fff !important; }
        .devotion-landing[data-theme="dark"] #home,
        .devotion-landing[data-theme="dark"] #features,
        .devotion-landing[data-theme="dark"] #showcase,
        .devotion-landing[data-theme="dark"] #how-it-works,
        .devotion-landing[data-theme="dark"] #about { background-color: #0c142b !important; }
        .devotion-landing[data-theme="dark"] #home h1,
        .devotion-landing[data-theme="dark"] #features h2,
        .devotion-landing[data-theme="dark"] #features h3,
        .devotion-landing[data-theme="dark"] #showcase h2,
        .devotion-landing[data-theme="dark"] #showcase h3,
        .devotion-landing[data-theme="dark"] #how-it-works h2,
        .devotion-landing[data-theme="dark"] #how-it-works h3,
        .devotion-landing[data-theme="dark"] #about h2 { color: #f4f2ed !important; }
        .devotion-landing[data-theme="dark"] #home > div:nth-child(2) > div:first-child > p,
        .devotion-landing[data-theme="dark"] #showcase > div > div:first-child > p,
        .devotion-landing[data-theme="dark"] #how-it-works p { color: #b9c3d7 !important; }
        .devotion-landing[data-theme="dark"] #home > div:last-child,
        .devotion-landing[data-theme="dark"] #features article,
        .devotion-landing[data-theme="dark"] #showcase article,
        .devotion-landing[data-theme="dark"] #how-it-works article,
        .devotion-landing[data-theme="dark"] #about > div > div:first-child { background-color: #17213d !important; border-color: #34405e !important; }
        .devotion-landing[data-theme="dark"] #features p,
        .devotion-landing[data-theme="dark"] #showcase article p,
        .devotion-landing[data-theme="dark"] #how-it-works article p,
        .devotion-landing[data-theme="dark"] #about p { color: #b9c3d7 !important; }
        .devotion-landing[data-theme="dark"] #features article span { border-color: rgba(222,199,139,.24) !important; background-color: rgba(222,199,139,.1) !important; }
        .devotion-landing[data-theme="dark"] #about .border-t { border-color: rgba(255,255,255,.14) !important; }
        .devotion-landing[data-theme="dark"] footer { background: #070d1c !important; }
        @media (prefers-reduced-motion: reduce) {
          html.devotion-smooth-scroll { scroll-behavior: auto; }
          .devotion-reveal { opacity: 1; transform: none; transition: none; }
          .devotion-float { animation: none; will-change: auto; }
          .devotion-menu-open, .devotion-menu-close { animation: none; }
        }
      `}</style>

      <header className="sticky top-0 z-40 px-3 pt-3 sm:px-5 sm:pt-4">
        <div
          ref={headerRef}
          className={`relative mx-auto flex h-[58px] w-full max-w-6xl items-center justify-between rounded-full border px-3 transition-[background-color,border-color,box-shadow] duration-300 sm:h-[66px] sm:px-5 ${
            hasScrolled || menuOpen
              ? 'border-[#ded8ca]/90 bg-[#fffefa]/95 shadow-[0_16px_46px_-30px_rgba(17,27,57,0.44)] backdrop-blur-2xl'
              : 'border-white/70 bg-[#fffefa]/80 shadow-[0_12px_40px_-30px_rgba(17,27,57,0.32)] backdrop-blur-xl'
          }`}
        >
          <Brand branding={branding} />

          <nav aria-label="Main navigation" className="hidden items-center gap-0.5 md:flex">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className={`inline-flex min-h-10 items-center rounded-full px-2.5 text-[11px] font-semibold transition-colors sm:px-3 sm:text-[12px] lg:px-3.5 lg:text-[13px] ${
                  'text-[#4d5871] hover:bg-[#f4f0e6] hover:text-[#15203e]'
                }`}
              >
                {link.label}
              </a>
            ))}
          </nav>

          <button
            ref={menuButtonRef}
            type="button"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#e7e0d0] bg-white/90 text-[#182342] shadow-sm transition hover:border-[#c8ad71] hover:bg-[#f8f5ed] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b7944d] md:hidden"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            aria-controls="devotion-mobile-menu"
            onClick={() => menuOpen ? closeMenu() : openMenu()}
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          {menuMounted && (
            <nav
              id="devotion-mobile-menu"
              aria-label="Mobile navigation"
              aria-hidden={!menuOpen}
              className={`absolute inset-x-0 top-[calc(100%+9px)] max-h-[calc(100dvh-96px)] overflow-y-auto rounded-[1.5rem] border border-[#e5e0d5]/90 bg-[#fffefa]/95 p-2 shadow-[0_24px_60px_-30px_rgba(17,27,57,0.38)] backdrop-blur-2xl md:hidden ${menuOpen ? 'devotion-menu-open' : 'devotion-menu-close'}`}
            >
              {links.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={closeMenu}
                  tabIndex={menuOpen ? 0 : -1}
                  className="flex min-h-12 items-center rounded-xl px-4 text-sm font-semibold text-[#303b57] transition-colors hover:bg-[#f6f4ee] hover:text-[#14203f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#b7944d]"
                >
                  <span>{link.label}</span>
                </a>
              ))}
            </nav>
          )}
        </div>
      </header>

      <main>
        <section id="home" className="relative isolate scroll-mt-24 overflow-hidden">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
            <div className="absolute -right-36 -top-40 h-[34rem] w-[34rem] rounded-full bg-[#ead9ab]/30 blur-[90px]" />
            <div className="absolute -left-48 top-40 h-[26rem] w-[26rem] rounded-full bg-[#dce4f1]/65 blur-[90px]" />
            <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(23,33,61,0.025)_1px,transparent_1px),linear-gradient(to_bottom,rgba(23,33,61,0.025)_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" />
          </div>

          <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 pb-20 pt-14 sm:px-6 sm:pb-24 sm:pt-20 lg:grid-cols-[0.92fr_1.08fr] lg:gap-10 lg:px-8 lg:pb-28 lg:pt-24">
            <div className="devotion-reveal relative z-10 max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#e6dfcf] bg-white/80 px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.15em] text-[#79633b] shadow-sm sm:text-[11px]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#c39b48]" />
                Chapel attendance, thoughtfully organized
              </div>
              <h1 className="mt-6 max-w-[14ch] font-display text-[clamp(2.25rem,7.5vw,5.1rem)] font-bold leading-[1.02] tracking-[-0.05em] text-[#121c39] sm:mt-7 sm:max-w-[12ch] sm:leading-[0.99]">
                Transforming Chapel Attendance Management<span className="text-[#bc964e]">.</span>
              </h1>
              <p className="mt-6 max-w-xl text-[15px] leading-7 text-[#606b82] sm:text-[17px] sm:leading-8">
                An organized and modern approach to managing chapel attendance, keeping member records and simplifying service administration.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3 text-[11px] font-semibold text-[#536078] sm:text-xs">
                <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-[#8b7544]" /> Clear service records</span>
                <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-[#8b7544]" /> Organized member lists</span>
              </div>
            </div>

            <div className="devotion-reveal relative lg:pl-2">
              <DashboardPreview appName={branding.appName} />
            </div>
          </div>

          <div className="mx-auto max-w-7xl px-4 pb-7 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-3 border-t border-[#e7e3d9] pt-5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8990a0] sm:flex-row sm:items-center sm:justify-between">
              <span>Made for the rhythm of chapel life</span>
              <span className="inline-flex items-center gap-2"><span className="h-px w-8 bg-[#b99a5a]" /> People · Services · Records</span>
            </div>
          </div>
        </section>

        <section id="features" className="scroll-mt-24 bg-white py-20 sm:py-24 lg:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="devotion-reveal mx-auto max-w-2xl text-center">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#a17a2d] sm:text-[11px]">Thoughtful tools, one clear place</p>
              <h2 className="mt-4 font-display text-3xl font-bold leading-tight tracking-[-0.035em] text-[#14203e] sm:text-4xl lg:text-5xl">Everything chapel records need. Nothing they don’t.</h2>
              <p className="mx-auto mt-4 max-w-xl text-sm leading-7 text-[#68738a] sm:text-base">A focused workspace for attendance, member information and service history.</p>
            </div>
            <div className="mt-12 grid gap-3 sm:grid-cols-2 lg:mt-16 lg:grid-cols-3 lg:gap-4">
              {features.map((feature, index) => {
                const Icon = feature.icon;
                return (
                  <article key={feature.title} className="devotion-reveal group rounded-[1.4rem] border border-[#ebe8e0] bg-[#fffefa] p-5 transition duration-300 hover:-translate-y-1 hover:border-[#d6c391] hover:shadow-[0_18px_45px_-34px_rgba(17,27,57,0.42)] sm:p-6" style={{ transitionDelay: `${(index % 3) * 60}ms` }}>
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#eadfc7] bg-[#f7f2e7] text-[#8e7137] transition-colors group-hover:bg-[#14203e] group-hover:text-[#e3c373]">
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3 className="mt-5 text-sm font-bold text-[#1c2847] sm:text-base">{feature.title}</h3>
                    <p className="mt-2 text-xs leading-6 text-[#707b91] sm:text-sm">{feature.description}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="showcase" className="scroll-mt-24 bg-[#f6f5f1] py-20 sm:py-24 lg:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="devotion-reveal mb-10 flex flex-col gap-4 sm:mb-12 md:flex-row md:items-end md:justify-between">
              <div className="max-w-2xl">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#a17a2d] sm:text-[11px]">A closer look</p>
                <h2 className="mt-4 font-display text-3xl font-bold tracking-[-0.035em] text-[#14203e] sm:text-4xl lg:text-5xl">A calmer way to keep every detail in view.</h2>
              </div>
              <p className="max-w-sm text-sm leading-7 text-[#68738a]">Illustrative previews based on the existing dashboard, attendance, member and records screens.</p>
            </div>
            <ProductPanels />
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-24 bg-white py-20 sm:py-24 lg:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="devotion-reveal mx-auto max-w-xl text-center">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#a17a2d] sm:text-[11px]">A simple flow</p>
              <h2 className="mt-4 font-display text-3xl font-bold tracking-[-0.035em] text-[#14203e] sm:text-4xl">A little more order, every service.</h2>
            </div>
            <div className="relative mt-12 grid gap-4 md:mt-16 md:grid-cols-3">
              <div aria-hidden="true" className="absolute left-[17%] right-[17%] top-8 hidden h-px bg-[#e5dcc8] md:block" />
              {steps.map((step) => {
                const Icon = step.icon;
                return (
                  <article key={step.number} className="devotion-reveal relative rounded-[1.5rem] border border-[#eae7df] bg-[#fffefa] p-6 sm:p-7">
                    <div className="flex items-center justify-between">
                      <span className="relative z-10 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#e7dcc4] bg-[#fbf8f0] text-[#8e7137]"><Icon className="h-5 w-5" /></span>
                      <span className="font-mono text-xs font-semibold tracking-[0.1em] text-[#b59b66]">{step.number}</span>
                    </div>
                    <h3 className="mt-6 text-base font-bold text-[#1a2645]">{step.title}</h3>
                    <p className="mt-2 text-sm leading-7 text-[#6d7890]">{step.description}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="about" className="scroll-mt-24 overflow-hidden bg-[#f6f5f1] py-20 sm:py-24 lg:py-28">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 md:grid-cols-[0.8fr_1.2fr] md:items-center lg:gap-20 lg:px-8">
            <div className="devotion-reveal relative mx-auto flex aspect-square w-full max-w-[330px] items-center justify-center rounded-[2.5rem] border border-[#e9e2d3] bg-white shadow-[0_25px_70px_-50px_rgba(17,27,57,0.55)]">
              <div aria-hidden="true" className="absolute inset-5 rounded-[2rem] border border-dashed border-[#e4d8bf]" />
              <div aria-hidden="true" className="absolute h-[72%] w-[72%] rounded-full bg-[#eee6d5]/60 blur-2xl" />
              <div className="relative flex flex-col items-center gap-4">
                <ChapelLogo logoUrl={branding.logoUrl} alt={branding.chapelName} size="lg" className="ring-1 ring-[#d4ba7f]" />
                <span className={`text-center text-xs font-extrabold tracking-[0.18em] ${branding.theme === 'dark' ? 'text-white' : 'text-[#15203e]'}`}>{branding.appName}</span>
                <span className="text-[9px] font-semibold uppercase tracking-[0.22em] text-[#948362]">Clarity in every record</span>
              </div>
              <span className="absolute right-7 top-8 h-2 w-2 rounded-full bg-[#c3a158]" />
              <span className="absolute bottom-10 left-8 h-1.5 w-1.5 rounded-full bg-[#d2c08f]" />
            </div>
            <div className="devotion-reveal max-w-2xl">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#a17a2d] sm:text-[11px]">About {branding.appName}</p>
              <h2 className="mt-4 font-display text-3xl font-bold leading-tight tracking-[-0.04em] text-[#14203e] sm:text-4xl lg:text-[3.25rem]">Technology Serving Better Organization.</h2>
              <p className="mt-5 text-sm leading-7 text-[#68738a] sm:text-base sm:leading-8">{branding.appName} is designed to make chapel attendance management easier, more organized and more efficient through a simple and modern digital experience.</p>
              <div className="mt-8 grid gap-4 border-t border-[#e5e0d4] pt-6 sm:grid-cols-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#8e7137]">Designed around people</p>
                  <p className="mt-2 text-xs leading-6 text-[#737e92]">Member lists and panel records are kept clear and approachable.</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#8e7137]">Made for real services</p>
                  <p className="mt-2 text-xs leading-6 text-[#737e92]">Attendance sessions can be reviewed and exported when needed.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="relative isolate overflow-hidden bg-[#111b39] py-20 text-white sm:py-24 lg:py-28">
          <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden">
            <div className="absolute -right-24 -top-48 h-[34rem] w-[34rem] rounded-full bg-[#ba974c]/16 blur-[90px]" />
            <div className="absolute -bottom-56 -left-24 h-[32rem] w-[32rem] rounded-full bg-[#455883]/25 blur-[95px]" />
            <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,.035)_1px,transparent_1px),linear-gradient(45deg,rgba(255,255,255,.025)_1px,transparent_1px)] bg-[size:58px_58px]" />
          </div>
          <div className="devotion-reveal mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#dfc275]/30 bg-white/5 text-[#e4c778]"><Sparkles className="h-5 w-5" /></span>
            <p className="mt-7 text-[10px] font-bold uppercase tracking-[0.22em] text-[#d8bd76]">{branding.appName} · {branding.chapelName}</p>
            <h2 className="mt-4 font-display text-4xl font-bold leading-tight tracking-[-0.04em] text-white sm:text-5xl lg:text-6xl">Making Every Service Count.</h2>
            <p className="mx-auto mt-5 max-w-xl text-sm leading-7 text-white/65 sm:text-base">Bringing simplicity, organization and clarity to chapel attendance management.</p>
            <div className="mx-auto mt-9 h-px w-20 bg-gradient-to-r from-transparent via-[#d6b45f] to-transparent" />
          </div>
        </section>
      </main>

      <footer className="bg-[#0c142b] text-white">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <div className="grid gap-9 sm:grid-cols-[1fr_auto] sm:items-start">
            <div className="max-w-sm">
              <Brand light branding={branding} />
              <p className="mt-4 text-xs leading-6 text-white/55">A clear, modern way to organize chapel attendance, member records and service history.</p>
            </div>
            <nav aria-label="Footer navigation" className="grid grid-cols-2 gap-x-8 gap-y-3 text-xs font-medium text-white/65 sm:grid-cols-2">
              {links.map((link) => (
                <a key={link.href} href={link.href} className="transition-colors hover:text-[#e5c878]">{link.label}</a>
              ))}
            </nav>
          </div>
          <div className="mt-9 flex flex-col gap-2 border-t border-white/10 pt-5 text-[10px] text-white/40 sm:flex-row sm:items-center sm:justify-between">
            <span>© {new Date().getFullYear()} {branding.appName}. All rights reserved.</span>
            <span>Chapel Attendance Management</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
