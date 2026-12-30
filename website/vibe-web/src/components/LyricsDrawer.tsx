import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Mic2, Navigation, X } from 'lucide-react';
import { usePlaybackProgress, usePlayer } from '../context/PlayerContext';
import { getTrackLyrics, LyricLine, TrackLyrics } from '../services/lyricsService';
import { Track } from '../types';
import { SongArtwork } from './SongArtwork';

interface LyricLinesListProps {
  lines: LyricLine[];
  activeIndex: number;
  activeLineRef: React.MutableRefObject<HTMLButtonElement | null>;
  onSelectLine: (timeMs: number) => void;
}

const MemoizedLyricLines = React.memo<LyricLinesListProps>(
  ({ lines, activeIndex, activeLineRef, onSelectLine }) => (
    <div className="vibe-lyrics-list">
      {lines.map((line, idx) => {
        const dist = activeIndex >= 0 ? Math.abs(idx - activeIndex) : -1;
        const isActive = idx === activeIndex;
        let proximityClass = '';
        if (isActive) proximityClass = 'active';
        else if (dist === 1) proximityClass = 'near';
        else if (dist === 2) proximityClass = 'mid';
        else if (activeIndex >= 0) proximityClass = idx < activeIndex ? 'past' : 'far';

        return (
          <button
            key={`${line.timeMs}_${idx}`}
            ref={isActive ? activeLineRef : undefined}
            type="button"
            onClick={() => onSelectLine(line.timeMs)}
            className={`vibe-lyric-line ${proximityClass}`}
          >
            {line.text}
          </button>
        );
      })}
    </div>
  )
);

const SyncedLyricsTimeline: React.FC<{
  lines: LyricLine[];
  isVisible: boolean;
  onSeek: (ms: number) => void;
}> = ({ lines, isVisible, onSeek }) => {
  const { positionMs } = usePlaybackProgress();
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const pauseTimerRef = useRef<number | null>(null);
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);

  const activeIndex = useMemo(() => {
    if (lines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].timeMs <= positionMs + 240) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lines, positionMs]);

  const scrollActiveIntoCenter = useCallback((instant = false) => {
    const container = scrollContainerRef.current;
    const lineEl = activeLineRef.current;
    if (!container || !lineEl) return;

    const reduced =
      instant || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const targetTop =
      lineEl.offsetTop - container.clientHeight / 2 + lineEl.offsetHeight / 2;

    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: reduced ? 'auto' : 'smooth',
    });
  }, []);

  const pauseAutoScrollTemporarily = useCallback(() => {
    setAutoScrollPaused(true);
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
    }
    pauseTimerRef.current = window.setTimeout(() => {
      pauseTimerRef.current = null;
      setAutoScrollPaused(false);
    }, 4000);
  }, []);

  const resumeAutoScroll = useCallback(() => {
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    setAutoScrollPaused(false);
    window.requestAnimationFrame(() => scrollActiveIntoCenter(false));
  }, [scrollActiveIntoCenter]);

  useEffect(() => {
    return () => {
      if (pauseTimerRef.current !== null) {
        window.clearTimeout(pauseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isVisible || autoScrollPaused || activeIndex < 0) return;
    scrollActiveIntoCenter(false);
  }, [activeIndex, isVisible, autoScrollPaused, scrollActiveIntoCenter]);

  const handleSelectLine = useCallback(
    (timeMs: number) => {
      if (pauseTimerRef.current !== null) {
        window.clearTimeout(pauseTimerRef.current);
        pauseTimerRef.current = null;
      }
      setAutoScrollPaused(false);
      onSeek(timeMs);
    },
    [onSeek]
  );

  return (
    <div className="vibe-lyrics-stage">
      <div
        ref={scrollContainerRef}
        className="vibe-lyrics-scroll custom-scrollbar"
        onWheel={pauseAutoScrollTemporarily}
        onTouchStart={pauseAutoScrollTemporarily}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.target === scrollContainerRef.current) {
            pauseAutoScrollTemporarily();
          }
        }}
      >
        <MemoizedLyricLines
          lines={lines}
          activeIndex={activeIndex}
          activeLineRef={activeLineRef}
          onSelectLine={handleSelectLine}
        />
      </div>

      {autoScrollPaused && activeIndex >= 0 && (
        <button
          type="button"
          className="lyrics-resync-pill"
          onClick={resumeAutoScroll}
          aria-label="Sync back to active lyric"
        >
          <Navigation size={12} />
          <span>Sync</span>
        </button>
      )}
    </div>
  );
};

export const LyricsContent: React.FC<{
  track: Track | null;
  isVisible: boolean;
  onSeek: (ms: number) => void;
  variant?: 'drawer' | 'sheet';
}> = ({ track, isVisible, onSeek, variant = 'sheet' }) => {
  const [lyrics, setLyrics] = useState<TrackLyrics | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isVisible || !track) {
      if (!track) setLyrics(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLyrics(null);

    getTrackLyrics(track.artist, track.title, track.durationSec)
      .then((res) => {
        if (!cancelled) setLyrics(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isVisible, track?.videoId, track?.artist, track?.title, track?.durationSec]);

  if (!track) {
    return (
      <div className="lyrics-empty-state">
        <div className="lyrics-empty-icon">
          <Mic2 size={26} />
        </div>
        <div className="lyrics-empty-title">No Track Playing</div>
        <div className="lyrics-empty-sub">Play any song to follow along with synced lyrics.</div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="lyrics-empty-state">
        <Loader2 size={26} className="spin accent-icon" />
        <div className="lyrics-empty-title">Finding Lyrics</div>
        <div className="lyrics-empty-sub">Matching timestamps for {track.title}...</div>
      </div>
    );
  }

  if (lyrics?.synced && lyrics.synced.length > 0) {
    return (
      <SyncedLyricsTimeline
        lines={lyrics.synced}
        isVisible={isVisible}
        onSeek={onSeek}
      />
    );
  }

  if (lyrics?.plain) {
    return (
      <div className={`vibe-lyrics-scroll custom-scrollbar plain-mode ${variant}`}>
        <pre className="vibe-plain-lyrics">{lyrics.plain}</pre>
      </div>
    );
  }

  return (
    <div className="lyrics-empty-state">
      <div className="lyrics-empty-icon">
        <Mic2 size={26} />
      </div>
      <div className="lyrics-empty-title">Lyrics Unavailable</div>
      <div className="lyrics-empty-sub">
        We couldn't find lyrics for "{track.title}" yet.
      </div>
    </div>
  );
};

export const LyricsDrawer: React.FC = () => {
  const { isLyricsOpen, setLyricsOpen, playback, seekToMs } = usePlayer();
  const { currentTrack } = playback;

  if (!isLyricsOpen) return null;

  return (
    <aside className="side-drawer" aria-label="Synced Lyrics">
      <div className="drawer-header">
        <div className="drawer-title-group">
          <Mic2 size={18} className="accent-icon" />
          <h3>Lyrics</h3>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setLyricsOpen(false)}
          aria-label="Close lyrics"
        >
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

      <div className="drawer-body lyrics-drawer-body">
        <LyricsContent
          track={currentTrack}
          isVisible={isLyricsOpen}
          onSeek={seekToMs}
          variant="drawer"
        />
      </div>
    </aside>
  );
};
