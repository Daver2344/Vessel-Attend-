import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  LogOut,
  Palette,
  RotateCcw,
  Save,
  Upload,
} from 'lucide-react';
import { ChapelSettings, DateFormatOption } from '../types';
import {
  DATE_FORMAT_OPTIONS,
  formatDisplayDate,
  formatToday,
  isSafeLogoUrl,
} from '../utils/formatters';
import { PALETTE_OPTIONS, ThemePalette } from '../utils/themePalette';
import { ChapelLogo } from './ChapelLogo';

interface SettingsViewProps {
  settings: ChapelSettings;
  palette: ThemePalette;
  saving: boolean;
  onChangePalette: (palette: ThemePalette) => void;
  onSaveSettings: (next: ChapelSettings) => Promise<void>;
  onLogout: () => Promise<void>;
}

async function resizeLogoFileToDataUrl(file: File): Promise<string> {
  const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  if (!allowed.includes(file.type)) {
    throw new Error('Please choose a PNG, JPEG, WEBP, or GIF image.');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not load selected image.'));
      el.src = bitmapUrl;
    });

    const maxSize = 180;
    const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is unavailable.');
    ctx.drawImage(img, 0, 0, width, height);

    const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const dataUrl = canvas.toDataURL(mime, 0.88);
    if (dataUrl.length > 180_000) {
      return canvas.toDataURL('image/jpeg', 0.78);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  palette,
  saving,
  onChangePalette,
  onSaveSettings,
  onLogout,
}) => {
  const [form, setForm] = useState<ChapelSettings>(settings);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setSavedNotice('');
    try {
      const dataUrl = await resizeLogoFileToDataUrl(file);
      setForm((prev) => ({ ...prev, logoUrl: dataUrl }));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to process logo image.',
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedNotice('');

    const chapelName = form.chapelName.trim();
    const appName = form.appName.trim();
    const logoUrl = form.logoUrl.trim();

    if (!chapelName) {
      setError('Chapel name is required.');
      return;
    }
    if (!appName) {
      setError('Application name is required.');
      return;
    }
    if (!isSafeLogoUrl(logoUrl)) {
      setError(
        'Logo URL must start with https://, http://, or be a PNG/JPEG/WEBP/GIF image.',
      );
      return;
    }

    const semesterNumber = form.semesterNumber === '2' ? '2' : '1';
    const semesterName = form.semesterName.trim() || 'Harmattan Semester';
    const academicSession = form.academicSession?.trim() || '2025/2026';

    try {
      await onSaveSettings({
        chapelName,
        appName,
        logoUrl,
        theme: form.theme,
        dateFormat: form.dateFormat,
        semesterNumber,
        semesterName,
        academicSession,
      });
      setSavedNotice('Settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  const handleApplySemesterPreset = (number: '1' | '2', name: string) => {
    setForm((prev) => ({
      ...prev,
      semesterNumber: number,
      semesterName: name,
    }));
  };

  const handleApplyDateFormat = (format: DateFormatOption) => {
    setForm((prev) => ({
      ...prev,
      dateFormat: format,
    }));
  };

  const handleApplySessionPreset = (session: string) => {
    setForm((prev) => ({
      ...prev,
      academicSession: session,
    }));
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)] tracking-tight">
          Settings
        </h1>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
          Configure your chapel name, active semester (1st or 2nd), logo emblem, color theme, and attendance formats.
        </p>
      </div>

      {/* Curated Color Theme Picker */}
      <section className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-5 sm:p-6 shadow-[var(--card-shadow)] space-y-3.5">
        <div className="flex items-center gap-2">
          <Palette className="w-4 h-4 text-[var(--brand-soft-text)]" />
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            Color Theme
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {PALETTE_OPTIONS.map((option) => {
            const active = palette === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => onChangePalette(option.id)}
                aria-pressed={active}
                className={`tap-press min-h-[44px] p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between gap-2.5 ${
                  active
                    ? 'bg-[var(--brand-soft)] border-[var(--brand-primary)] ring-1 ring-[var(--brand-primary)]/40'
                    : 'bg-[var(--surface-muted)] border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-5 h-5 rounded-full border border-black/10"
                      style={{ backgroundColor: option.primarySwatch }}
                    />
                    <span
                      className="w-5 h-5 rounded-full border border-black/10"
                      style={{ backgroundColor: option.accentSwatch }}
                    />
                    <span
                      className="w-5 h-5 rounded-full border border-black/15"
                      style={{ backgroundColor: option.canvasSwatch }}
                    />
                  </div>
                  {active && (
                    <Check className="w-4 h-4 text-[var(--brand-soft-text)] shrink-0" />
                  )}
                </div>
                <div>
                  <p className="text-xs font-bold text-[var(--text-primary)]">
                    {option.label}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                    {option.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-5 sm:p-6 shadow-[var(--card-shadow)] space-y-5"
      >
        {error && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-3 text-xs sm:text-sm text-rose-700 dark:text-rose-200">
            {error}
          </div>
        )}

        {savedNotice && (
          <div className="rounded-xl bg-[var(--brand-soft)] border border-[var(--brand-primary)]/30 px-4 py-3 text-xs sm:text-sm text-[var(--brand-soft-text)] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedNotice}</span>
          </div>
        )}

        {/* Brand Emblem & Upload */}
        <div className="pb-5 border-b border-[var(--border-subtle)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <ChapelLogo
              logoUrl={form.logoUrl}
              alt="Chapel emblem preview"
              size="lg"
              className="ring-2 ring-[var(--brand-accent)]/45"
            />
            <div className="flex-1 min-w-0 space-y-2">
              <div>
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Chapel Logo & Emblem
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Uses the Morning Flame emblem by default, or upload your own image.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => void handleUploadLogo(e)}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="tap-press min-h-[42px] sm:min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-input)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 hover:bg-[var(--surface-hover)]"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Image</span>
                </button>
                {form.logoUrl && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, logoUrl: '' }))}
                    className="tap-press min-h-[42px] sm:min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Use Default Emblem</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
              Or paste Logo Image URL (Optional)
            </span>
            <input
              type="text"
              value={form.logoUrl.startsWith('data:image/') ? '' : form.logoUrl}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, logoUrl: e.target.value }))
              }
              placeholder="https://example.com/chapel-logo.png"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-xs sm:text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
            />
          </label>
        </div>

        {/* Academic Semester Section */}
        <div className="pb-5 border-b border-[var(--border-subtle)] space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[var(--text-primary)]">
                Active Academic Semester
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Select whether we are in 1st or 2nd semester and set its name (e.g. Harmattan, Rain, Fall, Spring).
              </p>
            </div>
            <span className="self-start sm:self-auto px-3 py-1 rounded-full bg-[var(--brand-soft)] text-[var(--brand-soft-text)] text-xs font-semibold font-mono tabular-nums">
              Active: {form.semesterNumber === '2' ? '2nd Semester' : '1st Semester'} · {form.semesterName || 'Harmattan Semester'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-end">
            <div className="sm:col-span-4 space-y-1.5">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Semester Number *
              </span>
              <div
                role="group"
                aria-label="Semester Number"
                className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--surface-muted)] border border-[var(--border-subtle)]"
              >
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({ ...prev, semesterNumber: '1' }))
                  }
                  aria-pressed={form.semesterNumber === '1'}
                  className={`tap-press min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    form.semesterNumber === '1'
                      ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  1st Semester
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({ ...prev, semesterNumber: '2' }))
                  }
                  aria-pressed={form.semesterNumber === '2'}
                  className={`tap-press min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    form.semesterNumber === '2'
                      ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  2nd Semester
                </button>
              </div>
            </div>

            <label className="sm:col-span-8 space-y-1.5">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Semester Name / Title *
              </span>
              <input
                type="text"
                required
                maxLength={100}
                value={form.semesterName}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, semesterName: e.target.value }))
                }
                placeholder="e.g. Harmattan Semester, Rain Semester, Fall 2026..."
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
              Quick Presets:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {[
                { number: '1' as const, name: 'Harmattan Semester', label: 'Harmattan (1st)' },
                { number: '2' as const, name: 'Rain Semester', label: 'Rain (2nd)' },
                { number: '1' as const, name: 'Alpha Semester', label: 'Alpha (1st)' },
                { number: '2' as const, name: 'Omega Semester', label: 'Omega (2nd)' },
                { number: '1' as const, name: 'Fall Semester', label: 'Fall (1st)' },
                { number: '2' as const, name: 'Spring Semester', label: 'Spring (2nd)' },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => handleApplySemesterPreset(preset.number, preset.name)}
                  className={`tap-press min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                    form.semesterNumber === preset.number &&
                    form.semesterName.toLowerCase() === preset.name.toLowerCase()
                      ? 'bg-[var(--brand-soft)] border-[var(--brand-primary)]/40 text-[var(--brand-soft-text)] font-semibold'
                      : 'bg-[var(--surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Academic Session / Year */}
          <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
              <div>
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Academic Session / Year
                </span>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  e.g. 2025/2026 Academic Session
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {['2025/2026', '2026/2027', '2024/2025'].map((sess) => (
                  <button
                    key={sess}
                    type="button"
                    onClick={() => handleApplySessionPreset(sess)}
                    className={`tap-press min-h-[30px] px-2.5 py-0.5 rounded-lg text-xs font-mono font-medium border transition-colors ${
                      (form.academicSession || '2025/2026') === sess
                        ? 'bg-[var(--brand-soft)] border-[var(--brand-primary)]/40 text-[var(--brand-soft-text)] font-semibold'
                        : 'bg-[var(--surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {sess}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="text"
              maxLength={50}
              value={form.academicSession || ''}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, academicSession: e.target.value }))
              }
              placeholder="e.g. 2025/2026"
              className="w-full sm:max-w-xs min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Chapel Name
            </span>
            <input
              type="text"
              required
              maxLength={120}
              value={form.chapelName}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, chapelName: e.target.value }))
              }
              placeholder="e.g. University Chapel"
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Application Name
            </span>
            <input
              type="text"
              required
              maxLength={80}
              value={form.appName}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, appName: e.target.value }))
              }
              placeholder="Morning Flame"
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Appearance Mode
            </span>
            <select
              value={form.theme}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  theme: e.target.value === 'dark' ? 'dark' : 'light',
                }))
              }
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
            >
              <option value="light">Light Mode</option>
              <option value="dark">Dark Mode</option>
            </select>
          </label>
        </div>

        {/* Date Format & Display Settings Section */}
        <div className="pt-2 border-t border-[var(--border-subtle)] space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[var(--brand-soft-text)] shrink-0" />
              <div>
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Date Format & Calendar Display
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Controls how dates appear across Take Attendance, Attendance Records, and reports.
                </p>
              </div>
            </div>
            <div className="self-start sm:self-auto px-3 py-1 rounded-full bg-[var(--brand-soft)] text-[var(--brand-soft-text)] text-xs font-semibold font-mono tabular-nums flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Today: {formatToday(form.dateFormat)}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {DATE_FORMAT_OPTIONS.map((opt) => {
              const active = form.dateFormat === opt.id;
              const liveDatePreview = formatToday(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleApplyDateFormat(opt.id)}
                  aria-pressed={active}
                  className={`tap-press min-h-[58px] p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-1.5 ${
                    active
                      ? 'bg-[var(--brand-soft)] border-[var(--brand-primary)] ring-1 ring-[var(--brand-primary)]/40'
                      : 'bg-[var(--surface-muted)] border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-xs font-bold text-[var(--text-primary)]">
                      {liveDatePreview}
                    </span>
                    {active && (
                      <Check className="w-4 h-4 text-[var(--brand-soft-text)] shrink-0" />
                    )}
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      {opt.label}
                    </span>
                    <p className="text-[10px] text-[var(--text-secondary)]/80 leading-tight">
                      {opt.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-xs text-[var(--text-secondary)]">
            <label className="flex items-center gap-2">
              <span className="font-semibold text-[var(--text-primary)]">Quick Select:</span>
              <select
                value={form.dateFormat}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    dateFormat: e.target.value as DateFormatOption,
                  }))
                }
                className="min-h-[38px] px-3 py-1 rounded-xl border border-[var(--border-input)] bg-[var(--surface-muted)] text-xs text-[var(--text-primary)] font-mono focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/40"
              >
                {DATE_FORMAT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} — e.g. {formatToday(opt.id)}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Active format is applied to all records and exports automatically.
            </p>
          </div>
        </div>

        <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
          <button
            type="button"
            onClick={() => void onLogout()}
            className="tap-press w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl border border-[var(--border-input)] text-[var(--text-primary)] font-semibold text-sm inline-flex items-center justify-center gap-2 hover:bg-[var(--surface-hover)] transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Log out on this device</span>
          </button>
          <button
            type="submit"
            disabled={saving}
            className="tap-press w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-deep)] disabled:opacity-60 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Save className="w-4 h-4 text-[var(--brand-accent)]" />
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
