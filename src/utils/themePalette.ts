export type ThemePalette = 'royal' | 'burgundy' | 'emerald';

export const PALETTE_OPTIONS: Array<{
  id: ThemePalette;
  label: string;
  description: string;
  primarySwatch: string;
  accentSwatch: string;
  canvasSwatch: string;
}> = [
  {
    id: 'royal',
    label: 'Royal Indigo & Gold',
    description: 'Deep sapphire navy with warm burnished gold',
    primarySwatch: '#1E2B58',
    accentSwatch: '#E5A93B',
    canvasSwatch: '#F2F4FA',
  },
  {
    id: 'burgundy',
    label: 'Burgundy & Champagne',
    description: 'Rich sanctuary crimson with soft champagne',
    primarySwatch: '#5B1C34',
    accentSwatch: '#E2B056',
    canvasSwatch: '#FBF4F6',
  },
  {
    id: 'emerald',
    label: 'Emerald & Ivory',
    description: 'Classic deep forest green with warm ivory',
    primarySwatch: '#173F35',
    accentSwatch: '#D9B978',
    canvasSwatch: '#F4F7F3',
  },
];

const STORAGE_KEY = 'morning_flame_palette';
const LEGACY_STORAGE_KEY = 'vessels_attend_palette';

export function getSavedThemePalette(): ThemePalette {
  if (typeof window === 'undefined') return 'royal';
  const stored =
    window.localStorage.getItem(STORAGE_KEY) ||
    window.localStorage.getItem(LEGACY_STORAGE_KEY);
  if (stored === 'royal' || stored === 'burgundy' || stored === 'emerald') {
    return stored;
  }
  return 'royal';
}

export function applyThemePalette(palette: ThemePalette): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-palette', palette);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, palette);
  }
}
