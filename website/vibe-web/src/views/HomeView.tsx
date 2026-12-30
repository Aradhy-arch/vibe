import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Heart,
  ListMusic,
  ListPlus,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search as SearchIcon,
  Settings as SettingsIcon,
  Sparkles,
  X,
} from 'lucide-react';
import { SongArtwork } from '../components/SongArtwork';
import { SwipeableRecommendCard } from '../components/SwipeableRecommendCard';
import { TrackMenuModal } from '../components/TrackMenuModal';
import { VibeLogo } from '../components/VibeLogo';
import { usePlayer } from '../context/PlayerContext';
import { audioEngine } from '../services/audioEngine';
import { BUILTIN_CRATE_DISCOVERIES, getRecommendations } from '../services/streamService';
import { Track } from '../types';
import { getRotatingGreeting } from '../utils/greetings';

type HomeFilter = 'all' | 'discover' | 'queue';

export const HomeView: React.FC = () => {
  const {
    displayName,
    recentTracks,
    playback,
    newYearTheme,
    toggleNewYearTheme,
    playTrack,
    addToQueue,
    removeFromQueue,
    reorderQueue,
    clearQueue,
    toggleLike,
    recordSwipe,
    undoSwipeDismiss,
    setActiveTab,
    setSettingsOpen,
    showToast,
  } = usePlayer();

  const [activeFilter, setActiveFilter] = useState<HomeFilter>('all');
  const [recommendations, setRecommendations] = useState<Track[]>([]);
  const [isLoadingRecs, setIsLoadingRecs] = useState(true);
  const [likedThisSession, setLikedThisSession] = useState<Track[]>([]);
  const [menuTrack, setMenuTrack] = useState<Track | null>(null);
  const [greetingSeed, setGreetingSeed] = useState<number>(0);

  const previewTimerRef = useRef<number | null>(null);
  const currentTrackIdRef = useRef<string | undefined>(playback.currentTrack?.videoId);
  currentTrackIdRef.current = playback.currentTrack?.videoId;

  useEffect(() => {
    return () => {
      if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
    };
  }, []);

  const loadRecommendations = useCallback(async (forceReset = false) => {
    setIsLoadingRecs(true);
    try {
      const recs = await getRecommendations(currentTrackIdRef.current);
      const next = recs.length > 0 ? recs : [...BUILTIN_CRATE_DISCOVERIES];
      setRecommendations((prev) => {
        if (forceReset || prev.length === 0) return next;
        const existing = new Set(prev.map((t) => t.videoId));
        return [...prev, ...next.filter((t) => !existing.has(t.videoId))];
      });
    } finally {
      setIsLoadingRecs(false);
    }
  }, []);

  useEffect(() => {
    void loadRecommendations(true);
  }, [loadRecommendations]);

  const greeting = useMemo(
    () => getRotatingGreeting(displayName, greetingSeed, newYearTheme),
    [displayName, greetingSeed, newYearTheme]
  );

  const safeQueueIndex = Math.max(0, playback.queueIndex || 0);
  const upNextTracks = playback.queue.slice(safeQueueIndex + 1);

  const topCard = recommendations[0] || null;
  const shelfTracks =
    recommendations.length > 3 ? recommendations.slice(3, 15) : BUILTIN_CRATE_DISCOVERIES.slice(0, 10);

  const prefetchIfLow = useCallback(
    (remaining: Track[]) => {
      if (remaining.length <= 3) {
        void loadRecommendations(false);
      }
    },
    [loadRecommendations]
  );

  const handleSwipeLeftDismiss = useCallback(
    (track: Track) => {
      setRecommendations((prev) => {
        const next = prev.filter((t) => t.videoId !== track.videoId);
        prefetchIfLow(next);
        return next;
      });
      recordSwipe(track, false, true);
      showToast(`Skipped "${track.title}"`, 'Undo', () => {
        undoSwipeDismiss(track.videoId);
        setRecommendations((prev) => [track, ...prev]);
      });
    },
    [prefetchIfLow, recordSwipe, showToast, undoSwipeDismiss]
  );

  const handleSwipeRightQueue = useCallback(
    (track: Track) => {
      const restoreIdx = safeQueueIndex + 1;
      addToQueue(track);
      setRecommendations((prev) => {
        const next = prev.filter((t) => t.videoId !== track.videoId);
        prefetchIfLow(next);
        return next;
      });
      recordSwipe(track, true, false);
      showToast(`Added "${track.title}" to Up Next`, 'Undo', () => {
        removeFromQueue(restoreIdx);
        setRecommendations((prev) => [track, ...prev]);
      });
    },
    [addToQueue, prefetchIfLow, recordSwipe, removeFromQueue, safeQueueIndex, showToast]
  );

  const handleSwipeRightLike = useCallback(
    (track: Track) => {
      setRecommendations((prev) => {
        const next = prev.filter((t) => t.videoId !== track.videoId);
        prefetchIfLow(next);
        return next;
      });
      setLikedThisSession((prev) =>
        prev.some((t) => t.videoId === track.videoId) ? prev : [track, ...prev]
      );
      toggleLike(track, true);
      recordSwipe(track, true, false);
      showToast(`Liked "${track.title}"`, 'Undo', () => {
        toggleLike(track, true);
        setLikedThisSession((prev) => prev.filter((t) => t.videoId !== track.videoId));
        setRecommendations((prev) => [track, ...prev]);
      });
    },
    [prefetchIfLow, recordSwipe, showToast, toggleLike]
  );

  const handlePreview10s = useCallback(
    (track: Track) => {
      if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
      void playTrack(track, [track], 0);
      showToast(`10s preview: "${track.title}"`);
      previewTimerRef.current = window.setTimeout(() => {
        if (currentTrackIdRef.current === track.videoId) {
          audioEngine.pause();
        }
      }, 10000);
    },
    [playTrack, showToast]
  );

  return (
    <div className="home-view">
      {/* Atmospheric Hero Gradient Header */}
      <header className="home-hero-gradient">
        <div className="home-header-row">
          <div className="min-w-0" style={{ flex: 1 }}>
            <div className="brand-badge">
              <VibeLogo size={17} />
              <span className="brand-badge-text">vibe</span>
              {newYearTheme && (
                <>
                  <span className="ny-year-pill">2027</span>
                  <Sparkles size={11} className="accent-icon" />
                </>
              )}
            </div>
            <h1 className="vibe-hero-title">{greeting}</h1>
          </div>

          <div className="home-header-actions">
            <button
              type="button"
              className={`icon-circle ${newYearTheme ? 'active-ny' : ''}`}
              onClick={toggleNewYearTheme}
              title={newYearTheme ? 'Switch to Classic Mocha' : 'Enable New Year 2027 Theme'}
              aria-label="Toggle New Year 2027 Theme"
            >
              <Sparkles size={18} />
            </button>

            <button
              type="button"
              className="icon-circle"
              onClick={() => setActiveTab('search')}
              aria-label="Search music"
            >
              <SearchIcon size={18} />
            </button>

            <button
              type="button"
              className="icon-circle"
              onClick={() => setSettingsOpen(true)}
              aria-label="Settings"
            >
              <SettingsIcon size={18} />
            </button>
          </div>
        </div>

        {/* Quick Filter Chips */}
        <div className="home-chip-row">
          {(['all', 'discover', 'queue'] as HomeFilter[]).map((tab) => {
            const active = activeFilter === tab;
            const label =
              tab === 'all'
                ? 'All'
                : tab === 'discover'
                  ? 'Crate Digging'
                  : `Up Next (${upNextTracks.length})`;
            return (
              <button
                key={tab}
                type="button"
                className={`home-filter-chip ${active ? 'active' : ''}`}
                onClick={() => setActiveFilter(tab)}
              >
                {label}
              </button>
            );
          })}
        </div>
      </header>

      <div className="home-sections">
        {/* 1. Spotify/Vibe 2-Column Jump Back In Grid */}
        {activeFilter === 'all' && recentTracks.length > 0 && (
          <section className="vibe-section">
            <div className="jump-back-grid">
              {recentTracks.slice(0, 6).map((item, idx) => {
                const isPlayingThis = playback.currentTrack?.videoId === item.videoId;
                return (
                  <button
                    key={`${item.videoId}_${idx}`}
                    type="button"
                    className={`quick-tile ${isPlayingThis ? 'active' : ''}`}
                    onClick={() => void playTrack(item, recentTracks, idx)}
                  >
                    <SongArtwork uri={item.artworkUrl} alt={item.title} size={54} radius={0} />
                    <span className="quick-tile-title truncate-2">{item.title}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 2. Up Next Queue Shelf */}
        {(activeFilter === 'all' || activeFilter === 'queue') && upNextTracks.length > 0 && (
          <section className="vibe-section">
            <div className="vibe-section-header">
              <div className="vibe-section-title-row">
                <ListMusic size={17} className="accent-icon" />
                <h2>Up Next ({upNextTracks.length})</h2>
              </div>
              <button type="button" className="clear-queue-btn" onClick={clearQueue}>
                Clear
              </button>
            </div>

            <div className="up-next-list">
              {upNextTracks.map((track, idx) => {
                const actualIdx = safeQueueIndex + 1 + idx;
                return (
                  <div key={`${track.videoId}_${idx}`} className="up-next-row">
                    <button
                      type="button"
                      className="up-next-main"
                      onClick={() => void playTrack(track, playback.queue, actualIdx)}
                    >
                      <SongArtwork uri={track.artworkUrl} alt={track.title} size={46} radius={8} />
                      <div className="min-w-0" style={{ flex: 1, textAlign: 'left' }}>
                        <div className="up-next-title truncate">{track.title}</div>
                        <div className="up-next-artist truncate">{track.artist}</div>
                      </div>
                    </button>

                    <div className="up-next-actions">
                      {idx > 0 && (
                        <button
                          type="button"
                          className="reorder-btn"
                          onClick={() => reorderQueue(actualIdx, actualIdx - 1)}
                          aria-label="Move up"
                        >
                          <ChevronUp size={16} />
                        </button>
                      )}
                      {idx < upNextTracks.length - 1 && (
                        <button
                          type="button"
                          className="reorder-btn"
                          onClick={() => reorderQueue(actualIdx, actualIdx + 1)}
                          aria-label="Move down"
                        >
                          <ChevronDown size={16} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="reorder-btn"
                        onClick={() => removeFromQueue(actualIdx)}
                        aria-label="Remove from queue"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {activeFilter === 'queue' && upNextTracks.length === 0 && (
          <section className="vibe-section">
            <div className="vibe-empty-card">
              <ListMusic size={34} className="muted-icon" />
              <div className="vibe-empty-text">Your queue is empty right now.</div>
            </div>
          </section>
        )}

        {/* 3. Discover For You Interactive Swipeable Card Stack */}
        {(activeFilter === 'all' || activeFilter === 'discover') && (
          <section className="vibe-section">
            <div className="vibe-section-header">
              <div className="vibe-section-title-row">
                <Sparkles size={16} className="accent-icon" />
                <h2>{newYearTheme ? '2027 Midnight Vibes' : 'Discover For You'}</h2>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setGreetingSeed((s) => s + 1);
                  void loadRecommendations(true);
                }}
                title="Refresh Crate"
                aria-label="Refresh Crate"
              >
                <RefreshCw size={16} className={isLoadingRecs ? 'spin' : ''} />
              </button>
            </div>

            {isLoadingRecs && recommendations.length === 0 ? (
              <div className="vibe-empty-card">
                <Loader2 size={28} className="spin accent-icon" />
              </div>
            ) : !topCard ? (
              <div className="vibe-empty-card">
                <div className="vibe-empty-text">
                  {newYearTheme
                    ? "You've spun through the 2027 midnight crate!"
                    : "You've explored the current crate!"}
                </div>
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  onClick={() => void loadRecommendations(true)}
                >
                  Refresh Crate
                </button>
              </div>
            ) : (
              <div className="discover-layout">
                <div className="crate-stack-wrap">
                  <div className="crate-stack-container">
                    {recommendations.slice(0, 3).map((track, index) => (
                      <div
                        key={track.videoId}
                        className="crate-card-layer"
                        style={{
                          zIndex: 10 - index,
                          pointerEvents: index === 0 ? 'auto' : 'none',
                          transform: `scale(${1 - index * 0.04}) translateY(${index * 10}px)`,
                          opacity: 1 - index * 0.16,
                        }}
                      >
                        <SwipeableRecommendCard
                          track={track}
                          isTopCard={index === 0}
                          swipeRightMode={activeFilter === 'discover' ? 'like' : 'queue'}
                          onSwipeLeft={handleSwipeLeftDismiss}
                          onSwipeRight={
                            activeFilter === 'discover'
                              ? handleSwipeRightLike
                              : handleSwipeRightQueue
                          }
                          onTap={(t) => void playTrack(t, [t], 0)}
                        />
                      </div>
                    ))}
                  </div>

                  {activeFilter === 'discover' ? (
                    <div className="crate-bottom-section">
                      <div className="crate-action-row">
                        <button
                          type="button"
                          className="crate-btn skip"
                          onClick={() => handleSwipeLeftDismiss(topCard)}
                        >
                          <X size={16} />
                          <span>Skip</span>
                        </button>
                        <button
                          type="button"
                          className="crate-btn"
                          onClick={() => handlePreview10s(topCard)}
                        >
                          <Play size={15} fill="currentColor" />
                          <span>Preview 10s</span>
                        </button>
                        <button
                          type="button"
                          className="crate-btn like"
                          onClick={() => handleSwipeRightLike(topCard)}
                        >
                          <Heart size={15} fill="currentColor" />
                          <span>I Like This</span>
                        </button>
                      </div>

                      <div className="insight-pill">
                        <Sparkles size={13} className="accent-icon" />
                        <span className="truncate">
                          {topCard.isExploratory
                            ? newYearTheme
                              ? 'Midnight explore • Broadens your 2027 taste'
                              : 'Explore pick • Broadens your taste profile'
                            : topCard.genre
                              ? `${newYearTheme ? '2027 party mix' : 'Picked for you'} • Matches your ${topCard.genre} taste`
                              : newYearTheme
                                ? '2027 Midnight crate • Party & after-hours picks'
                                : 'Picked for you • Based on your listening & likes'}
                        </span>
                      </div>

                      <div className="liked-session-card">
                        <div className="liked-session-title">
                          Liked This Session ({likedThisSession.length})
                        </div>
                        {likedThisSession.length > 0 ? (
                          <div className="liked-chips-strip">
                            {likedThisSession.map((item) => (
                              <span key={item.videoId} className="liked-chip">
                                <Heart size={11} className="accent-icon" fill="currentColor" />
                                <span className="truncate">{item.title}</span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div className="liked-empty-hint">
                            Swipe right or tap I Like This to train future crate picks.
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="deck-action-bar">
                      <button
                        type="button"
                        className="deck-circle skip"
                        onClick={() => handleSwipeLeftDismiss(topCard)}
                        title="Skip"
                        aria-label="Skip track"
                      >
                        <X size={20} />
                      </button>

                      <button
                        type="button"
                        className="deck-circle"
                        onClick={() => setMenuTrack(topCard)}
                        title="Add to playlist"
                        aria-label="Add to playlist"
                      >
                        <ListPlus size={19} />
                      </button>

                      <button
                        type="button"
                        className="deck-play-pill"
                        onClick={() => void playTrack(topCard, recommendations, 0)}
                      >
                        <Play size={16} fill="currentColor" />
                        <span>Play Now</span>
                      </button>

                      <button
                        type="button"
                        className="deck-circle queue"
                        onClick={() => handleSwipeRightQueue(topCard)}
                        title="Add to queue"
                        aria-label="Add to queue"
                      >
                        <Plus size={20} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        {/* 4. Fresh Picks Horizontal Album Shelf */}
        {activeFilter === 'all' && shelfTracks.length > 0 && (
          <section className="vibe-section">
            <div className="vibe-section-header">
              <h2>Fresh Picks</h2>
            </div>
            <div className="shelf-strip custom-scrollbar">
              {shelfTracks.map((track, idx) => (
                <div key={`${track.videoId}_${idx}`} className="shelf-card">
                  <button
                    type="button"
                    className="shelf-card-btn"
                    onClick={() => void playTrack(track, shelfTracks, idx)}
                  >
                    <SongArtwork uri={track.artworkUrl} alt={track.title} size={136} radius={12} />
                    <div className="shelf-title truncate">{track.title}</div>
                    <div className="shelf-artist truncate">{track.artist}</div>
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      <TrackMenuModal track={menuTrack} onClose={() => setMenuTrack(null)} />
    </div>
  );
};
