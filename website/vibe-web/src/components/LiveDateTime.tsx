import React, { useEffect, useState } from 'react';

function formatHeaderDateTime(now: Date): string {
  const datePart = now.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const timePart = now.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${datePart} • ${timePart}`;
}

export const LiveDateTime: React.FC<{ className?: string }> = React.memo(({ className }) => {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    setNow(new Date());
    const id = window.setInterval(() => {
      setNow(new Date());
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className={className || 'vibe-hero-datetime'} aria-label="Current date and time">
      {formatHeaderDateTime(now)}
    </div>
  );
});
