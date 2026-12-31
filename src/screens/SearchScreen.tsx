import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Disc3, Heart, ListPlus, Plus, Search as SearchIcon, X } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import * as VibeAudio from '../../modules/vibe-audio';
import { AddToPlaylistModal } from '../components/AddToPlaylistModal';
import { SongArtwork } from '../components/SongArtwork';
import { usePlayer } from '../context/PlayerContext';
import { useAppTheme } from '../hooks/useAppTheme';
import { useResponsive } from '../hooks/useResponsive';
import { searchTracks as searchMusicTracks } from '../services/audioService';
import { Colors, Typography } from '../theme/catppuccin';
import { Track } from '../types';
import { toFriendlyErrorMessage } from '../utils/errorMessages';

const VIBE_GENRES: { label: string; query: string; colors: [string, string] }[] = [
  { label: 'Dream Pop', query: 'Dream Pop', colors: ['#5B3A7D', '#2C1D42'] },
  { label: 'Indie Rock', query: 'Indie Rock', colors: ['#354F8C', '#1D294A'] },
  { label: 'Shoegaze', query: 'Shoegaze', colors: ['#7A3E5D', '#3B1E2E'] },
  { label: 'Psychedelic Soul', query: 'Psychedelic Soul', colors: ['#8C583A', '#42281A'] },
  { label: 'Bedroom Pop', query: 'Bedroom Pop', colors: ['#346E68', '#1A3835'] },
  { label: 'Chillwave', query: 'Chillwave', colors: ['#4C468A', '#242145'] },
  { label: 'Post-Punk', query: 'Post-Punk', colors: ['#6E3B4B', '#361B24'] },
  { label: 'Acoustic & Folk', query: 'Acoustic & Folk', colors: ['#4A6B4A', '#223322'] },
];

export const SearchScreen: React.FC = () => {
  const {
    playbackState,
    playTrack,
    addToQueue,
    addMultipleToQueue,
    isLiked,
    toggleLike,
    showToast,
    settings,
  } = usePlayer();
  const { colors } = useAppTheme();
  const { s, fs, vs } = useResponsive();

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [playlistTargetTrack, setPlaylistTargetTrack] = useState<Track | null>(null);
  const searchInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 60);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 350);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let isCancelled = false;
    async function runSearch() {
      const trimmed = debouncedQuery.trim();
      if (!trimmed) {
        setSearchResults([]);
        setIsSearching(false);
        return;
      }

      setIsSearching(true);
      try {
        const results = await searchMusicTracks(trimmed, settings.smartAudioMatch);
        if (!isCancelled) {
          setSearchResults(Array.isArray(results) ? results : []);
        }
      } catch (e) {
        console.warn('Search error', e);
        if (!isCancelled) {
          setSearchResults([]);
          showToast(toFriendlyErrorMessage(e, 'Could not search right now.'));
        }
      } finally {
        if (!isCancelled) {
          setIsSearching(false);
        }
      }
    }

    runSearch();
    return () => {
      isCancelled = true;
    };
  }, [debouncedQuery, settings.smartAudioMatch]);

  const handleTrackTap = useCallback(
    async (selectedTrack: Track) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      await playTrack(selectedTrack, [selectedTrack], 0);
    },
    [playTrack]
  );

  const formatDuration = (sec: number) => {
    const safeSec = Number.isFinite(sec) && sec > 0 ? sec : 0;
    const m = Math.floor(safeSec / 60);
    const s = Math.floor(safeSec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.canvas }]}>
      {/* Top Search Header */}
      <View style={[styles.header, { paddingHorizontal: s(18), paddingTop: vs(12), paddingBottom: vs(10) }]}>
        <Text style={[styles.headerTitle, { color: colors.textPrimary, fontSize: fs(26), marginBottom: vs(10) }]}>Search</Text>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.surface, borderColor: colors.border, height: s(44), paddingHorizontal: s(13) },
          ]}
        >
          <SearchIcon size={s(18)} color={colors.textSecondary} />
          <TextInput
            ref={searchInputRef}
            autoFocus
            style={[styles.input, { color: colors.textPrimary, fontSize: fs(15) }]}
            placeholder="What do you want to listen to?"
            placeholderTextColor={colors.textMuted}
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
          />
          {query.length > 0 && (
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setQuery('');
                setDebouncedQuery('');
              }}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={styles.clearBtn}
            >
              <X size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {debouncedQuery.trim().length === 0 ? (
        <ScrollView
          contentContainerStyle={[styles.browseContent, { paddingHorizontal: s(18), paddingBottom: vs(180) }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={[styles.sectionTitle, { color: colors.textPrimary, fontSize: fs(16), marginBottom: vs(10) }]}>Explore Vibes</Text>
          <View style={[styles.genreGrid, { gap: s(10) }]}>
            {VIBE_GENRES.map((item) => (
              <TouchableOpacity
                key={item.label}
                style={styles.genreCardWrap}
                activeOpacity={0.85}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  setQuery(item.query);
                  setDebouncedQuery(item.query);
                }}
              >
                <LinearGradient
                  colors={item.colors}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.genreCard, { height: vs(88), padding: s(13) }]}
                >
                  <Text style={[styles.genreLabel, { fontSize: fs(14.5) }]} numberOfLines={2}>
                    {item.label}
                  </Text>
                  <View style={styles.genreIconBubble}>
                    <Disc3 size={s(26)} color="rgba(255, 255, 255, 0.28)" />
                  </View>
                </LinearGradient>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      ) : isSearching ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.mauve} />
          <Text style={[styles.centerText, { color: colors.textSecondary }]}>Searching tracks...</Text>
        </View>
      ) : searchResults.length === 0 ? (
        <View style={styles.centerBox}>
          <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>No matching songs found</Text>
          <Text style={[styles.centerText, { color: colors.textSecondary }]}>
            Try a different song title or artist name.
          </Text>
        </View>
      ) : (
        <FlatList
          data={searchResults}
          keyExtractor={(item, idx) => `${item.videoId}_${idx}`}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          contentContainerStyle={styles.resultsList}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          renderItem={({ item }) => {
            const isCurrent = playbackState.currentTrack?.videoId === item.videoId;
            const liked = isLiked(item.videoId);
            return (
              <View
                style={[
                  styles.trackRow,
                  { backgroundColor: colors.canvasAlt, borderColor: colors.borderSubtle },
                  isCurrent && { borderColor: colors.borderAccent, backgroundColor: colors.mauveGlow },
                ]}
              >
                <TouchableOpacity
                  onPress={() => handleTrackTap(item)}
                  style={styles.trackMain}
                  activeOpacity={0.75}
                >
                  <SongArtwork uri={item.artworkUrl} size={s(48)} borderRadius={8} />
                  <View style={styles.trackMeta}>
                    <Text
                      style={[
                        styles.trackTitle,
                        { color: colors.textPrimary, fontSize: fs(14.5) },
                        isCurrent && { color: colors.peach },
                      ]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text
                      style={[styles.trackArtist, { color: colors.textSecondary, fontSize: fs(12) }]}
                      numberOfLines={1}
                    >
                      {item.artist} • {formatDuration(item.durationSec)}
                    </Text>
                  </View>
                </TouchableOpacity>

                <View style={styles.trackActions}>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      void toggleLike(item);
                    }}
                    style={styles.actionBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel={liked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
                  >
                    <Heart
                      size={18}
                      color={liked ? colors.mauve : colors.textSecondary}
                      fill={liked ? colors.mauve : 'none'}
                    />
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      setPlaylistTargetTrack(item);
                    }}
                    style={styles.actionBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Add to playlist"
                  >
                    <ListPlus size={19} color={colors.peach} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      addToQueue(item);
                      showToast(`Added "${item.title}" to Up Next`);
                    }}
                    style={styles.actionBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Add to queue"
                  >
                    <Plus size={19} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
        />
      )}

      <AddToPlaylistModal
        visible={!!playlistTargetTrack}
        onClose={() => setPlaylistTargetTrack(null)}
        track={playlistTargetTrack}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.canvas,
  },
  header: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 12,
  },
  headerTitle: {
    ...Typography.heroTitle,
    marginBottom: 12,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 12,
    height: 46,
    paddingHorizontal: 14,
    gap: 10,
  },
  input: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '500',
    paddingVertical: 0,
  },
  clearBtn: {
    padding: 4,
  },
  browseContent: {
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 180,
  },
  sectionTitle: {
    ...Typography.titleMedium,
    fontSize: 16,
    marginBottom: 12,
  },
  genreGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  genreCardWrap: {
    width: '48%',
  },
  genreCard: {
    height: 92,
    borderRadius: 14,
    padding: 14,
    justifyContent: 'space-between',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  genreLabel: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  genreIconBubble: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    transform: [{ rotate: '18deg' }],
  },
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
    paddingBottom: 100,
  },
  emptyTitle: {
    ...Typography.titleMedium,
    marginBottom: 6,
  },
  centerText: {
    ...Typography.caption,
    marginTop: 10,
    textAlign: 'center',
  },
  resultsList: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 180,
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.canvasAlt,
    borderColor: Colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    padding: 8,
    marginBottom: 8,
  },
  trackRowActive: {
    borderColor: Colors.borderAccent,
    backgroundColor: 'rgba(203, 166, 247, 0.08)',
  },
  trackMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  trackMeta: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  trackTitle: {
    ...Typography.titleMedium,
    fontSize: 14.5,
  },
  trackArtist: {
    ...Typography.caption,
    marginTop: 2,
  },
  trackActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  actionBtn: {
    padding: 8,
  },
});
