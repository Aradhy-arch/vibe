import React, { useState } from 'react';
import { Disc3 } from 'lucide-react';

interface SongArtworkProps {
  uri?: string | null;
  alt: string;
  size?: number;
  radius?: number;
  className?: string;
}

export const SongArtwork: React.FC<SongArtworkProps> = ({
  uri,
  alt,
  size = 48,
  radius = 8,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);
  const hasUri = Boolean(uri && uri.trim().length > 0 && !failed);

  return (
    <div
      className={`artwork-box ${className}`}
      style={{ width: size, height: size, borderRadius: radius }}
    >
      {hasUri ? (
        <img
          src={uri!}
          alt={alt}
          loading="lazy"
          onError={() => setFailed(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: radius }}
        />
      ) : (
        <Disc3 size={Math.max(18, Math.round(size * 0.45))} className="artwork-fallback-icon" />
      )}
    </div>
  );
};
