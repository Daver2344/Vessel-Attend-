import React, { FormEvent, useEffect, useState } from 'react';
import { ArrowRight, LockKeyhole } from 'lucide-react';
import { ChapelEmblemSvg } from './ChapelLogo';

const LOCAL_UNLOCK_KEY = 'vhm-app-unlocked-on-device-v1';

function hasUnexpiredDeviceUnlock(): boolean {
  try {
    const saved = JSON.parse(localStorage.getItem(LOCAL_UNLOCK_KEY) ?? 'null') as { expiresAt?: number } | null;
    return typeof saved?.expiresAt === 'number' && saved.expiresAt * 1000 > Date.now();
  } catch {
    return false;
  }
}

function rememberDeviceUnlock(expiresAt?: number | null): void {
  if (typeof expiresAt !== 'number' || expiresAt * 1000 <= Date.now()) return;
  try {
    localStorage.setItem(LOCAL_UNLOCK_KEY, JSON.stringify({ expiresAt }));
  } catch {
    // Online access still works if browser storage is disabled; offline unlock
    // simply cannot be remembered on that device.
  }
}

function forgetDeviceUnlock(): void {
  try {
    localStorage.removeItem(LOCAL_UNLOCK_KEY);
  } catch {
    // Do not block an online passphrase check because storage is unavailable.
  }
}

type AccessState = 'checking' | 'locked' | 'unlocked' | 'offline' | 'not-configured';

export function AppAccessGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AccessState>('checking');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/access', { cache: 'no-store', headers: { Accept: 'application/json' } })
      .then(async (response) => {
        const result = await response.json() as {
          configured?: boolean;
          authenticated?: boolean;
          expiresAt?: number | null;
          code?: string;
        };
        if (!active) return;
        if (result.code === 'APP_ACCESS_NOT_CONFIGURED') {
          setState('not-configured');
          return;
        }
        if (result.configured && result.authenticated) {
          rememberDeviceUnlock(result.expiresAt);
          setState('unlocked');
          return;
        }
        forgetDeviceUnlock();
        setState('locked');
      })
      .catch(() => {
        if (!active) return;
        if (hasUnexpiredDeviceUnlock()) {
          setState('offline');
        } else {
          setError('Connect to the internet and unlock this device once before using the app offline.');
          setState('locked');
        }
      });
    return () => { active = false; };
  }, []);

  const unlock = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const response = await fetch('/api/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ password }),
      });
      const result = await response.json() as { authenticated?: boolean; expiresAt?: number; error?: string };
      if (!response.ok || !result.authenticated) {
        throw new Error(result.error || 'Could not unlock the attendance app.');
      }
      rememberDeviceUnlock(result.expiresAt);
      setPassword('');
      setState('unlocked');
    } catch (unlockError) {
      setError(unlockError instanceof Error ? unlockError.message : 'Could not unlock the attendance app.');
    } finally {
      setBusy(false);
    }
  };

  if (state === 'unlocked' || state === 'offline') return <>{children}</>;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f4ef] px-4 py-10 text-[#17213d]">
      <section className="w-full max-w-md rounded-[1.75rem] border border-[#e8e4da] bg-white p-6 shadow-[0_28px_80px_-44px_rgba(17,27,57,0.4)] sm:p-9">
        <a href="/" className="mb-8 inline-flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b7944d]" aria-label="DEVOTION home">
          <span className="h-11 w-11 overflow-hidden rounded-xl ring-1 ring-[#d9b15b]/50"><ChapelEmblemSvg /></span>
          <span className="text-sm font-extrabold tracking-[0.18em] text-[#111b39]">DEVOTION</span>
        </a>

        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f5f1e7] text-[#9b7938]">
          <LockKeyhole className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Attendance app access</h1>
        <p className="mt-2 text-sm leading-6 text-[#68738a]">
          Enter your chapel’s shared passphrase to open attendance. This device stays unlocked for up to 30 days and can use its saved roster offline during that time.
        </p>

        {state === 'checking' ? (
          <p className="mt-7 text-sm font-medium text-[#68738a]" role="status">Checking app access…</p>
        ) : state === 'not-configured' ? (
          <p className="mt-7 rounded-xl bg-[#fff7e7] p-4 text-sm leading-6 text-[#715a2e]" role="alert">
            The attendance app is protected, but its shared passphrase has not been set in Vercel yet.
          </p>
        ) : (
          <form onSubmit={unlock} className="mt-7 space-y-4">
            <label htmlFor="app-access-password" className="block text-sm font-semibold text-[#273454]">Shared passphrase</label>
            <input
              id="app-access-password"
              type="password"
              autoComplete="current-password"
              required
              maxLength={256}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter the chapel passphrase"
              className="h-12 w-full rounded-xl border border-[#dfe2e9] bg-white px-4 text-base text-[#17213d] outline-none transition focus:border-[#b7944d] focus:ring-2 focus:ring-[#b7944d]/20"
            />
            {error && <p className="text-sm leading-5 text-rose-700" role="alert">{error}</p>}
            <button
              type="submit"
              disabled={busy || !password}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#17213d] px-5 text-sm font-semibold text-white transition hover:bg-[#24345e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b7944d] focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60"
            >
              {busy ? 'Checking…' : 'Open attendance'}
              {!busy && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
