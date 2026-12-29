import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Mic2, X } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { getTrackLyrics, TrackLyrics } from '../services/lyricsService';
import { SongArtwork } from './SongArtwork';

export const LyricsDrawer: React.FC = () => {
  const { isLyricsOpen, setLyricsOpen, playback, seekToMs } = usePlayer();
  const { currentTrack, positionMs } = playback;

  const [lyrics, setLyrics] = useState<TrackLyrics | null>(null);
  const [loading, setLoading] = useState(false);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isLyricsOpen || !currentTrack) return;
    let cancelled = false;
    setLoading(true);
    setLyrics(null);

    getTrackLyrics(currentTrack.artist, currentTrack.title, currentTrack.durationSec)
      .then((res) => {
        if (!cancelled) setLyrics(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isLyricsOpen, currentTrack?.videoId, currentTrack?.artist, currentTrack?.title, currentTrack?.durationSec]);

  const activeIndex = useMemo(() => {
    if (!lyrics?.synced || lyrics.synced.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.synced.length; i++) {
      if (lyrics.synced[i].timeMs <= positionMs + 250) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics, positionMs]);

  useEffect(() => {
    if (activeIndex >= 0 && activeLineRef.current) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      activeLineRef.current.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  }, [activeIndex]);

  if (!isLyricsOpen) return null;

  return (
    <aside className="side-drawer" aria-label="Synced Lyrics">
      <div className="drawer-header">
        <div className="drawer-title-group">
          <Mic2 size={18} className="accent-icon" />
          <h3>Lyrics</h3>
        </div>
        <button type="button" className="icon-btn" onClick={() => setLyricsOpen(false)} aria-label="Close lyrics">
          <X size={18} />
        </button>
      </div>

      {currentTrack && (
        <div className="drawer-track-banner">
          <SongArtwork uri={currentTrack.artworkUrl} alt={currentTrack.title} size={42} radius={8} />
          <div className="min-w-0">
            <div className="truncate font-semibold">{currentTrack.title}</div>
            <div className="truncate text-sub">{currentTrack.artist}</div>
          </div>
        </div>
      )}

      <div className="drawer-body lyrics-body">
        {!currentTrack ? (
          <div className="empty-state-box">Play a track to view synced lyrics.</div>
        ) : loading ? (
          <div className="empty-state-box">
            <Loader2 size={24} className="spin accent-icon" />
            <span>Searching LRCLIB...</span>
          </div>
        ) : lyrics?.synced ? (
          <div className="synced-lyrics-list">
            {lyrics.synced.map((line, idx) => {
              const isActive = idx === activeIndex;
              const isPast = idx < activeIndex;
              return (
                <button
                  key={`${line.timeMs}_${idx}`}
                  ref={isActive ? activeLineRef : undefined}
                  type="button"
                  onClick={() => seekToMs(line.timeMs)}
                  className={`lyric-line ${isActive ? 'active' : ''} ${isPast ? 'past' : ''}`}
                >
                  {line.text}
                </button>
              );
            })}
          </div>
        ) : lyrics?.plain ? (
          <pre className="plain-lyrics">{lyrics.plain}</pre>
        ) : (
          <div className="empty-state-box">No lyrics found for this track.</div>
        )}
      </div>
    </aside>
  );
};
