import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Heart,
  ListMusic,
  ListPlus,
  Loader2,
  Mic2,
  Moon,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Snowflake,
  Trash2,
  X,
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { getTrackLyrics, TrackLyrics } from '../services/lyricsService';
import { formatMs } from '../utils/format';
import { SongArtwork } from './SongArtwork';
import { TrackMenuModal } from './TrackMenuModal';

function formatSleepCountdown(totalSec: number): string {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export const NowPlayingSheet: React.FC = () => {
  const {
    isNowPlayingOpen,
    setNowPlayingOpen,
    nowPlayingPanel,
    setNowPlayingPanel,
    playback,
    christmasTheme,
    seekStep,
    togglePlayPause,
    playTrack,
    playNext,
    playPrevious,
    seekToMs,
    quickSeek,
    toggleLoop,
    isLiked,
    toggleLike,
    removeFromQueue,
    clearQueue,
    sleepTimerMode,
    sleepTimerRemainingSec,
    setSleepTimerMinutes,
    setSleepTimerEndOfTrack,
    cancelSleepTimer,
  } = usePlayer();

  const { currentTrack, isPlaying, isLoading, positionMs, durationMs, queue, queueIndex, loopMode } =
    playback;

  const [lyrics, setLyrics] = useState<TrackLyrics | null>(null);
  const [loadingLyrics, setLoadingLyrics] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isSleepOpen, setIsSleepOpen] = useState(false);
  const [customSleepMin, setCustomSleepMin] = useState('');
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!currentTrack) {
      setLyrics(null);
      return;
    }
    let cancelled = false;
    setLoadingLyrics(true);
    setLyrics(null);

    getTrackLyrics(currentTrack.artist, currentTrack.title, currentTrack.durationSec)
      .then((res) => {
        if (!cancelled) setLyrics(res);
      })
      .finally(() => {
        if (!cancelled) setLoadingLyrics(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentTrack?.videoId, currentTrack?.artist, currentTrack?.title, currentTrack?.durationSec]);

  const activeLyricIndex = useMemo(() => {
    if (!lyrics?.synced || lyrics.synced.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.synced.length; i++) {
      if (lyrics.synced[i].timeMs <= positionMs + 220) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics?.synced, positionMs]);

  useEffect(() => {
    if (isNowPlayingOpen && nowPlayingPanel === 'lyrics' && activeLineRef.current) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      activeLineRef.current.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  }, [isNowPlayingOpen, nowPlayingPanel, activeLyricIndex]);

  useEffect(() => {
    if (!isNowPlayingOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isSleepOpen) setIsSleepOpen(false);
        else setNowPlayingOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isNowPlayingOpen, isSleepOpen, setNowPlayingOpen]);

  if (!isNowPlayingOpen || !currentTrack) return null;

  const safeDur = Math.max(durationMs, 1000);
  const progressPct = Math.min(100, Math.max(0, (positionMs / safeDur) * 100));
  const liked = isLiked(currentTrack.videoId);
  const safeQueueIndex = Math.max(0, queueIndex || 0);
  const upNextTracks = queue.slice(safeQueueIndex + 1);

  const handleCustomSleepSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(customSleepMin.trim(), 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setSleepTimerMinutes(parsed);
    setCustomSleepMin('');
    setIsSleepOpen(false);
  };

  return (
    <div className="now-playing-overlay" role="dialog" aria-modal="true" aria-label="Now Playing">
      <div className="now-playing-sheet">
        <div className="np-header">
          <button
            type="button"
            className="np-header-icon"
            onClick={() => setNowPlayingOpen(false)}
            aria-label="Collapse now playing"
          >
            <ChevronDown size={26} />
          </button>

          <div className="np-header-center">
            <div className="np-grabber" />
            <div className="np-overline-row">
              {christmasTheme && <Snowflake size={10} className="gold-icon" />}
              <span className="np-overline">PLAYING NOW</span>
              {christmasTheme && <Snowflake size={10} className="gold-icon" />}
            </div>
            <div className="np-source">{isLoading ? 'Loading audio...' : 'Studio Audio'}</div>
          </div>

          <div className="np-header-right">
            <button
              type="button"
              className={`np-header-icon ${nowPlayingPanel === 'lyrics' ? 'active' : ''}`}
              onClick={() =>
                setNowPlayingPanel(nowPlayingPanel === 'lyrics' ? 'art' : 'lyrics')
              }
              aria-label="Toggle lyrics"
            >
              <Mic2 size={20} />
            </button>
            <button
              type="button"
              className="np-header-icon"
              onClick={() => setMenuOpen(true)}
              aria-label="Add to playlist"
            >
              <ListPlus size={22} className="np-accent-icon" />
            </button>
          </div>
        </div>

        {/* Main Showcase */}
        <div className="np-showcase">
          {nowPlayingPanel === 'queue' ? (
            <div className="np-panel-box">
              <div className="np-panel-header">
                <span className="np-panel-title">Up Next ({upNextTracks.length})</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {upNextTracks.length > 0 && (
                    <button type="button" className="np-chip-btn" onClick={clearQueue}>
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setNowPlayingPanel('art')}
                    aria-label="Back to artwork"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>
              {upNextTracks.length === 0 ? (
                <div className="np-panel-empty">
                  <ListMusic size={34} />
                  <div className="np-panel-empty-title">Queue is empty</div>
                  <div className="np-panel-empty-sub">
                    Swipe right on discovery cards or tap + on any track to queue next.
                  </div>
                </div>
              ) : (
                <div className="np-queue-scroll">
                  {upNextTracks.map((t, idx) => {
                    const actualIdx = safeQueueIndex + 1 + idx;
                    return (
                      <div key={`${t.videoId}_${idx}`} className="np-queue-row">
                        <button
                          type="button"
                          className="np-queue-main"
                          onClick={() => void playTrack(t, queue, actualIdx)}
                        >
                          <SongArtwork uri={t.artworkUrl} alt={t.title} size={42} radius={8} />
                          <div className="min-w-0" style={{ flex: 1, textAlign: 'left' }}>
                            <div className="truncate font-semibold">{t.title}</div>
                            <div className="truncate text-sub">{t.artist}</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => removeFromQueue(actualIdx)}
                          aria-label="Remove from queue"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : nowPlayingPanel === 'lyrics' ? (
            <div className="np-panel-box np-lyrics-panel">
              {loadingLyrics ? (
                <div className="np-panel-empty">
                  <Loader2 size={28} className="spin np-accent-icon" />
                  <div className="np-panel-empty-sub">Fetching synced lyrics...</div>
                </div>
              ) : lyrics?.synced && lyrics.synced.length > 0 ? (
                <div className="np-lyrics-scroll">
                  {lyrics.synced.map((line, idx) => {
                    const isActive = idx === activeLyricIndex;
                    return (
                      <button
                        key={`${line.timeMs}_${idx}`}
                        ref={isActive ? activeLineRef : undefined}
                        type="button"
                        onClick={() => seekToMs(line.timeMs)}
                        className={`np-lyric-line ${isActive ? 'active' : ''}`}
                      >
                        {line.text}
                      </button>
                    );
                  })}
                </div>
              ) : lyrics?.plain ? (
                <div className="np-lyrics-scroll">
                  <pre className="plain-lyrics">{lyrics.plain}</pre>
                </div>
              ) : (
                <div className="np-panel-empty">
                  <Mic2 size={34} />
                  <div className="np-panel-empty-title">No Lyrics Found</div>
                  <div className="np-panel-empty-sub">
                    Lyrics for "{currentTrack.title}" are not cataloged yet.
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="np-artwork-wrap">
              <div className="np-ambient-glow" />
              <SongArtwork
                uri={currentTrack.artworkUrl}
                alt={currentTrack.title}
                size={292}
                radius={20}
                className="np-hero-artwork"
              />
            </div>
          )}
        </div>

        <div className="np-info-row">
          <div className="min-w-0" style={{ flex: 1 }}>
            <div className="np-track-title truncate">{currentTrack.title}</div>
            <div className="np-track-artist truncate">{currentTrack.artist}</div>
          </div>
          <button
            type="button"
            className={`np-circle-btn ${liked ? 'active' : ''}`}
            onClick={() => toggleLike(currentTrack)}
            aria-label={liked ? 'Unlike track' : 'Like track'}
          >
            <Heart size={20} fill={liked ? 'currentColor' : 'none'} />
          </button>
        </div>

        <div className="np-scrubber">
          <input
            type="range"
            className="vibe-range np-range"
            min={0}
            max={safeDur}
            value={Math.min(positionMs, safeDur)}
            onChange={(e) => seekToMs(Number(e.target.value))}
            style={{
              background: `linear-gradient(to right, var(--np-progress) ${progressPct}%, var(--border) ${progressPct}%)`,
            }}
            aria-label="Seek track position"
          />
          <div className="np-timestamps">
            <span>{formatMs(positionMs)}</span>
            <span>{formatMs(durationMs)}</span>
          </div>
        </div>

        {/* Symmetrical 5-button Transport Controls: -Xs | Prev | Play/Pause | Next | +Xs */}
        <div className="np-controls">
          <button
            type="button"
            className="np-jump-btn"
            onClick={() => quickSeek('backward')}
            aria-label={`Rewind ${seekStep} seconds`}
          >
            <RotateCcw size={20} />
            <span>-{seekStep}s</span>
          </button>

          <button
            type="button"
            className="np-nav-btn"
            onClick={() => void playPrevious()}
            aria-label="Previous track"
          >
            <SkipBack size={28} fill="currentColor" />
          </button>

          <button
            type="button"
            className="np-play-btn"
            onClick={() => void togglePlayPause()}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isLoading ? (
              <Loader2 size={28} className="spin" />
            ) : isPlaying ? (
              <Pause size={30} fill="currentColor" />
            ) : (
              <Play size={30} fill="currentColor" style={{ marginLeft: 3 }} />
            )}
          </button>

          <button
            type="button"
            className="np-nav-btn"
            onClick={() => void playNext()}
            aria-label="Next track"
          >
            <SkipForward size={28} fill="currentColor" />
          </button>

          <button
            type="button"
            className="np-jump-btn"
            onClick={() => quickSeek('forward')}
            aria-label={`Forward ${seekStep} seconds`}
          >
            <RotateCw size={20} />
            <span>+{seekStep}s</span>
          </button>
        </div>

        {/* Bottom Utility Pills: Sleep Timer | Loop | Queue (matches Android NowPlayingSheet) */}
        <div className="np-utility-row">
          <button
            type="button"
            className={`np-utility-pill ${sleepTimerMode !== 'off' ? 'active' : ''}`}
            onClick={() => setIsSleepOpen(true)}
          >
            <Moon size={15} />
            <span>
              {sleepTimerMode === 'countdown'
                ? formatSleepCountdown(sleepTimerRemainingSec)
                : sleepTimerMode === 'end_of_track'
                  ? 'Track End'
                  : 'Sleep'}
            </span>
          </button>

          <button
            type="button"
            className={`np-utility-pill ${loopMode ? 'active' : ''}`}
            onClick={toggleLoop}
          >
            <Repeat size={15} />
            <span>Loop</span>
          </button>

          <button
            type="button"
            className={`np-utility-pill ${nowPlayingPanel === 'queue' ? 'active' : ''}`}
            onClick={() =>
              setNowPlayingPanel(nowPlayingPanel === 'queue' ? 'art' : 'queue')
            }
          >
            <ListMusic size={15} />
            <span>Queue ({upNextTracks.length})</span>
          </button>
        </div>
      </div>

      {/* Sleep Timer Overlay */}
      {isSleepOpen && (
        <div className="modal-backdrop" onClick={() => setIsSleepOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Moon size={18} className="accent-icon" />
                <h3>Sleep Timer</h3>
              </div>
              <button type="button" className="icon-btn" onClick={() => setIsSleepOpen(false)}>
                <X size={18} />
              </button>
            </div>

            {sleepTimerMode !== 'off' && (
              <div className="settings-row-between">
                <span className="accent-icon" style={{ fontWeight: 700, fontSize: 13 }}>
                  {sleepTimerMode === 'countdown'
                    ? `Pausing in ${formatSleepCountdown(sleepTimerRemainingSec)}`
                    : 'Pausing at end of current track'}
                </span>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => {
                    cancelSleepTimer();
                    setIsSleepOpen(false);
                  }}
                >
                  Off
                </button>
              </div>
            )}

            <div className="sleep-preset-grid">
              {[10, 15, 30, 45, 60].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  className="sleep-preset-btn"
                  onClick={() => {
                    setSleepTimerMinutes(mins);
                    setIsSleepOpen(false);
                  }}
                >
                  {mins} min
                </button>
              ))}
              <button
                type="button"
                className={`sleep-preset-btn ${sleepTimerMode === 'end_of_track' ? 'active' : ''}`}
                onClick={() => {
                  setSleepTimerEndOfTrack();
                  setIsSleepOpen(false);
                }}
              >
                End of track
              </button>
            </div>

            <form onSubmit={handleCustomSleepSubmit} style={{ display: 'flex', gap: 8 }}>
              <input
                type="number"
                min={1}
                max={480}
                className="vibe-input"
                placeholder="Custom minutes..."
                value={customSleepMin}
                onChange={(e) => setCustomSleepMin(e.target.value)}
              />
              <button type="submit" className="btn-primary btn-sm">
                Set
              </button>
            </form>
          </div>
        </div>
      )}

      {menuOpen && <TrackMenuModal track={currentTrack} onClose={() => setMenuOpen(false)} />}
    </div>
  );
};
