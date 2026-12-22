import type { ChapelSettings } from '../types';

export interface PublicBranding {
  appName: string;
  chapelName: string;
  logoUrl: string;
  theme: 'light' | 'dark';
}

export const PUBLIC_BRANDING_CHANNEL = 'devotion-public-branding';

export function toPublicBranding(settings: ChapelSettings): PublicBranding {
  return {
    appName: settings.appName,
    chapelName: settings.chapelName,
    logoUrl: settings.logoUrl,
    theme: settings.theme,
  };
}

export function publishPublicBranding(settings: ChapelSettings): void {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(PUBLIC_BRANDING_CHANNEL);
  channel.postMessage({ type: 'branding-updated', branding: toPublicBranding(settings) });
  channel.close();
}
