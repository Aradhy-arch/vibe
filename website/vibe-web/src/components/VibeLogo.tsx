import React from 'react';

interface VibeLogoProps {
  size?: number;
  santaHat?: boolean;
}

export const VibeLogo: React.FC<VibeLogoProps> = React.memo(({ size = 28, santaHat = false }) => {
  if (santaHat) {
    const height = Math.round(size * 1.25);
    return (
      <svg width={size} height={height} viewBox="0 -7 26 31" aria-hidden="true">
        <defs>
          <linearGradient id="vibeRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F5C2E7" />
            <stop offset="55%" stopColor="#CBA6F7" />
            <stop offset="100%" stopColor="#9B72CF" />
          </linearGradient>
        </defs>
        <circle cx="12" cy="12" r="8.9" stroke="url(#vibeRingGrad)" strokeWidth="2.2" fill="none" />
        <circle cx="12" cy="12" r="5.05" stroke="url(#vibeRingGrad)" strokeWidth="2.1" fill="none" />
        <circle cx="12" cy="12" r="2.3" fill="url(#vibeRingGrad)" />
        <path
          d="M5.2 4.6 C7.2 -2.6, 15.8 -5.4, 21.6 -1.8 C19.2 -0.6, 18.2 2.4, 18.6 4.8 Z"
          fill="#E5394D"
        />
        <path
          d="M4.3 4.8 C8.5 3.1, 15.2 3.2, 19.3 5.1 C19.6 6.7, 17.6 7.5, 11.8 6.9 C6.3 6.5, 4.0 6.2, 4.3 4.8 Z"
          fill="#FFFFFF"
        />
        <circle cx="22.1" cy="-1.3" r="2.15" fill="#FFFFFF" />
      </svg>
    );
  }

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="vibeRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F5C2E7" />
          <stop offset="55%" stopColor="#CBA6F7" />
          <stop offset="100%" stopColor="#9B72CF" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="8.9" stroke="url(#vibeRingGrad)" strokeWidth="2.2" fill="none" />
      <circle cx="12" cy="12" r="5.05" stroke="url(#vibeRingGrad)" strokeWidth="2.1" fill="none" />
      <circle cx="12" cy="12" r="2.3" fill="url(#vibeRingGrad)" />
    </svg>
  );
});
