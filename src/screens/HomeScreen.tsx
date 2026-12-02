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
import { SongArtwork } from '../components/SongArtwork';
import { SwipeableRecommendCard } from '../components/SwipeableRecommendCard';
import { usePlayer } from '../context/PlayerContext';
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
}

type HomeFilter = 'all' | 'discover' | 'queue';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onOpenSettings,
  onOpenSearch,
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
    showToast,
  } = usePlayer();

  const [recommendations, setRecommendations] = useState<Track[]>([]);
  const [isLoadingRecs, setIsLoadingRecs] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [activeFilter, setActiveFilter] = useState<HomeFilter>('all');
  const [playlistTargetTrack, setPlaylistTargetTrack] = useState<Track | null>(null);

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
      style={styles.container}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={() => {
            setIsRefreshing(true);
            loadRecommendations();
          }}
          tintColor={Colors.mauve}
          colors={[Colors.mauve]}
        />
      }
    >
      {/* Atmospheric Spotify-Inspired Greeting Header */}
      <LinearGradient
        colors={['rgba(203, 166, 247, 0.20)', 'rgba(137, 180, 250, 0.06)', Colors.canvas]}
        locations={[0, 0.55, 1]}
        style={styles.heroGradient}
      >
        <View style={styles.headerRow}>
          <View>
            <View style={styles.brandBadge}>
              <Text style={styles.brandBadgeText}>vibe</Text>
            </View>
            <Text style={styles.greetingText}>{getGreeting()}</Text>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onOpenSearch();
              }}
              style={styles.iconCircle}
              accessibilityLabel="Search music"
            >
              <SearchIcon size={19} color={Colors.textPrimary} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onOpenSettings();
              }}
              style={styles.iconCircle}
              accessibilityLabel="Settings"
            >
              <SettingsIcon size={19} color={Colors.textPrimary} />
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
                style={[styles.filterChip, active && styles.filterChipActive]}
                activeOpacity={0.8}
              >
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </LinearGradient>

      {/* 1. Spotify-Style 2-Column Jump Back In Grid */}
      {activeFilter === 'all' && recents.length > 0 && (
        <View style={styles.section}>
          <View style={styles.quickGrid}>
            {recents.slice(0, 6).map((item, idx) => {
              const isPlayingThis = playbackState.currentTrack?.videoId === item.videoId;
              return (
                <TouchableOpacity
                  key={`${item.videoId}_${idx}`}
                  onPress={() => handleRecentTap(item)}
                  style={[styles.quickTile, isPlayingThis && styles.quickTileActive]}
                  activeOpacity={0.82}
                >
                  <SongArtwork uri={item.artworkUrl} size={52} borderRadius={0} iconSize={22} />
                  <View style={styles.quickTileMeta}>
                    <Text
                      style={[styles.quickTileTitle, isPlayingThis && { color: Colors.mauve }]}
                      numberOfLines={2}
                    >
                      {item.title}
                    </Text>
                  </View>
                </TouchableOpacity>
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
              <ListMusic size={17} color={Colors.mauve} />
              <Text style={styles.sectionTitle}>Up Next ({upNextTracks.length})</Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                clearQueue();
              }}
              style={styles.clearQueueBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.clearQueueText}>Clear</Text>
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
              <Sparkles size={16} color={Colors.mauve} />
              <Text style={styles.sectionTitle}>Discover For You</Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                loadRecommendations();
              }}
              style={styles.refreshIconBtn}
            >
              <RefreshCw size={16} color={Colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {isLoadingRecs && recommendations.length === 0 ? (
            <View style={styles.cardLoadingContainer}>
              <ActivityIndicator size="large" color={Colors.mauve} />
            </View>
          ) : recommendations.length === 0 ? (
            <View style={styles.cardEmptyContainer}>
              <Text style={styles.emptyText}>You've explored the current crate!</Text>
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
                      onSwipeLeft={handleSwipeLeftDismiss}
                      onSwipeRight={handleSwipeRightQueue}
                      onTap={handleCardTap}
                    />
                  </View>
                ))}
              </View>

              {/* Quick 1-Tap Action Dock Under Deck */}
              {topCard && (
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
              )}
            </>
          )}
        </View>
      )}

      {/* 4. Fresh Picks Horizontal Album Shelf */}
      {activeFilter === 'all' && shelfTracks.length > 0 && (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { marginBottom: 12 }]}>Fresh Picks</Text>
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
                <Text style={styles.shelfTitle} numberOfLines={1}>
                  {track.title}
                </Text>
                <Text style={styles.shelfArtist} numberOfLines={1}>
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
    paddingTop: 12,
    paddingBottom: 10,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(203, 166, 247, 0.14)',
    borderColor: Colors.borderAccent,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 2,
    marginBottom: 4,
  },
  brandBadgeText: {
    color: Colors.mauve,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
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
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
  },
  quickTile: {
    width: '48.8%',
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
