import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ChevronDown,
  ChevronUp,
  Heart,
  ListMusic,
  ListPlus,
  Play,
  Plus,
  RefreshCw,
  Search as SearchIcon,
  Settings as SettingsIcon,
  Sparkles,
  X,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import * as VibeAudio from '../../modules/vibe-audio';
import { AddToPlaylistModal } from '../components/AddToPlaylistModal';
import { LikedSongsBadge } from '../components/LikedSongsBadge';
import { SongArtwork } from '../components/SongArtwork';
import { SwipeableRecommendCard } from '../components/SwipeableRecommendCard';
import { VibeLogo } from '../components/VibeLogo';
import { usePlayer } from '../context/PlayerContext';
import { getAppProfile, removeLikedTrack, saveLikedTrack } from '../db/database';
import { useAppTheme } from '../hooks/useAppTheme';
import { scheduleBackgroundCloudSync } from '../services/cloudSyncService';
import { getRotatingGreeting } from '../utils/greetings';
import {
  dismissRecommendation,
  getRecommendations,
  recordSwipeAction,
} from '../services/audioService';
import { Colors, Typography } from '../theme/catppuccin';
import { RecentTrack, Track } from '../types';

interface HomeScreenProps {
  onOpenSettings: () => void;
  onOpenSearch: () => void;
  onOpenLikedSongs: () => void;
}

type HomeFilter = 'all' | 'discover' | 'queue';

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onOpenSettings,
  onOpenSearch,
  onOpenLikedSongs,
}) => {
  const {
    playbackState,
    playTrack,
    addToQueue,
    removeFromQueue,
    reorderQueue,
    clearQueue,
    queue,
    recents,
    likedTracks,
    isLiked,
    toggleLike,
    showToast,
  } = usePlayer();
  const { colors, isNewYear } = useAppTheme();

  const [recommendations, setRecommendations] = useState<Track[]>([]);
  const [isLoadingRecs, setIsLoadingRecs] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [activeFilter, setActiveFilter] = useState<HomeFilter>('all');
  const [playlistTargetTrack, setPlaylistTargetTrack] = useState<Track | null>(null);
  const [likedThisSession, setLikedThisSession] = useState<Track[]>([]);
  const [displayName, setDisplayName] = useState<string>('');
  const [greetingSeed, setGreetingSeed] = useState<number>(() => Math.floor(Math.random() * 4));
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    getAppProfile()
      .then((profile) => setDisplayName(profile.displayName || ''))
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    };
  }, []);

  const currentTrackIdRef = useRef<string | undefined>(playbackState.currentTrack?.videoId);
  currentTrackIdRef.current = playbackState.currentTrack?.videoId;
  const recommendationsRef = useRef<Track[]>(recommendations);
  recommendationsRef.current = recommendations;
  const isPrefetchingRef = useRef(false);

  const prefetchMoreRecommendations = useCallback(async (currentRemainingDeck: Track[]) => {
    if (isPrefetchingRef.current) return;
    isPrefetchingRef.current = true;
    try {
      const currentDeckIds = new Set(currentRemainingDeck.map((t) => t.videoId));
      const freshTracks = await getRecommendations(
        undefined,
        currentTrackIdRef.current,
        currentDeckIds
      );
      setRecommendations((prev) => {
        const existingIds = new Set(prev.map((t) => t.videoId));
        const uniqueToAdd = freshTracks.filter((t) => !existingIds.has(t.videoId));
        return [...prev, ...uniqueToAdd];
      });
    } catch (e) {
      console.warn('Failed to prefetch recommendations', e);
    } finally {
      isPrefetchingRef.current = false;
    }
  }, []);

  const loadRecommendations = useCallback(async () => {
    setIsLoadingRecs(true);
    try {
      const currentDeck = recommendationsRef.current;
      const existingDeckIds =
        currentDeck.length > 0 ? new Set(currentDeck.map((t) => t.videoId)) : undefined;

      const recs = await getRecommendations(undefined, currentTrackIdRef.current, existingDeckIds);
      if (recs && recs.length > 0) {
        setRecommendations((prev) => {
          if (prev.length === 0) return recs;
          const existingIds = new Set(prev.map((t) => t.videoId));
          const uniqueToAdd = recs.filter((t) => !existingIds.has(t.videoId));
          return [...prev, ...uniqueToAdd];
        });
        VibeAudio.setRecommendedTrack(recs[0]).catch(() => {});
      }
    } catch (e) {
      console.warn('Failed to load recommendations', e);
    } finally {
      setIsLoadingRecs(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadRecommendations();
  }, [loadRecommendations]);

  const handleSwipeLeftDismiss = useCallback(
    async (track: Track) => {
      setRecommendations((prev) => {
        const next = prev.filter((t) => t.videoId !== track.videoId);
        if (next.length <= 3 && !isPrefetchingRef.current) {
          prefetchMoreRecommendations(next);
        }
        return next;
      });
      dismissRecommendation(track.videoId).catch(() => {});
      recordSwipeAction(track, false).catch(() => {});
      scheduleBackgroundCloudSync();
      showToast(`Skipped "${track.title}"`);
    },
    [showToast, prefetchMoreRecommendations]
  );

  const handleSwipeRightQueue = useCallback(
    async (track: Track) => {
      addToQueue(track);
      const queuedIndex = queue.length;

      setRecommendations((prev) => {
        const next = prev.filter((t) => t.videoId !== track.videoId);
        if (next.length <= 3 && !isPrefetchingRef.current) {
          prefetchMoreRecommendations(next);
        }
        return next;
      });

      recordSwipeAction(track, true).catch(() => {});
      showToast(`Added "${track.title}" to Up Next`, 'Undo', () => {
        removeFromQueue(queuedIndex);
        setRecommendations((prev) => [track, ...prev]);
      });
    },
    [addToQueue, queue.length, removeFromQueue, showToast, prefetchMoreRecommendations]
  );

  const handleSwipeRightLike = useCallback(
    async (track: Track) => {
      setRecommendations((prev) => {
        const next = prev.filter((t) => t.videoId !== track.videoId);
        if (next.length <= 3 && !isPrefetchingRef.current) {
          prefetchMoreRecommendations(next);
        }
        return next;
      });

      setLikedThisSession((prev) =>
        prev.some((t) => t.videoId === track.videoId) ? prev : [track, ...prev]
      );

      void toggleLike(track, true);
      recordSwipeAction(track, true).catch(() => {});
      showToast(`Liked "${track.title}"`, 'Undo', () => {
        void toggleLike(track, true);
        setLikedThisSession((prev) => prev.filter((t) => t.videoId !== track.videoId));
        setRecommendations((prev) => [track, ...prev]);
      });
    },
    [showToast, prefetchMoreRecommendations, toggleLike]
  );

  const handlePreview10s = useCallback(
    (track: Track) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
      }
      playTrack(track, [track]);
      showToast(`10s preview: "${track.title}"`);
      previewTimerRef.current = setTimeout(() => {
        VibeAudio.pause().catch(() => {});
      }, 10000);
    },
    [playTrack, showToast]
  );

  const handleCardTap = useCallback(
    (track: Track) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      playTrack(track, [track]);
    },
    [playTrack]
  );

  const handleRecentTap = useCallback(
    (recent: RecentTrack) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const track: Track = {
        videoId: recent.videoId,
        title: recent.title,
        artist: recent.artist,
        artworkUrl: recent.artworkUrl,
        durationSec: recent.durationSec,
      };
      playTrack(track);
    },
    [playTrack]
  );

  const safeQueueIndex = Math.max(0, playbackState.queueIndex || 0);
  const upNextTracks = queue.slice(safeQueueIndex + 1);
  const topCard = recommendations[0];
  const shelfTracks = recommendations.slice(3, 15);

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.canvas }]}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={() => {
            setIsRefreshing(true);
            setGreetingSeed((prev) => prev + 1);
            getAppProfile()
              .then((p) => setDisplayName(p.displayName || ''))
              .catch(() => {});
            loadRecommendations();
          }}
          tintColor={colors.mauve}
          colors={[colors.mauve]}
        />
      }
    >
      {/* Atmospheric New Year 2027 / Spotify-Inspired Greeting Header */}
      <LinearGradient
        colors={
          isNewYear
            ? ['rgba(203, 166, 247, 0.26)', 'rgba(249, 226, 175, 0.09)', colors.canvas]
            : ['rgba(203, 166, 247, 0.20)', 'rgba(137, 180, 250, 0.06)', colors.canvas]
        }
        locations={[0, 0.5, 1]}
        style={styles.heroGradient}
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1, marginRight: 12 }}>
            <View
              style={[
                styles.brandBadge,
                {
                  backgroundColor: isNewYear
                    ? 'rgba(203, 166, 247, 0.18)'
                    : 'rgba(203, 166, 247, 0.14)',
                  borderColor: isNewYear ? 'rgba(249, 226, 175, 0.38)' : colors.borderAccent,
                },
              ]}
            >
              <VibeLogo size={17} />
              <Text style={[styles.brandBadgeText, { color: colors.mauve }]}>
                vibe
              </Text>
              {isNewYear && (
                <>
                  <View style={styles.yearBadge}>
                    <Text style={styles.yearBadgeText}>2027</Text>
                  </View>
                  <Sparkles size={11} color={colors.yellow} />
                </>
              )}
            </View>
            <Text style={[styles.greetingText, { color: colors.textPrimary }]} numberOfLines={2}>
              {getRotatingGreeting(displayName, greetingSeed, isNewYear)}
            </Text>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onOpenSearch();
              }}
              style={[styles.iconCircle, { backgroundColor: colors.surface, borderColor: colors.border }]}
              accessibilityLabel="Search music"
            >
              <SearchIcon size={19} color={colors.textPrimary} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onOpenSettings();
              }}
              style={[styles.iconCircle, { backgroundColor: colors.surface, borderColor: colors.border }]}
              accessibilityLabel="Settings"
            >
              <SettingsIcon size={19} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Quick Filter Chips */}
        <View style={styles.chipRow}>
          {(['all', 'discover', 'queue'] as HomeFilter[]).map((tab) => {
            const active = activeFilter === tab;
            const label =
              tab === 'all'
                ? 'All'
                : tab === 'discover'
                  ? 'Crate Digging'
                  : `Up Next (${upNextTracks.length})`;
            return (
              <TouchableOpacity
                key={tab}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  setActiveFilter(tab);
                }}
                style={[
                  styles.filterChip,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                  active && {
                    backgroundColor: colors.mauveGlow,
                    borderColor: isNewYear ? 'rgba(249, 226, 175, 0.42)' : colors.mauve,
                  },
                ]}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: colors.textSecondary },
                    active && { color: colors.mauve, fontWeight: '700' },
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </LinearGradient>

      {/* 1. Spotify-Style 2-Column Jump Back In Grid (Liked Songs + Recents) */}
      {activeFilter === 'all' && (
        <View style={styles.section}>
          <View style={styles.quickGrid}>
            {[0, 1].map((colIdx) => {
              const tileItems: Array<
                | { kind: 'liked' }
                | { kind: 'recent'; item: RecentTrack; keyIdx: number }
              > = [
                { kind: 'liked' },
                ...recents.slice(0, 5).map((item, idx) => ({
                  kind: 'recent' as const,
                  item,
                  keyIdx: idx,
                })),
              ];
              const colItems = tileItems.filter((_, idx) => idx % 2 === colIdx);
              if (colItems.length === 0) return <View key={colIdx} style={styles.quickColumn} />;
              return (
                <View key={colIdx} style={styles.quickColumn}>
                  {colItems.map((entry, rowIdx) => {
                    if (entry.kind === 'liked') {
                      return (
                        <TouchableOpacity
                          key="liked_songs_quick"
                          onPress={onOpenLikedSongs}
                          style={[
                            styles.quickTile,
                            { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
                          ]}
                          activeOpacity={0.82}
                        >
                          <LikedSongsBadge size={54} borderRadius={0} iconSize={21} />
                          <View style={styles.quickTileMeta}>
                            <Text
                              style={[styles.quickTileTitle, { color: colors.textPrimary }]}
                              numberOfLines={1}
                            >
                              Liked Songs
                            </Text>
                            <Text
                              style={{ color: colors.textSecondary, fontSize: 10.5, marginTop: 1 }}
                              numberOfLines={1}
                            >
                              {likedTracks.length} {likedTracks.length === 1 ? 'track' : 'tracks'}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    }
                    const { item } = entry;
                    const isPlayingThis = playbackState.currentTrack?.videoId === item.videoId;
                    return (
                      <TouchableOpacity
                        key={`${item.videoId}_${colIdx}_${rowIdx}`}
                        onPress={() => handleRecentTap(item)}
                        style={[
                          styles.quickTile,
                          { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
                          isPlayingThis && {
                            borderColor: colors.borderAccent,
                            backgroundColor: colors.mauveGlow,
                          },
                        ]}
                        activeOpacity={0.82}
                      >
                        <SongArtwork uri={item.artworkUrl} size={52} borderRadius={0} iconSize={22} />
                        <View style={styles.quickTileMeta}>
                          <Text
                            style={[
                              styles.quickTileTitle,
                              { color: colors.textPrimary },
                              isPlayingThis && { color: colors.mauve },
                            ]}
                            numberOfLines={2}
                          >
                            {item.title}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              );
            })}
          </View>
        </View>
      )}

      {/* 2. Up Next Queue Shelf */}
      {(activeFilter === 'all' || activeFilter === 'queue') && upNextTracks.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.badgeRow}>
              <ListMusic size={17} color={colors.mauve} />
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                Up Next ({upNextTracks.length})
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                clearQueue();
              }}
              style={[
                styles.clearQueueBtn,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
              ]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={[styles.clearQueueText, { color: colors.mauve }]}>
                Clear
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.upNextList}>
            {upNextTracks.map((track, idx) => {
              const actualQueueIndex = safeQueueIndex + 1 + idx;
              return (
                <View key={`${track.videoId}_${idx}`} style={styles.upNextRow}>
                  <TouchableOpacity
                    style={styles.upNextMain}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      playTrack(track, queue, actualQueueIndex);
                    }}
                    activeOpacity={0.75}
                  >
                    <SongArtwork uri={track.artworkUrl} size={46} borderRadius={8} />
                    <View style={styles.upNextMeta}>
                      <Text style={styles.upNextTitle} numberOfLines={1}>
                        {track.title}
                      </Text>
                      <Text style={styles.upNextArtist} numberOfLines={1}>
                        {track.artist}
                      </Text>
                    </View>
                  </TouchableOpacity>

                  <View style={styles.upNextActions}>
                    {idx > 0 && (
                      <TouchableOpacity
                        onPress={() => reorderQueue(actualQueueIndex, actualQueueIndex - 1)}
                        style={styles.reorderBtn}
                      >
                        <ChevronUp size={17} color={Colors.mauve} />
                      </TouchableOpacity>
                    )}
                    {idx < upNextTracks.length - 1 && (
                      <TouchableOpacity
                        onPress={() => reorderQueue(actualQueueIndex, actualQueueIndex + 1)}
                        style={styles.reorderBtn}
                      >
                        <ChevronDown size={17} color={Colors.textSecondary} />
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      onPress={() => removeFromQueue(actualQueueIndex)}
                      style={styles.reorderBtn}
                    >
                      <X size={16} color={Colors.textMuted} />
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {activeFilter === 'queue' && upNextTracks.length === 0 && (
        <View style={styles.section}>
          <View style={styles.cardEmptyContainer}>
            <ListMusic size={34} color={Colors.textMuted} />
            <Text style={[styles.emptyText, { marginTop: 10 }]}>
              Your queue is empty right now.
            </Text>
          </View>
        </View>
      )}

      {/* 3. Crate Digging Interactive Discovery */}
      {(activeFilter === 'all' || activeFilter === 'discover') && (
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.badgeRow}>
              <Sparkles size={16} color={colors.mauve} />
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                {isNewYear ? '2027 Midnight Vibes' : 'Discover For You'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                loadRecommendations();
              }}
              style={styles.refreshIconBtn}
            >
              <RefreshCw size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {isLoadingRecs && recommendations.length === 0 ? (
            <View style={styles.cardLoadingContainer}>
              <ActivityIndicator size="large" color={colors.mauve} />
            </View>
          ) : recommendations.length === 0 ? (
            <View style={styles.cardEmptyContainer}>
              <Text style={styles.emptyText}>
                {isNewYear
                  ? "You've spun through the 2027 midnight crate!"
                  : "You've explored the current crate!"}
              </Text>
              <TouchableOpacity
                onPress={loadRecommendations}
                style={styles.reloadBtn}
                activeOpacity={0.8}
              >
                <Text style={styles.reloadBtnText}>Refresh Crate</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={styles.cardStackContainer}>
                {recommendations.slice(0, 3).map((track, index) => (
                  <View
                    key={track.videoId}
                    pointerEvents={index === 0 ? 'auto' : 'none'}
                    style={[
                      styles.cardWrapper,
                      {
                        zIndex: 10 - index,
                        transform: [
                          { scale: 1 - index * 0.04 },
                          { translateY: index * 10 },
                        ],
                        opacity: 1 - index * 0.16,
                      },
                    ]}
                  >
                    <SwipeableRecommendCard
                      track={track}
                      isTopCard={index === 0}
                      swipeRightMode={activeFilter === 'discover' ? 'like' : 'queue'}
                      onSwipeLeft={handleSwipeLeftDismiss}
                      onSwipeRight={
                        activeFilter === 'discover' ? handleSwipeRightLike : handleSwipeRightQueue
                      }
                      onTap={handleCardTap}
                    />
                  </View>
                ))}
              </View>

              {/* Quick Action Dock Under Deck */}
              {topCard && activeFilter === 'discover' ? (
                <View style={styles.crateBottomSection}>
                  <View style={styles.crateActionRow}>
                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                        handleSwipeLeftDismiss(topCard);
                      }}
                      style={[styles.crateBtn, styles.crateSkipBtn]}
                      activeOpacity={0.82}
                    >
                      <X size={17} color={Colors.red} />
                      <Text style={[styles.crateBtnText, { color: Colors.red }]}>Skip</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => handlePreview10s(topCard)}
                      style={styles.crateBtn}
                      activeOpacity={0.82}
                    >
                      <Play size={15} color={Colors.textPrimary} fill={Colors.textPrimary} />
                      <Text style={styles.crateBtnText}>Preview 10s</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                        handleSwipeRightLike(topCard);
                      }}
                      style={[styles.crateBtn, styles.crateLikeBtn]}
                      activeOpacity={0.85}
                    >
                      <Heart size={16} color={Colors.canvas} fill={Colors.canvas} />
                      <Text style={[styles.crateBtnText, { color: Colors.canvas }]}>I Like This</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.insightPill}>
                    <Sparkles size={13} color={Colors.mauve} />
                    <Text style={styles.insightPillText} numberOfLines={1}>
                      {topCard.isExploratory
                        ? isNewYear
                          ? 'Midnight explore • Broadens your 2027 taste'
                          : 'Explore pick • Broadens your taste profile'
                        : topCard.genre
                          ? `${isNewYear ? '2027 party mix' : 'Picked for you'} • Matches your ${topCard.genre} taste`
                          : isNewYear
                            ? '2027 Midnight crate • Party & after-hours picks'
                            : 'Picked for you • Based on your listening & likes'}
                    </Text>
                  </View>

                  <View style={styles.likedSessionCard}>
                    <View style={styles.likedSessionHeader}>
                      <Text style={styles.likedSessionTitle}>
                        Liked This Session ({likedThisSession.length})
                      </Text>
                    </View>
                    {likedThisSession.length > 0 ? (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.likedChipsStrip}
                      >
                        {likedThisSession.map((item) => (
                          <View key={item.videoId} style={styles.likedChip}>
                            <Heart size={11} color={Colors.mauve} fill={Colors.mauve} />
                            <Text style={styles.likedChipText} numberOfLines={1}>
                              {item.title}
                            </Text>
                          </View>
                        ))}
                      </ScrollView>
                    ) : (
                      <Text style={styles.likedEmptyHint}>
                        Swipe right or tap I Like This to train future crate picks.
                      </Text>
                    )}
                  </View>
                </View>
              ) : (
                topCard && (
                  <View style={styles.deckActionBar}>
                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                        handleSwipeLeftDismiss(topCard);
                      }}
                      style={[styles.deckActionCircle, styles.deckSkipBtn]}
                    >
                      <X size={20} color={Colors.red} />
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                        setPlaylistTargetTrack(topCard);
                      }}
                      style={styles.deckActionCircle}
                    >
                      <ListPlus size={19} color={Colors.textPrimary} />
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                        void toggleLike(topCard);
                      }}
                      style={[
                        styles.deckActionCircle,
                        isLiked(topCard.videoId) && {
                          borderColor: colors.mauve,
                          backgroundColor: colors.mauveGlow,
                        },
                      ]}
                      accessibilityLabel={isLiked(topCard.videoId) ? 'Unlike track' : 'Like track'}
                    >
                      <Heart
                        size={19}
                        color={isLiked(topCard.videoId) ? colors.mauve : colors.textPrimary}
                        fill={isLiked(topCard.videoId) ? colors.mauve : 'none'}
                      />
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => handleCardTap(topCard)}
                      style={styles.deckPlayPill}
                      activeOpacity={0.85}
                    >
                      <Play size={16} color={Colors.canvas} fill={Colors.canvas} />
                      <Text style={styles.deckPlayText}>Play Now</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                        handleSwipeRightQueue(topCard);
                      }}
                      style={[styles.deckActionCircle, styles.deckQueueBtn]}
                    >
                      <Plus size={20} color={Colors.mauve} />
                    </TouchableOpacity>
                  </View>
                )
              )}
            </>
          )}
        </View>
      )}

      {/* 4. Fresh Picks Horizontal Album Shelf */}
      {activeFilter === 'all' && shelfTracks.length > 0 && (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { marginBottom: 12, color: colors.textPrimary }]}>
            Fresh Picks
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.shelfStrip}
          >
            {shelfTracks.map((track, idx) => (
              <TouchableOpacity
                key={`${track.videoId}_${idx}`}
                onPress={() => handleCardTap(track)}
                style={styles.shelfCard}
                activeOpacity={0.82}
              >
                <SongArtwork uri={track.artworkUrl} size={136} borderRadius={12} iconSize={42} />
                <Text style={[styles.shelfTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                  {track.title}
                </Text>
                <Text style={[styles.shelfArtist, { color: colors.textSecondary }]} numberOfLines={1}>
                  {track.artist}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      <AddToPlaylistModal
        visible={!!playlistTargetTrack}
        onClose={() => setPlaylistTargetTrack(null)}
        track={playlistTargetTrack}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.canvas,
  },
  scrollContent: {
    paddingBottom: 190,
  },
  heroGradient: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 10,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(203, 166, 247, 0.14)',
    borderColor: Colors.borderAccent,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    marginBottom: 4,
    overflow: 'visible',
  },
  brandBadgeText: {
    color: Colors.mauve,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  yearBadge: {
    backgroundColor: 'rgba(249, 226, 175, 0.18)',
    borderColor: 'rgba(249, 226, 175, 0.48)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  yearBadgeText: {
    color: '#F9E2AF',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  greetingText: {
    ...Typography.heroTitle,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  filterChip: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.borderSubtle,
    borderWidth: 1,
  },
  filterChipActive: {
    backgroundColor: Colors.mauve,
    borderColor: Colors.mauve,
  },
  filterChipText: {
    color: Colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  filterChipTextActive: {
    color: Colors.canvas,
    fontWeight: '700',
  },
  section: {
    marginTop: 16,
    paddingHorizontal: 18,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  sectionTitle: {
    ...Typography.titleMedium,
    fontSize: 18,
    fontWeight: '700',
  },
  quickGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  quickColumn: {
    flex: 1,
    gap: 8,
  },
  quickTile: {
    width: '100%',
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderColor: Colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
  },
  quickTileActive: {
    borderColor: Colors.borderAccent,
    backgroundColor: 'rgba(203, 166, 247, 0.1)',
  },
  quickTileMeta: {
    flex: 1,
    paddingHorizontal: 9,
  },
  quickTileTitle: {
    color: Colors.textPrimary,
    fontSize: 12.5,
    fontWeight: '700',
    lineHeight: 16,
  },
  clearQueueBtn: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
  },
  clearQueueText: {
    ...Typography.caption,
    color: Colors.mauve,
    fontWeight: '600',
  },
  refreshIconBtn: {
    padding: 6,
  },
  upNextList: {
    gap: 8,
  },
  upNextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderColor: Colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    padding: 8,
  },
  upNextMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  upNextMeta: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  upNextTitle: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '600',
  },
  upNextArtist: {
    ...Typography.caption,
    marginTop: 2,
  },
  upNextActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  reorderBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: Colors.surfaceElevated,
  },
  cardStackContainer: {
    height: 365,
    alignItems: 'center',
    position: 'relative',
  },
  cardWrapper: {
    position: 'absolute',
    top: 0,
  },
  deckActionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    marginTop: 4,
  },
  deckActionCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  deckSkipBtn: {
    borderColor: 'rgba(243, 139, 168, 0.35)',
    backgroundColor: 'rgba(243, 139, 168, 0.1)',
  },
  deckQueueBtn: {
    borderColor: Colors.borderAccent,
    backgroundColor: 'rgba(203, 166, 247, 0.1)',
  },
  deckPlayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.mauve,
    paddingVertical: 11,
    paddingHorizontal: 20,
    borderRadius: 999,
  },
  deckPlayText: {
    color: Colors.canvas,
    fontSize: 13.5,
    fontWeight: '800',
  },
  crateBottomSection: {
    marginTop: 6,
    gap: 12,
  },
  crateActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  crateBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
  },
  crateSkipBtn: {
    backgroundColor: 'rgba(243, 139, 168, 0.08)',
  },
  crateLikeBtn: {
    backgroundColor: Colors.mauve,
    borderColor: Colors.mauve,
  },
  crateBtnText: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  insightPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  insightPillText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    flex: 1,
    fontSize: 12,
  },
  likedSessionCard: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  likedSessionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  likedSessionTitle: {
    color: Colors.textPrimary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  likedChipsStrip: {
    gap: 8,
  },
  likedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 10,
    maxWidth: 180,
  },
  likedChipText: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '500',
  },
  likedEmptyHint: {
    ...Typography.caption,
    color: Colors.textMuted,
    fontSize: 12,
  },
  cardLoadingContainer: {
    height: 320,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardEmptyContainer: {
    height: 220,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 20,
    padding: 24,
  },
  emptyText: {
    color: Colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
  },
  reloadBtn: {
    marginTop: 16,
    backgroundColor: Colors.mauve,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 20,
  },
  reloadBtnText: {
    color: Colors.canvas,
    fontWeight: '700',
    fontSize: 14,
  },
  shelfStrip: {
    gap: 14,
  },
  shelfCard: {
    width: 136,
  },
  shelfTitle: {
    color: Colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '600',
    marginTop: 8,
  },
  shelfArtist: {
    ...Typography.caption,
    fontSize: 11.5,
    marginTop: 2,
  },
});
