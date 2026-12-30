import React from 'react';

interface VibeLogoProps {
  size?: number;
}

export const VibeLogo: React.FC<VibeLogoProps> = React.memo(({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <defs>
      <linearGradient id="vibeRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#F5E0DC" />
        <stop offset="45%" stopColor="#CBA6F7" />
        <stop offset="100%" stopColor="#B4BEFE" />
      </linearGradient>
    </defs>
    <circle cx="12" cy="12" r="8.9" stroke="url(#vibeRingGrad)" strokeWidth="2.2" fill="none" />
    <circle cx="12" cy="12" r="5.05" stroke="url(#vibeRingGrad)" strokeWidth="2.1" fill="none" />
    <circle cx="12" cy="12" r="2.3" fill="url(#vibeRingGrad)" />
  </svg>
));
