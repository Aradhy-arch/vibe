import React from 'react';
import { usePlayer } from '../context/PlayerContext';

const BURSTS = [
  { id: 'b1', top: '6%', left: '16%', size: 88, duration: '5.6s', delay: '-0.8s', primary: '#F9E2AF', secondary: '#CBA6F7' },
  { id: 'b2', top: '11%', left: '78%', size: 96, duration: '6.8s', delay: '-3.1s', primary: '#CBA6F7', secondary: '#F9E2AF' },
  { id: 'b3', top: '22%', left: '52%', size: 74, duration: '7.4s', delay: '-5.2s', primary: '#F5E0DC', secondary: '#CBA6F7' },
];

const STARS = [
  { id: 's1', top: '8%', left: '9%', size: 13, duration: '3.2s', delay: '-0.4s', color: '#F9E2AF' },
  { id: 's2', top: '15%', left: '34%', size: 10, duration: '4.1s', delay: '-1.8s', color: '#CBA6F7' },
  { id: 's3', top: '7%', left: '62%', size: 14, duration: '3.6s', delay: '-2.4s', color: '#F9E2AF' },
  { id: 's4', top: '19%', left: '88%', size: 11, duration: '4.4s', delay: '-1.1s', color: '#F5E0DC' },
  { id: 's5', top: '28%', left: '22%', size: 9, duration: '3.8s', delay: '-2.9s', color: '#B4BEFE' },
  { id: 's6', top: '32%', left: '72%', size: 12, duration: '4.6s', delay: '-0.7s', color: '#F9E2AF' },
  { id: 's7', top: '12%', left: '46%', size: 10, duration: '3.5s', delay: '-1.5s', color: '#F5C2E7' },
  { id: 's8', top: '25%', left: '92%', size: 10, duration: '4.2s', delay: '-3.4s', color: '#CBA6F7' },
];

const RIBBON_PALETTE = ['#F9E2AF', '#CBA6F7', '#F5E0DC', '#B4BEFE'];
const RIBBONS = Array.from({ length: 14 }, (_, i) => ({
  id: `r_${i}`,
  left: `${((i * 41 + 7) % 92) + 4}%`,
  width: i % 2 === 0 ? 11 : 8,
  height: i % 2 === 0 ? 4 : 3.5,
  duration: `${8.2 + (i % 5) * 1.6}s`,
  delay: `-${((i * 1.35) % 8).toFixed(2)}s`,
  color: RIBBON_PALETTE[i % RIBBON_PALETTE.length],
}));

const BURST_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

export const NewYearOverlay: React.FC = () => {
  const { newYearTheme } = usePlayer();
  if (!newYearTheme) return null;

  return (
    <div className="ny-overlay" aria-hidden="true">
      {/* Subtle Firework Starbursts */}
      {BURSTS.map((b) => (
        <svg
          key={b.id}
          className="ny-burst"
          viewBox="0 0 100 100"
          style={{
            top: b.top,
            left: b.left,
            width: b.size,
            height: b.size,
            animationDuration: b.duration,
            animationDelay: b.delay,
          }}
        >
          {BURST_ANGLES.map((deg, idx) => {
            const rad = (deg * Math.PI) / 180;
            const x1 = 50 + Math.cos(rad) * 14;
            const y1 = 50 + Math.sin(rad) * 14;
            const x2 = 50 + Math.cos(rad) * 38;
            const y2 = 50 + Math.sin(rad) * 38;
            const dotX = 50 + Math.cos(rad) * 44;
            const dotY = 50 + Math.sin(rad) * 44;
            const stroke = idx % 2 === 0 ? b.primary : b.secondary;
            return (
              <g key={deg}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={stroke}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <circle cx={dotX} cy={dotY} r="2.2" fill={stroke} />
              </g>
            );
          })}
          <circle cx="50" cy="50" r="3.2" fill={b.primary} />
        </svg>
      ))}

      {/* Glowing 4-Point Star Twinkles */}
      {STARS.map((s) => (
        <svg
          key={s.id}
          className="ny-star"
          viewBox="0 0 24 24"
          style={{
            top: s.top,
            left: s.left,
            width: s.size,
            height: s.size,
            animationDuration: s.duration,
            animationDelay: s.delay,
          }}
        >
          <path
            d="M12 1 L14.4 9.6 L23 12 L14.4 14.4 L12 23 L9.6 14.4 L1 12 L9.6 9.6 Z"
            fill={s.color}
          />
        </svg>
      ))}

      {/* Drifting Gold & Mauve Confetti Ribbons */}
      {RIBBONS.map((r) => (
        <span
          key={r.id}
          className="ny-ribbon"
          style={{
            left: r.left,
            width: r.width,
            height: r.height,
            backgroundColor: r.color,
            animationDuration: r.duration,
            animationDelay: r.delay,
          }}
        />
      ))}
    </div>
  );
};
