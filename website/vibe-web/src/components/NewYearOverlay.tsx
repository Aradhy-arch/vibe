import React from 'react';
import { usePlayer } from '../context/PlayerContext';
import { getActiveEvent } from '../utils/eventCycler';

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

const KITES = [
  { id: 'k1', top: '26px', left: '18%', size: 22, color: '#F9E2AF', tail: '#FAB387', duration: '9s', delay: '0s' },
  { id: 'k2', top: '16px', left: '54%', size: 18, color: '#C4A7E7', tail: '#F9E2AF', duration: '11s', delay: '-2.5s' },
  { id: 'k3', top: '34px', left: '82%', size: 20, color: '#FAB387', tail: '#F9E2AF', duration: '10s', delay: '-1.2s' },
];

const FAIRY_LIGHTS = Array.from({ length: 11 }, (_, i) => ({
  id: `fl_${i}`,
  left: `${5 + i * 9}%`,
  top: i % 2 === 0 ? 8 : 14,
  color: i % 3 === 0 ? '#F9E2AF' : i % 3 === 1 ? '#FAB387' : '#C4A7E7',
  delay: `${(i * 0.28).toFixed(2)}s`,
}));

const PUMPKINS = [
  { id: 'pm1', left: '24px', bottom: '18px', size: 24 },
  { id: 'pm2', right: '24px', bottom: '18px', size: 26 },
];

const DiwaliTopDecor: React.FC = () => (
  <div className="ev-top-band">
    <svg className="ev-fairy-wire" viewBox="0 0 1200 28" preserveAspectRatio="none">
      <path
        d="M 0 6 Q 300 22 600 8 T 1200 10"
        stroke="rgba(249, 226, 175, 0.3)"
        strokeWidth="1.4"
        fill="none"
      />
    </svg>
    {FAIRY_LIGHTS.map((b) => (
      <span
        key={b.id}
        className="ev-fairy-bulb"
        style={{
          left: b.left,
          top: b.top,
          backgroundColor: b.color,
          boxShadow: `0 0 8px ${b.color}`,
          animationDelay: b.delay,
        }}
      />
    ))}
    <svg className="ev-diya left" viewBox="0 0 24 22">
      <path d="M4 13 Q12 21 20 13 Z" fill="#FAB387" />
      <path d="M12 3 Q15 8 12 12 Q9 8 12 3 Z" fill="#F9E2AF" />
    </svg>
    <svg className="ev-diya right" viewBox="0 0 24 22">
      <path d="M4 13 Q12 21 20 13 Z" fill="#FAB387" />
      <path d="M12 3 Q15 8 12 12 Q9 8 12 3 Z" fill="#F9E2AF" />
    </svg>
  </div>
);

const HalloweenBottomDecor: React.FC = () => (
  <div className="ev-bottom-band">
    {PUMPKINS.map((p) => (
      <svg
        key={p.id}
        className="ev-pumpkin"
        viewBox="0 0 28 28"
        style={{
          left: p.left,
          right: p.right,
          bottom: p.bottom,
          width: p.size,
          height: p.size,
        }}
      >
        <path d="M14 4 L15 8" stroke="#A6E3A1" strokeWidth="2" strokeLinecap="round" />
        <ellipse cx="14" cy="16" rx="10" ry="8" fill="#FAB387" />
        <ellipse cx="14" cy="16" rx="5.5" ry="8" fill="#F9E2AF" fillOpacity="0.25" />
        <polygon points="9,14 11,12 12,15" fill="#11111B" />
        <polygon points="19,14 17,12 16,15" fill="#11111B" />
        <path d="M10 18 Q14 21 18 18" stroke="#11111B" strokeWidth="1.4" fill="none" />
      </svg>
    ))}
  </div>
);

export const NewYearOverlay: React.FC = () => {
  const { newYearTheme } = usePlayer();
  const activeEvent = getActiveEvent();
  if (!newYearTheme || activeEvent.id === 'default') return null;

  return (
    <div className="ny-overlay" aria-hidden="true">
      {activeEvent.id === 'new_year' && (
        <>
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
        </>
      )}

      {activeEvent.id === 'makar_sankranti' &&
        KITES.map((k) => (
          <svg
            key={k.id}
            className="ev-kite"
            viewBox="0 0 24 32"
            style={{
              top: k.top,
              left: k.left,
              width: k.size,
              height: Math.round(k.size * 1.35),
              animationDuration: k.duration,
              animationDelay: k.delay,
            }}
          >
            <polygon points="12,1 22,11 12,23 2,11" fill={k.color} />
            <line x1="12" y1="1" x2="12" y2="23" stroke="#11111B" strokeWidth="0.8" strokeOpacity="0.35" />
            <line x1="2" y1="11" x2="22" y2="11" stroke="#11111B" strokeWidth="0.8" strokeOpacity="0.35" />
            <path d="M12 23 Q15 27 10 31" stroke={k.tail} strokeWidth="1.4" fill="none" />
          </svg>
        ))}

      {activeEvent.id === 'valentines_day' &&
        STARS.slice(0, 5).map((s, idx) => (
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
              d="M12 21s-6.5-4.35-9-8.5C1.2 9.4 2.7 5.5 6.4 4.8c2.1-.4 4.1.6 5.6 2.3 1.5-1.7 3.5-2.7 5.6-2.3 3.7.7 5.2 4.6 3.4 7.7-2.5 4.15-9 8.5-9 8.5z"
              fill={idx % 2 === 0 ? '#F5C2E7' : '#C4A7E7'}
            />
          </svg>
        ))}

      {activeEvent.id === 'holi' &&
        [
          { id: 'h1', top: '8%', left: '14%', color: '#F5C2E7', size: 12, delay: '0s' },
          { id: 'h2', top: '12%', left: '44%', color: '#94E2D5', size: 11, delay: '-1.2s' },
          { id: 'h3', top: '10%', left: '76%', color: '#F9E2AF', size: 13, delay: '-0.7s' },
          { id: 'h4', top: '20%', left: '90%', color: '#C4A7E7', size: 10, delay: '-2.1s' },
        ].map((dot) => (
          <span
            key={dot.id}
            className="ny-star"
            style={{
              top: dot.top,
              left: dot.left,
              width: dot.size,
              height: dot.size,
              borderRadius: '999px',
              backgroundColor: dot.color,
              animationDuration: '3.6s',
              animationDelay: dot.delay,
            }}
          />
        ))}

      {activeEvent.id === 'independence_day' && (
        <div className="ev-tricolor-bar">
          <span style={{ backgroundColor: '#FAB387' }} />
          <span style={{ backgroundColor: '#CDD6F4' }} />
          <span style={{ backgroundColor: '#A6E3A1' }} />
        </div>
      )}

      {activeEvent.id === 'raksha_bandhan' &&
        STARS.slice(0, 5).map((s, idx) => (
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
              fill={idx % 2 === 0 ? '#FAB387' : '#F9E2AF'}
            />
          </svg>
        ))}

      {activeEvent.id === 'diwali' && <DiwaliTopDecor />}

      {activeEvent.id === 'halloween' && <HalloweenBottomDecor />}

      {activeEvent.id === 'diwali_halloween_fusion' && (
        <>
          <DiwaliTopDecor />
          <HalloweenBottomDecor />
        </>
      )}

      {activeEvent.id === 'christmas' &&
        STARS.slice(0, 6).map((s, idx) => (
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
              fill={idx % 2 === 0 ? '#CDD6F4' : '#A6E3A1'}
            />
          </svg>
        ))}
    </div>
  );
};
