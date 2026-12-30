import React from 'react';
import { usePlayer } from '../context/PlayerContext';

const PARTICLES = Array.from({ length: 20 }, (_, i) => {
  const palette = ['#CBA6F7', '#B4BEFE', '#F5E0DC', '#F5C2E7'];
  const variant = i % 3 === 0 ? 'bokeh' : i % 3 === 1 ? 'sparkle' : 'confetti';
  const size = variant === 'bokeh' ? 7 + (i % 3) * 3 : variant === 'sparkle' ? 5 : 4;
  return {
    id: i,
    variant,
    left: `${((i * 47 + 9) % 92) + 4}%`,
    size,
    opacity: variant === 'bokeh' ? 0.16 : 0.34,
    duration: `${9 + (i % 5) * 1.8}s`,
    delay: `-${((i * 1.3) % 8).toFixed(1)}s`,
    color: palette[i % palette.length],
  };
});

export const NewYearOverlay: React.FC = () => {
  const { newYearTheme } = usePlayer();
  if (!newYearTheme) return null;

  return (
    <div className="ny-overlay" aria-hidden="true">
      {PARTICLES.map((p) => (
        <span
          key={p.id}
          className={`ny-particle ny-${p.variant}`}
          style={{
            left: p.left,
            width: p.variant === 'confetti' ? p.size * 1.7 : p.size,
            height: p.size,
            opacity: p.opacity,
            backgroundColor: p.color,
            animationDuration: p.duration,
            animationDelay: p.delay,
          }}
        />
      ))}
    </div>
  );
};
