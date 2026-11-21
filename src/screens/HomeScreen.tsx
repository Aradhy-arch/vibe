import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { ListPlus, Music, Plus, RefreshCw, Sparkles } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { AddToPlaylistModal } from '../components/AddToPlaylistModal';
import { SwipeableRecommendCard } from '../components/SwipeableRecommendCard';
import { usePlayer } from '../context/PlayerContext';
import {
  dismissRecommendation,
  getRecommendations,
  searchTracks as searchMusicTracks,
} from '../services/audioService';
import { Colors, Typography } from '../theme/catppuccin';
import { RecentTrack, Track } from '../types';

interface HomeScreenProps {
  searchQuery: string;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({ searchQuery }) => {
  const { playTrack, addToQueue, removeFromQueue, queue, recents, showToast, settings } = usePlayer();

  const [recommendations, setRecommendations] = useState<Track[]>([]);
  const [isLoadingRecs, setIsLoadingRecs] = useState<boolean>(true);
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [playlistTargetTrack, setPlaylistTargetTrack] = useState<Track | null>(null);

  // Load recommendations
  const loadRecommendations = useCallback(async () => {
    setIsLoadingRecs(true);
    try {
      const recs = await getRecommendations();
      setRecommendations(recs);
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

  // Recommendation Swipe Actions
  const handleSwipeLeftDismiss = async (track: Track) => {
    await dismissRecommendation(track.videoId);
    setRecommendations((prev) => prev.filter((t) => t.videoId !== track.videoId));
    showToast(`Dismissed "${track.title}"`);
  };

  const handleSwipeRightQueue = (track: Track) => {
    addToQueue(track);
    const queuedIndex = queue.length;
    setRecommendations((prev) => prev.filter((t) => t.videoId !== track.videoId));
    showToast(`Added "${track.title}" to queue`, 'Undo', () => {
      removeFromQueue(queuedIndex);
      setRecommendations((prev) => [track, ...prev]);
    });
  };

  const handleCardTap = (track: Track) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    playTrack(track, [track, ...recommendations]);
  };

  const handleRecentTap = (recent: RecentTrack) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const track: Track = {
      videoId: recent.videoId,
      title: recent.title,
      artist: recent.artist,
      artworkUrl: recent.artworkUrl,
      durationSec: recent.durationSec,
    };
    playTrack(track);
  };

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
            keyExtractor={(item) => item.videoId}
            contentContainerStyle={styles.searchList}
            renderItem={({ item }) => (
              <View style={styles.searchRow}>
                <TouchableOpacity
                  onPress={() => playTrack(item, searchResults)}
                  style={styles.searchMain}
                  activeOpacity={0.7}
                >
                  {item.artworkUrl ? (
                    <Image source={{ uri: item.artworkUrl }} style={styles.searchThumb} />
                  ) : (
                    <View style={[styles.searchThumb, styles.fallbackThumb]}>
                      <Music size={18} color={Colors.textMuted} />
                    </View>
                  )}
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
            {recents.map((item) => (
              <TouchableOpacity
                key={item.videoId}
                onPress={() => handleRecentTap(item)}
                style={styles.recentCard}
                activeOpacity={0.8}
              >
                {item.artworkUrl ? (
                  <Image source={{ uri: item.artworkUrl }} style={styles.recentImage} />
                ) : (
                  <View style={[styles.recentImage, styles.fallbackThumb]}>
                    <Music size={24} color={Colors.textMuted} />
                  </View>
                )}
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

      {/* 2. Recommended Section: Crate Digging Feed with Tinder Swipe Cards */}
      <View style={styles.section}>
        <View style={styles.recHeaderRow}>
          <View style={styles.badgeRow}>
            <Sparkles size={16} color={Colors.mauve} />
            <Text style={styles.sectionTitle}>Crate Digging</Text>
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
            <Text style={styles.emptyText}>You've dug through all current crates!</Text>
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

      {/* Target Modal for Crate Digging or Home */}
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
    marginTop: 16,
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
  crateSubtitle: {
    ...Typography.caption,
    color: Colors.textMuted,
    marginTop: 4,
    marginBottom: 16,
  },
  recentsStrip: {
    paddingVertical: 12,
    gap: 14,
  },
  recentCard: {
    width: 110,
  },
  recentImage: {
    width: 110,
    height: 110,
    borderRadius: 12,
    borderColor: Colors.border,
    borderWidth: 1,
    backgroundColor: Colors.surface,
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
  searchThumb: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: Colors.surfacePill,
  },
  fallbackThumb: {
    justifyContent: 'center',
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
