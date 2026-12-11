import React, { useEffect, useState } from 'react';
import { isSafeLogoUrl } from '../utils/formatters';

interface ChapelLogoProps {
  logoUrl?: string;
  alt?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ChapelLogoProps['size']>, string> = {
  sm: 'w-9 h-9 rounded-xl',
  md: 'w-11 h-11 rounded-xl',
  lg: 'w-14 h-14 rounded-2xl',
};

export const ChapelEmblemSvg: React.FC<{ className?: string }> = ({
  className = 'w-full h-full',
}) => (
  <svg
    viewBox="0 0 48 48"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Background Crest */}
    <rect width="48" height="48" rx="12" fill="var(--brand-primary-deep)" />
    <rect
      x="1.25"
      y="1.25"
      width="45.5"
      height="45.5"
      rx="10.75"
      stroke="var(--brand-accent)"
      strokeOpacity="0.55"
      strokeWidth="1.5"
    />

    {/* Radiant Flame Outer Silhouette */}
    <path
      d="M24 8C24 8 16 16.5 16 23.5C16 27.9183 19.5817 31.5 24 31.5C28.4183 31.5 32 27.9183 32 23.5C32 16.5 24 8 24 8Z"
      fill="var(--brand-accent)"
      fillOpacity="0.25"
    />

    {/* Main Golden Flame */}
    <path
      d="M24 9.5C24 9.5 17.5 17 17.5 23.5C17.5 27.366 20.634 30.5 24.5 30.5C28.366 30.5 31.5 27.366 31.5 23.5C31.5 17 24 9.5 24 9.5Z"
      fill="var(--brand-accent)"
    />

    {/* Inner Devotion Flame Core */}
    <path
      d="M24 15C24 15 19.5 20.5 19.5 24.5C19.5 26.9853 21.5147 29 24 29C26.4853 29 28.5 26.9853 28.5 24.5C28.5 20.5 24 15 24 15Z"
      fill="#FFF9F0"
      fillOpacity="0.9"
    />

    {/* Integrated Christian Cross */}
    <path
      d="M24 17V26M21 20.5H27"
      stroke="var(--brand-primary-deep)"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />

    {/* Base Altar / Foundation */}
    <path
      d="M14 36.5H34M17 39.5H31"
      stroke="var(--brand-accent)"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

export const ChapelLogo: React.FC<ChapelLogoProps> = ({
  logoUrl = '',
  alt = 'Vessels Attend Emblem',
  size = 'md',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const safeLogo = logoUrl && isSafeLogoUrl(logoUrl) ? logoUrl : '';

  useEffect(() => {
    setImgFailed(false);
  }, [safeLogo]);

  return (
    <div
      className={`${SIZE_CLASSES[size]} overflow-hidden shrink-0 shadow-xs flex items-center justify-center bg-[var(--brand-primary-deep)] ${className}`}
    >
      {safeLogo && !imgFailed ? (
        <img
          src={safeLogo}
          alt={alt}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <ChapelEmblemSvg className="w-full h-full" />
      )}
    </div>
  );
};
