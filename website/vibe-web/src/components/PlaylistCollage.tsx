import React from 'react';
import { Heart, ListMusic } from 'lucide-react';
import { Track } from '../types';
import { getDeduplicatedHeroArtworks } from '../utils/format';

interface PlaylistCollageProps {
  tracks: Track[];
  size?: number;
  radius?: number;
  isLikedCollection?: boolean;
}

/**
 * Renders either:
 * - Heart / ListMusic placeholder (0 covers)
 * - Single cover (1-3 unique artworks)
 * - 2x2 deduplicated collage (4+ unique artworks)
 */
export const PlaylistCollage: React.FC<PlaylistCollageProps> = ({
  tracks,
  size = 160,
  radius = 16,
  isLikedCollection = false,
}) => {
  const artworks = getDeduplicatedHeroArtworks(tracks);

  if (artworks.length === 0) {
    return (
      <div
        className={`collage-placeholder ${isLikedCollection ? 'collage-liked' : ''}`}
        style={{ width: size, height: size, borderRadius: radius }}
      >
        {isLikedCollection ? (
          <Heart size={Math.round(size * 0.36)} fill="currentColor" />
        ) : (
          <ListMusic size={Math.round(size * 0.36)} />
        )}
      </div>
    );
  }

  if (artworks.length < 4) {
    return (
      <img
        src={artworks[0]}
        alt="Playlist cover"
        className="collage-single"
        style={{ width: size, height: size, borderRadius: radius }}
      />
    );
  }

  return (
    <div
      className="collage-grid"
      style={{ width: size, height: size, borderRadius: radius }}
    >
      {artworks.map((uri, idx) => (
        <img key={`${idx}_${uri}`} src={uri} alt="" loading="lazy" />
      ))}
    </div>
  );
};
