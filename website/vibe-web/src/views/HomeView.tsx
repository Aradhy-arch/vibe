import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Heart,
  ListMusic,
  ListPlus,
  Loader2,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Search as SearchIcon,
  Settings as SettingsIcon,
  Sparkles,
  X,
} from 'lucide-react';
import { DownloadsBadge, LikedSongsBadge } from '../components/CollectionBadges';
import { DraggableQueueList } from '../components/DraggableQueueList';
import { LiveDateTime } from '../components/LiveDateTime';
import { PlaylistCollage } from '../components/PlaylistCollage';
import { SongArtwork } from '../components/SongArtwork';
import { SwipeableRecommendCard } from '../components/SwipeableRecommendCard';
import { TrackMenuModal } from '../components/TrackMenuModal';
import { VibeLogo } from '../components/VibeLogo';
import { usePlayer } from '../context/PlayerContext';
import { audioEngine } from '../services/audioEngine';
import {
  loadCachedRecommendations,
  saveCachedRecommendations,
} from '../services/storage';
import { BUILTIN_CRATE_DISCOVERIES, getRecommendations } from '../services/streamService';
import {
  DOWNLOADS_PLAYLIST_ID,
  LIKED_PLAYLIST_ID,
  Track,
} from '../types';
import { getActiveEvent } from '../utils/eventCycler';
import { getRotatingGreeting } from '../utils/greetings';

type HomeFilter = 'all' | 'discover' | 'queue';

export const HomeView: React.FC = () => {
  const {
    displayName,
    recentTracks,
    playlists,
    pinnedPlaylistIds,
    likedTracks,
    downloadedTracks,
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
    openPlaylist,
    setActiveTab,
    setSettingsOpen,
    showToast,
  } = usePlayer();

  const [activeFilter, setActiveFilter] = useState<HomeFilter>('all');
  const [recommendations, setRecommendations] = useState<Track[]>(() =>
    loadCachedRecommendations()
  );
  const [isLoadingRecs, setIsLoadingRecs] = useState<boolean>(
    () => loadCachedRecommendations().length === 0
  );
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
    setIsLoadingRecs((prev) => (forceReset ? true : prev));
    try {
      const recs = await getRecommendations(currentTrackIdRef.current);
      const next = recs.length > 0 ? recs : [...BUILTIN_CRATE_DISCOVERIES];
      setRecommendations((prev) => {
        const merged =
          forceReset || prev.length === 0
            ? next
            : [...prev, ...next.filter((t) => !prev.some((p) => p.videoId === t.videoId))];
        saveCachedRecommendations(merged);
        return merged;
      });
    } finally {
      setIsLoadingRecs(false);
    }
  }, []);

  useEffect(() => {
    void loadRecommendations(false);
  }, [loadRecommendations]);

  const activeEvent = useMemo(() => getActiveEvent(), []);
  const greeting = useMemo(
    () => getRotatingGreeting(displayName, greetingSeed),
    [displayName, greetingSeed]
  );

  const pinnedPlaylists = useMemo(() => {
    const pinnedSet = new Set(pinnedPlaylistIds);
    return playlists.filter(
      (pl) =>
        pl.id !== LIKED_PLAYLIST_ID &&
        pl.id !== DOWNLOADS_PLAYLIST_ID &&
        pinnedSet.has(pl.id)
    );
  }, [playlists, pinnedPlaylistIds]);

  const safeQueueIndex = Math.max(0, playback.queueIndex || 0);
  const upNextTracks = playback.queue.slice(safeQueueIndex + 1);

  const topCard = recommendations[0] || null;
  const shelfTracks =
    recommendations.length > 3
      ? recommendations.slice(3, 15)
      : BUILTIN_CRATE_DISCOVERIES.slice(0, 10);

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
              {activeEvent.badgeLabel && (
                <>
                  <span className="ny-year-pill">{activeEvent.badgeLabel}</span>
                  {newYearTheme && activeEvent.isFestive && <Sparkles size={11} className="gold-icon" />}
                </>
              )}
            </div>
            <h1 className="vibe-hero-title">{greeting}</h1>
            <LiveDateTime />
          </div>

          <div className="home-header-actions">
            {activeEvent.id !== 'default' && (
              <button
                type="button"
                className={`icon-circle ${newYearTheme ? 'active-ny' : ''}`}
                onClick={toggleNewYearTheme}
                title={newYearTheme ? 'Switch to Classic Mocha' : `Enable ${activeEvent.themeLabel}`}
                aria-label="Toggle Seasonal Theme Effects"
              >
                <Sparkles size={18} />
              </button>
            )}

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
        {/* 1. 2-Column Jump Back In Grid */}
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

        {/* 2. Quick Access (Liked Songs & Downloads) */}
        {activeFilter === 'all' && (
          <section className="vibe-section">
            <div className="vibe-section-header">
              <h2>Quick Access</h2>
            </div>
            <div className="quick-access-grid">
              <button
                type="button"
                className="pinned-tile"
                onClick={() => openPlaylist(LIKED_PLAYLIST_ID)}
              >
                <LikedSongsBadge size={54} radius={0} iconSize={21} />
                <div className="pinned-tile-meta min-w-0">
                  <div className="pinned-tile-title truncate">Liked Songs</div>
                  <div className="pinned-tile-sub truncate">
                    {likedTracks.length} {likedTracks.length === 1 ? 'track' : 'tracks'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                className="pinned-tile"
                onClick={() => openPlaylist(DOWNLOADS_PLAYLIST_ID)}
              >
                <DownloadsBadge size={54} radius={0} iconSize={21} />
                <div className="pinned-tile-meta min-w-0">
                  <div className="pinned-tile-title truncate">Downloads</div>
                  <div className="pinned-tile-sub truncate">
                    {downloadedTracks.length} {downloadedTracks.length === 1 ? 'track' : 'tracks'}
                  </div>
                </div>
              </button>
            </div>
          </section>
        )}

        {/* 3. Pinned (Strictly user-pinned playlists only; hidden if none pinned) */}
        {activeFilter === 'all' && pinnedPlaylists.length > 0 && (
          <section className="vibe-section">
            <div className="vibe-section-header">
              <div className="vibe-section-title-row">
                <Pin size={16} className="accent-icon" />
                <h2>Pinned</h2>
              </div>
            </div>
            <div className="quick-access-grid">
              {pinnedPlaylists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  className="pinned-tile"
                  onClick={() => openPlaylist(pl.id)}
                >
                  <PlaylistCollage tracks={pl.tracks} size={54} radius={0} />
                  <div className="pinned-tile-meta min-w-0">
                    <div className="pinned-tile-title truncate">{pl.name}</div>
                    <div className="pinned-tile-sub truncate">
                      {pl.tracks.length} {pl.tracks.length === 1 ? 'track' : 'tracks'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 4. Up Next Queue Shelf (with drag-to-reorder) */}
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

            <DraggableQueueList
              tracks={upNextTracks}
              baseQueueIndex={safeQueueIndex + 1}
              onPlayTrack={(track, actualIdx) => void playTrack(track, playback.queue, actualIdx)}
              onReorder={reorderQueue}
              onRemove={removeFromQueue}
            />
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

        {/* 5. Discover For You Interactive Swipeable Card Stack */}
        {(activeFilter === 'all' || activeFilter === 'discover') && (
          <section className="vibe-section">
            <div className="vibe-section-header">
              <div className="vibe-section-title-row">
                <Sparkles size={16} className="accent-icon" />
                <h2>{activeEvent.crateTitle}</h2>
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
                <div className="vibe-empty-text">{activeEvent.emptyCrateText}</div>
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
                            ? activeEvent.insightExploratory
                            : topCard.genre
                              ? `${activeEvent.insightPickedPrefix} • Matches your ${topCard.genre} taste`
                              : activeEvent.insightDefault}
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

        {/* 6. Fresh Picks Horizontal Album Shelf */}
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
