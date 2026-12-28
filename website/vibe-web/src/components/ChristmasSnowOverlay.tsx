import React from 'react';
import { usePlayer } from '../context/PlayerContext';

const FLAKES = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  left: `${((i * 53 + 11) % 94) + 3}%`,
  size: i % 3 === 0 ? 4.2 : i % 2 === 0 ? 3 : 2.2,
  opacity: i % 3 === 0 ? 0.38 : i % 2 === 0 ? 0.26 : 0.18,
  duration: `${7.4 + (i % 5) * 1.4}s`,
  delay: `-${((i * 1.1) % 7).toFixed(1)}s`,
  color: i % 7 === 0 ? '#F4D17A' : '#F2F7F4',
}));

export const ChristmasSnowOverlay: React.FC = () => {
  const { christmasTheme } = usePlayer();
  if (!christmasTheme) return null;

  return (
    <div className="snow-overlay" aria-hidden="true">
      {/* Crisp white snow bank resting along the top header edge (matches Android ChristmasSnowOverlay) */}
      <svg className="top-snow-bank" viewBox="0 0 360 22" preserveAspectRatio="none">
        <defs>
          <linearGradient id="topSnowGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
            <stop offset="70%" stopColor="#F2FAF6" stopOpacity="0.90" />
            <stop offset="100%" stopColor="#D7ECE4" stopOpacity="0.78" />
          </linearGradient>
        </defs>
        <path
          d="M0 4 C32 0, 68 1, 102 4 C138 7, 168 1, 206 4 C244 7, 282 0, 322 3 C340 4, 352 3, 360 4 L360 14 C330 20, 304 10, 274 16 C244 22, 218 11, 186 17 C154 22, 128 11, 96 17 C64 22, 34 11, 0 15 Z"
          fill="url(#topSnowGrad)"
        />
        <path
          d="M0 5 C36 2, 72 3, 108 5 C144 8, 174 2, 212 5 C250 8, 288 2, 326 4 C344 5, 354 4, 360 5 L360 10 C328 14, 298 7, 266 11 C234 15, 202 8, 170 12 C138 15, 104 8, 70 12 C38 15, 16 9, 0 11 Z"
          fill="#FFFFFF"
          fillOpacity="0.95"
        />
      </svg>

      {FLAKES.map((f) => (
        <span
          key={f.id}
          className="snowflake"
          style={{
            left: f.left,
            width: f.size,
            height: f.size,
            opacity: f.opacity,
            backgroundColor: f.color,
            animationDuration: f.duration,
            animationDelay: f.delay,
          }}
        />
      ))}
    </div>
  );
};
