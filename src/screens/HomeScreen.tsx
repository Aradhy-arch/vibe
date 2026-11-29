import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  ChevronDown,
  ChevronUp,
  ListMusic,
  ListPlus,
  Plus,
  RefreshCw,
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
  searchTracks as searchMusicTracks,
} from '../services/audioService';
import { Colors, Typography } from '../theme/catppuccin';
import { RecentTrack, Track } from '../types';

interface HomeScreenProps {
  searchQuery: string;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({ searchQuery }) => {
  const {
    playbackState,
    playTrack,
    addToQueue,
    addMultipleToQueue,
    removeFromQueue,
    reorderQueue,
    clearQueue,
    queue,
    recents,
    showToast,
    settings,
  } = usePlayer();

  const [recommendations, setRecommendations] = useState<Track[]>([]);
  const [isLoadingRecs, setIsLoadingRecs] = useState<boolean>(true);
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [playlistTargetTrack, setPlaylistTargetTrack] = useState<Track | null>(null);

  // Track current playing track via ref so changing songs NEVER auto-refreshes recommendation cards
  const currentTrackIdRef = useRef<string | undefined>(playbackState.currentTrack?.videoId);
  currentTrackIdRef.current = playbackState.currentTrack?.videoId;
  const recommendationsRef = useRef<Track[]>(recommendations);
  recommendationsRef.current = recommendations;

  const isPrefetchingRef = useRef(false);

  // Background auto-prefetching when remaining cards <= 3
  const prefetchMoreRecommendations = useCallback(
    async (currentRemainingDeck: Track[]) => {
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
    },
    []
  );

  // Load recommendations: appends rather than disrupting existing visible cards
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
        // Send the #1 top recommended track to persistent MPRIS player
        VibeAudio.setRecommendedTrack(recs[0]).catch(() => {});
      }
    } catch (e) {
      console.warn('Failed to load recommendations', e);
    } finally {
      setIsLoadingRecs(false);
      setIsRefreshing(false);
    }
  }, []);

  // Run only once on initial screen mount
  useEffect(() => {
    loadRecommendations();
  }, []);

  // Handle Search Query
  useEffect(() => {
    let isCancelled = false;
    async function doSearch() {
      if (!searchQuery || searchQuery.trim().length === 0) {
        setSearchResults([]);
        setIsSearching(false);
        return;
      }

      setIsSearching(true);
      try {
        const results = await searchMusicTracks(searchQuery, settings.smartAudioMatch);
        if (!isCancelled) {
          setSearchResults(results);
        }
      } catch (e) {
        console.warn('Search error', e);
      } finally {
        if (!isCancelled) {
          setIsSearching(false);
        }
      }
    }

    doSearch();
    return () => {
      isCancelled = true;
    };
  }, [searchQuery, settings.smartAudioMatch]);

  // Recommendation Swipe Actions: Strict SQLite exclusion & immediate persistence
  const handleSwipeLeftDismiss = useCallback(
    async (track: Track) => {
      // 1. Immediately remove from in-memory state and trigger prefetch if cards <= 3
      setRecommendations((prev) => {
        const next = prev.filter((t) => t.videoId !== track.videoId);
        if (next.length <= 3 && !isPrefetchingRef.current) {
          prefetchMoreRecommendations(next);
        }
        return next;
      });

      // 2. Immediately persist into dismissed_tracks SQLite table
      dismissRecommendation(track.videoId).catch((e) =>
        console.warn('Failed to persist dismissed track', e)
      );
      recordSwipeAction(track, false).catch((e) =>
        console.warn('Failed to record swipe preference', e)
      );

      showToast(`Dismissed "${track.title}" (learning preferences)`);
    },
    [showToast, prefetchMoreRecommendations]
  );

  const handleSwipeRightQueue = useCallback(
    async (track: Track) => {
      addToQueue(track);
      const queuedIndex = queue.length;

      // Immediately remove from deck and trigger prefetch if cards <= 3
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
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      // Play only this selected track without dumping all recommendation cards into Up Next
      playTrack(track, [track]);
    },
    [playTrack]
  );

  const handleRecentTap = useCallback(
    (recent: RecentTrack) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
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

  const handleSearchResultTap = useCallback(
    async (selectedTrack: Track) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      // 1. Set active queue to ONLY the single tapped track and start playback immediately
      await playTrack(selectedTrack, [selectedTrack], 0);

      // 2. Fetch 3-5 related tracks in the background to append after the selected track finishes
      try {
        const related = await VibeAudio.getRelatedTracks(selectedTrack.videoId);
        if (Array.isArray(related) && related.length > 0) {
          addMultipleToQueue(related.slice(0, 4));
        }
      } catch (e) {
        // Gracefully continue
      }
    },
    [playTrack, addMultipleToQueue]
  );

  // Up Next tracks: queue items positioned after the currently playing track
  const safeQueueIndex = Math.max(0, playbackState.queueIndex || 0);
  const upNextTracks = queue.slice(safeQueueIndex + 1);

  // Search Results Mode
  if (searchQuery.trim().length > 0) {
    return (
      <View style={styles.container}>
        {isSearching ? (
          <View style={styles.centerContainer}>
            <ActivityIndicator size="large" color={Colors.mauve} />
          </View>
        ) : searchResults.length === 0 ? (
          <View style={styles.centerContainer}>
            <Text style={styles.emptyText}>No songs found for "{searchQuery}"</Text>
          </View>
        ) : (
          <FlatList
            data={searchResults}
            keyExtractor={(item, idx) => `${item.videoId}_${idx}`}
            contentContainerStyle={styles.searchList}
            initialNumToRender={10}
            maxToRenderPerBatch={10}
            windowSize={5}
            renderItem={({ item }) => (
              <View style={styles.searchRow}>
                <TouchableOpacity
                  onPress={() => handleSearchResultTap(item)}
                  style={styles.searchMain}
                  activeOpacity={0.7}
                >
                  <SongArtwork uri={item.artworkUrl} size={48} borderRadius={8} />
                  <View style={styles.searchMeta}>
                    <Text style={styles.searchTitle} numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text style={styles.searchArtist} numberOfLines={1}>
                      {item.artist}
                    </Text>
                  </View>
                </TouchableOpacity>

                {/* Direct Add to Playlist & Add to Queue Actions */}
                <View style={styles.searchActions}>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setPlaylistTargetTrack(item);
                    }}
                    style={styles.searchActionBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Add to playlist"
                  >
                    <ListPlus size={19} color={Colors.mauve} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      addToQueue(item);
                      showToast(`Queued "${item.title}"`);
                    }}
                    style={styles.searchActionBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Add to queue"
                  >
                    <Plus size={19} color={Colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              </View>
            )}
          />
        )}

        {/* Modal to directly add searched track to selected playlist */}
        <AddToPlaylistModal
          visible={!!playlistTargetTrack}
          onClose={() => setPlaylistTargetTrack(null)}
          track={playlistTargetTrack}
        />
      </View>
    );
  }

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
      {/* 1. Quick Resume / Recently Played Horizontal Strip */}
      {recents.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Recently Played</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.recentsStrip}
          >
            {recents.map((item, idx) => (
              <TouchableOpacity
                key={`${item.videoId}_${idx}`}
                onPress={() => handleRecentTap(item)}
                style={styles.recentCard}
                activeOpacity={0.8}
              >
                <SongArtwork uri={item.artworkUrl} size={110} borderRadius={14} iconSize={36} />
                <Text style={styles.recentTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.recentArtist} numberOfLines={1}>
                  {item.artist}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {/* 2. UP NEXT SECTION (Placed directly above Recommendations, with drag/reorder controls) */}
      {upNextTracks.length > 0 && (
        <View style={styles.section}>
          <View style={styles.recHeaderRow}>
            <View style={styles.badgeRow}>
              <ListMusic size={17} color={Colors.mauve} />
              <Text style={styles.sectionTitle}>Up Next ({upNextTracks.length})</Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                clearQueue();
              }}
              style={styles.clearQueueBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.clearQueueText}>Clear</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.crateSubtitle}>
            Drag or use arrows to change order • Tap to play
          </Text>

          <View style={styles.upNextList}>
            {upNextTracks.map((track, idx) => {
              const actualQueueIndex = playbackState.queueIndex + 1 + idx;
              return (
                <View key={`${track.videoId}_${idx}`} style={styles.upNextRow}>
                  <TouchableOpacity
                    style={styles.upNextMain}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      playTrack(track, queue, actualQueueIndex);
                    }}
                    activeOpacity={0.7}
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

                  {/* Up / Down Reorder Arrows & Remove Button */}
                  <View style={styles.upNextActions}>
                    {idx > 0 && (
                      <TouchableOpacity
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          reorderQueue(actualQueueIndex, actualQueueIndex - 1);
                        }}
                        style={styles.reorderBtn}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        accessibilityLabel="Move track up"
                      >
                        <ChevronUp size={18} color={Colors.mauve} />
                      </TouchableOpacity>
                    )}

                    {idx < upNextTracks.length - 1 && (
                      <TouchableOpacity
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          reorderQueue(actualQueueIndex, actualQueueIndex + 1);
                        }}
                        style={styles.reorderBtn}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        accessibilityLabel="Move track down"
                      >
                        <ChevronDown size={18} color={Colors.textSecondary} />
                      </TouchableOpacity>
                    )}

                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        removeFromQueue(actualQueueIndex);
                      }}
                      style={styles.removeQueueBtn}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Remove from queue"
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

      {/* 3. Recommended Section: Recommendations Feed with Tinder Swipe Cards */}
      <View style={styles.section}>
        <View style={styles.recHeaderRow}>
          <View style={styles.badgeRow}>
            <Sparkles size={16} color={Colors.mauve} />
            <Text style={styles.sectionTitle}>Recommendations</Text>
          </View>
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              loadRecommendations();
            }}
            style={styles.refreshIconBtn}
          >
            <RefreshCw size={16} color={Colors.textSecondary} />
          </TouchableOpacity>
        </View>

        <Text style={styles.crateSubtitle}>
          Swipe Left to Dismiss • Swipe Right to Queue • Tap to Play
        </Text>

        {isLoadingRecs ? (
          <View style={styles.cardLoadingContainer}>
            <ActivityIndicator size="large" color={Colors.mauve} />
          </View>
        ) : recommendations.length === 0 ? (
          <View style={styles.cardEmptyContainer}>
            <Text style={styles.emptyText}>You've viewed all current recommendations!</Text>
            <TouchableOpacity
              onPress={loadRecommendations}
              style={styles.reloadBtn}
              activeOpacity={0.8}
            >
              <Text style={styles.reloadBtnText}>Discover More</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.cardStackContainer}>
            {recommendations.slice(0, 3).map((track, index) => {
              const isTop = index === 0;
              return (
                <View
                  key={track.videoId}
                  style={[
                    styles.cardWrapper,
                    {
                      zIndex: 10 - index,
                      transform: [
                        { scale: 1 - index * 0.04 },
                        { translateY: index * 10 },
                      ],
                      opacity: 1 - index * 0.15,
                    },
                  ]}
                >
                  <SwipeableRecommendCard
                    track={track}
                    isTopCard={isTop}
                    onSwipeLeft={handleSwipeLeftDismiss}
                    onSwipeRight={handleSwipeRightQueue}
                    onTap={handleCardTap}
                  />
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* Target Modal for Recommendations or Home */}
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
    paddingBottom: 160,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  section: {
    marginTop: 18,
    paddingHorizontal: 20,
  },
  sectionTitle: {
    ...Typography.titleMedium,
    fontSize: 18,
    color: Colors.textPrimary,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  refreshIconBtn: {
    padding: 6,
  },
  clearQueueBtn: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.border,
    borderWidth: 1,
  },
  clearQueueText: {
    ...Typography.caption,
    color: Colors.mauve,
    fontWeight: '600',
  },
  crateSubtitle: {
    ...Typography.caption,
    color: Colors.textMuted,
    marginTop: 4,
    marginBottom: 12,
  },
  recentsStrip: {
    paddingVertical: 12,
    gap: 14,
  },
  recentCard: {
    width: 110,
  },
  recentTitle: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 6,
  },
  recentArtist: {
    ...Typography.caption,
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  upNextList: {
    marginBottom: 8,
    gap: 8,
  },
  upNextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 14,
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
    color: Colors.textPrimary,
  },
  upNextArtist: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  upNextActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 4,
  },
  reorderBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: Colors.surfacePill,
  },
  removeQueueBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: Colors.surfacePill,
    marginLeft: 2,
  },
  cardStackContainer: {
    height: 480,
    alignItems: 'center',
    position: 'relative',
    marginTop: 8,
  },
  cardWrapper: {
    position: 'absolute',
    top: 0,
  },
  cardLoadingContainer: {
    height: 380,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardEmptyContainer: {
    height: 280,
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
  searchList: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 160,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderColor: Colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 14,
    padding: 10,
    marginBottom: 8,
  },
  searchMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchMeta: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  searchTitle: {
    ...Typography.titleMedium,
    fontSize: 14,
  },
  searchArtist: {
    ...Typography.caption,
    marginTop: 2,
  },
  searchActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  searchActionBtn: {
    padding: 8,
  },
});
