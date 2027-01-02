import React from 'react';
import {
  Heart,
  ListOrdered,
  Loader2,
  Maximize2,
  Mic2,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { usePlaybackProgress, usePlayer } from '../context/PlayerContext';
import { getActiveEvent } from '../utils/eventCycler';
import { formatMs } from '../utils/format';
import { SongArtwork } from './SongArtwork';

const MiniPillProgress: React.FC = () => {
  const { positionMs, durationMs } = usePlaybackProgress();
  const maxMs = Math.max(durationMs, 1);
  const progressPct = Math.min(100, Math.max(0, (positionMs / maxMs) * 100));

  return (
    <div className="mini-pill-progress-track" aria-hidden="true">
      <div
        className="mini-pill-progress-fill"
        style={{ transform: `scaleX(${Math.max(progressPct / 100, 0.01)})` }}
      />
    </div>
  );
};

const DesktopSeekRow: React.FC<{ disabled: boolean; onSeek: (ms: number) => void }> = ({
  disabled,
  onSeek,
}) => {
  const { positionMs, durationMs } = usePlaybackProgress();
  const maxMs = Math.max(durationMs, 1);
  const progressPct = Math.min(100, Math.max(0, (positionMs / maxMs) * 100));

  return (
    <div className="seek-row">
      <span className="time-label">{formatMs(positionMs)}</span>
      <div className="range-wrap">
        <input
          type="range"
          className="vibe-range"
          min={0}
          max={maxMs}
          value={Math.min(positionMs, maxMs)}
          disabled={disabled}
          onChange={(e) => onSeek(Number(e.target.value))}
          style={{
            background: `linear-gradient(to right, var(--np-progress) ${progressPct}%, var(--border) ${progressPct}%)`,
          }}
          aria-label="Seek track position"
        />
      </div>
      <span className="time-label">{formatMs(durationMs)}</span>
    </div>
  );
};

export const PlayerBar: React.FC = () => {
  const {
    playback,
    newYearTheme,
    togglePlayPause,
    playNext,
    playPrevious,
    seekToMs,
    setVolume,
    toggleLoop,
    isLiked,
    toggleLike,
    isLyricsOpen,
    setLyricsOpen,
    isQueueOpen,
    setQueueOpen,
    setNowPlayingOpen,
    setNowPlayingPanel,
  } = usePlayer();

  const { currentTrack, isPlaying, isLoading, volume, loopMode } = playback;
  const liked = currentTrack ? isLiked(currentTrack.videoId) : false;
  const activeEvent = getActiveEvent();

  return (
    <>
      {/* Mobile: Floating MiniPlayerPill */}
      {currentTrack && (
        <div className="mini-player-pill" role="region" aria-label="Mini Player">
          <button
            type="button"
            className="mini-pill-main"
            onClick={() => {
              setNowPlayingPanel('art');
              setNowPlayingOpen(true);
            }}
          >
            <SongArtwork uri={currentTrack.artworkUrl} alt={currentTrack.title} size={44} radius={9} />
            <div className="mini-pill-meta min-w-0">
              <div className="mini-pill-title truncate">{currentTrack.title}</div>
              <div className="mini-pill-sub">
                {newYearTheme && activeEvent.isFestive && <Sparkles size={10} className="gold-icon" />}
                <span className="truncate">
                  {isLoading ? 'Loading audio...' : currentTrack.artist}
                </span>
              </div>
            </div>
          </button>

          <div className="mini-pill-controls">
            <button
              type="button"
              className="mini-pill-play"
              onClick={() => void togglePlayPause()}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isLoading ? (
                <Loader2 size={18} className="spin" />
              ) : isPlaying ? (
                <Pause size={18} fill="currentColor" />
              ) : (
                <Play size={18} fill="currentColor" style={{ marginLeft: 1.5 }} />
              )}
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={() => void playNext()}
              aria-label="Skip to next track"
            >
              <SkipForward size={20} />
            </button>
          </div>

          <MiniPillProgress />
        </div>
      )}

      {/* Desktop: Persistent Bottom Player Bar */}
      <footer className="player-bar" aria-label="Audio Player">
        <div className="player-track-info">
          {currentTrack ? (
            <>
              <button
                type="button"
                className="player-expand-trigger"
                onClick={() => {
                  setNowPlayingPanel('art');
                  setNowPlayingOpen(true);
                }}
                title="Open Now Playing"
              >
                <SongArtwork uri={currentTrack.artworkUrl} alt={currentTrack.title} size={48} radius={9} />
                <div className="player-meta min-w-0">
                  <div className="player-title truncate">{currentTrack.title}</div>
                  <div className="player-artist truncate">
                    {isLoading ? 'Loading audio...' : currentTrack.artist}
                  </div>
                </div>
              </button>
              <button
                type="button"
                className={`icon-btn like-btn ${liked ? 'liked' : ''}`}
                onClick={() => toggleLike(currentTrack)}
                aria-label={liked ? 'Unlike track' : 'Like track'}
              >
                <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
              </button>
            </>
          ) : (
            <div className="player-empty">Pick a track to start listening</div>
          )}
        </div>

        <div className="player-center">
          <div className="player-controls">
            <button
              type="button"
              className={`icon-btn loop-btn ${loopMode ? 'active' : ''}`}
              onClick={toggleLoop}
              title="Toggle Loop"
              aria-label="Toggle Loop"
            >
              <Repeat size={16} />
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={() => void playPrevious()}
              disabled={!currentTrack}
              aria-label="Previous track"
            >
              <SkipBack size={20} fill="currentColor" />
            </button>

            <button
              type="button"
              className="play-circle-btn"
              onClick={() => void togglePlayPause()}
              disabled={!currentTrack}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isLoading ? (
                <Loader2 size={20} className="spin" />
              ) : isPlaying ? (
                <Pause size={20} fill="currentColor" />
              ) : (
                <Play size={20} fill="currentColor" style={{ marginLeft: 2 }} />
              )}
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={() => void playNext()}
              disabled={!currentTrack}
              aria-label="Next track"
            >
              <SkipForward size={20} fill="currentColor" />
            </button>
          </div>

          <DesktopSeekRow disabled={!currentTrack} onSeek={seekToMs} />
        </div>

        <div className="player-right">
          <button
            type="button"
            className={`icon-btn ${isLyricsOpen ? 'active' : ''}`}
            onClick={() => {
              setQueueOpen(false);
              setLyricsOpen(!isLyricsOpen);
            }}
            title="Synced Lyrics"
            aria-label="Synced Lyrics"
          >
            <Mic2 size={18} />
          </button>

          <button
            type="button"
            className={`icon-btn ${isQueueOpen ? 'active' : ''}`}
            onClick={() => {
              setLyricsOpen(false);
              setQueueOpen(!isQueueOpen);
            }}
            title="Up Next Queue"
            aria-label="Up Next Queue"
          >
            <ListOrdered size={18} />
          </button>

          <div className="volume-wrap">
            <button
              type="button"
              className="icon-btn"
              onClick={() => setVolume(volume > 0 ? 0 : 0.85)}
              aria-label={volume === 0 ? 'Unmute' : 'Mute'}
            >
              {volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <input
              type="range"
              className="vibe-range volume-slider"
              min={0}
              max={1}
              step={0.02}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              style={{
                background: `linear-gradient(to right, var(--accent) ${volume * 100}%, var(--border) ${volume * 100}%)`,
              }}
              aria-label="Volume"
            />
          </div>

          {currentTrack && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setNowPlayingPanel('art');
                setNowPlayingOpen(true);
              }}
              title="Expand Now Playing"
              aria-label="Expand Now Playing"
            >
              <Maximize2 size={16} />
            </button>
          )}
        </div>
      </footer>
    </>
  );
};
