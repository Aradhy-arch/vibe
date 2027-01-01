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
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  SharedValue,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  ChevronDown,
  ChevronUp,
  GripVertical,
  Heart,
  ListMusic,
  ListPlus,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Search as SearchIcon,
  Settings as SettingsIcon,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import * as VibeAudio from '../../modules/vibe-audio';
import { AddToPlaylistModal } from '../components/AddToPlaylistModal';
import { DownloadsBadge } from '../components/DownloadsBadge';
import { LikedSongsBadge } from '../components/LikedSongsBadge';
import { SongArtwork } from '../components/SongArtwork';
import {
  getRecommendCardHeight,
  SwipeableRecommendCard,
} from '../components/SwipeableRecommendCard';
import { VibeLogo } from '../components/VibeLogo';
import { usePlayer } from '../context/PlayerContext';
import { getAppProfile, getCachedHomeRecommendations, setCachedHomeRecommendations } from '../db/database';
import { useAppTheme } from '../hooks/useAppTheme';
import { useResponsive } from '../hooks/useResponsive';
import { scheduleBackgroundCloudSync } from '../services/cloudSyncService';
import { getRotatingGreeting } from '../utils/greetings';
import {
  dismissRecommendation,
  getRecommendations,
  recordSwipeAction,
} from '../services/audioService';
import { Colors, Typography } from '../theme/catppuccin';
import { Playlist, RecentTrack, Track } from '../types';

interface HomeScreenProps {
  onOpenSettings: () => void;
  onOpenSearch: () => void;
  onOpenPlaylist: (playlist: Playlist) => void;
  onOpenLikedSongs: () => void;
  onOpenDownloads: () => void;
}

type HomeFilter = 'all' | 'discover' | 'queue';

interface SwipeableQueueRowProps {
  track: Track;
  idx: number;
  actualQueueIndex: number;
  totalUpNext: number;
  rowHeight: number;
  screenWidth: number;
  artSize: number;
  titleFontSize: number;
  artistFontSize: number;
  activeDragIdx: SharedValue<number>;
  dragTargetIdx: SharedValue<number>;
  dragTranslationY: SharedValue<number>;
  onDragStateChange: (draggingIdx: number) => void;
  onReorder: (from: number, to: number) => void;
  onPressTrack: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
}

const triggerHomeQueueHaptic = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
};

const SwipeableQueueRow: React.FC<SwipeableQueueRowProps> = ({
  track,
  idx,
  totalUpNext,
  rowHeight,
  screenWidth,
  artSize,
  titleFontSize,
  artistFontSize,
  activeDragIdx,
  dragTargetIdx,
  dragTranslationY,
  onDragStateChange,
  onReorder,
  onPressTrack,
  onMoveUp,
  onMoveDown,
  onRemove,
}) => {
  const translateX = useSharedValue(0);
  const removedRef = useRef(false);
  const dismissThreshold = Math.min(-screenWidth * 0.28, -90);
  const rowStep = rowHeight + 8;

  useEffect(() => {
    removedRef.current = false;
    translateX.value = 0;
  }, [track.videoId, translateX]);

  const triggerRemove = useCallback(() => {
    if (removedRef.current) return;
    removedRef.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onRemove();
  }, [onRemove]);

  const pan = Gesture.Pan()
    .activeOffsetX([-14, 14])
    .failOffsetY([-12, 12])
    .onUpdate((e) => {
      // Swipe-left to remove only; disallow swipe-right movement
      translateX.value = Math.min(0, e.translationX);
    })
    .onEnd(() => {
      if (translateX.value <= dismissThreshold) {
        translateX.value = withTiming(-screenWidth, { duration: 190 }, (finished) => {
          'worklet';
          if (finished) {
            runOnJS(triggerRemove)();
          }
        });
      } else {
        translateX.value = withSpring(0, { damping: 18, stiffness: 200 });
      }
    });

  const dragGesture = Gesture.Pan()
    .activeOffsetY([-4, 4])
    .failOffsetX([-20, 20])
    .onStart(() => {
      activeDragIdx.value = idx;
      dragTargetIdx.value = idx;
      dragTranslationY.value = 0;
      runOnJS(onDragStateChange)(idx);
      runOnJS(triggerHomeQueueHaptic)();
    })
    .onUpdate((e) => {
      const minY = -idx * rowStep;
      const maxY = (totalUpNext - 1 - idx) * rowStep;
      const clampedY = Math.max(minY, Math.min(e.translationY, maxY));
      dragTranslationY.value = clampedY;
      const nextTarget = Math.max(
        0,
        Math.min(totalUpNext - 1, Math.round(idx + clampedY / rowStep))
      );
      if (nextTarget !== dragTargetIdx.value) {
        dragTargetIdx.value = nextTarget;
        runOnJS(triggerHomeQueueHaptic)();
      }
    })
    .onFinalize(() => {
      const from = activeDragIdx.value;
      const to = dragTargetIdx.value;
      activeDragIdx.value = -1;
      dragTargetIdx.value = -1;
      dragTranslationY.value = 0;
      runOnJS(onDragStateChange)(-1);
      if (from === idx && to !== -1 && from !== to) {
        runOnJS(onReorder)(from, to);
      }
    });

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const dragRowStyle = useAnimatedStyle(() => {
    const active = activeDragIdx.value;
    const target = dragTargetIdx.value;
    if (active === idx) {
      return {
        transform: [{ translateY: dragTranslationY.value }, { scale: 1.02 }],
        zIndex: 50,
        elevation: 6,
      };
    }
    let shift = 0;
    if (active !== -1 && target !== -1) {
      if (active < target && idx > active && idx <= target) {
        shift = -rowStep;
      } else if (active > target && idx >= target && idx < active) {
        shift = rowStep;
      }
    }
    return {
      transform: [
        { translateY: active === -1 ? 0 : withTiming(shift, { duration: 140 }) },
        { scale: 1 },
      ],
      zIndex: 1,
      elevation: 0,
    };
  });

  return (
    <Animated.View style={dragRowStyle}>
      <View style={[styles.swipeRowContainer, { height: rowHeight }]}>
        <View style={styles.swipeDeleteBackdrop} pointerEvents="none">
          <Trash2 size={16} color={Colors.red} />
          <Text style={styles.swipeDeleteText}>Remove</Text>
        </View>

        <GestureDetector gesture={pan}>
          <Animated.View style={[styles.upNextRow, { height: rowHeight }, rowStyle]}>
            <TouchableOpacity
              style={styles.upNextMain}
              onPress={onPressTrack}
              activeOpacity={0.75}
            >
              <SongArtwork uri={track.artworkUrl} size={artSize} borderRadius={8} />
              <View style={styles.upNextMeta}>
                <Text style={[styles.upNextTitle, { fontSize: titleFontSize }]} numberOfLines={1}>
                  {track.title}
                </Text>
                <Text style={[styles.upNextArtist, { fontSize: artistFontSize }]} numberOfLines={1}>
                  {track.artist}
                </Text>
              </View>
            </TouchableOpacity>

            <View style={styles.upNextActions}>
              {idx > 0 && (
                <TouchableOpacity onPress={onMoveUp} style={styles.reorderBtn}>
                  <ChevronUp size={17} color={Colors.mauve} />
                </TouchableOpacity>
              )}
              {idx < totalUpNext - 1 && (
                <TouchableOpacity onPress={onMoveDown} style={styles.reorderBtn}>
                  <ChevronDown size={17} color={Colors.textSecondary} />
                </TouchableOpacity>
              )}
              <GestureDetector gesture={dragGesture}>
                <View style={styles.reorderBtn} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                  <GripVertical size={16} color={Colors.textMuted} />
                </View>
              </GestureDetector>
              <TouchableOpacity onPress={onRemove} style={styles.reorderBtn}>
                <X size={16} color={Colors.textMuted} />
              </TouchableOpacity>
            </View>
          </Animated.View>
        </GestureDetector>
      </View>
    </Animated.View>
  );
};

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onOpenSettings,
  onOpenSearch,
  onOpenPlaylist,
  onOpenLikedSongs,
  onOpenDownloads,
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
    playlists,
    likedTracks,
    downloadedTracks,
    settings,
    isLiked,
    toggleLike,
    showToast,
  } = usePlayer();
  const { colors, isNewYear } = useAppTheme();
  const { width, height, s, fs, vs, isCompact } = useResponsive();
  const horizontalPadding = s(18);
  const actionRowWidth = Math.max(240, width - horizontalPadding * 2);
  const actionRowGap = isCompact ? s(6) : s(8);
  const deckCircleSize = Math.min(
    s(42),
    Math.floor((actionRowWidth - actionRowGap * 4) * 0.14)
  );
  const deckIconSize = Math.max(15, Math.round(deckCircleSize * 0.45));
  const cardStackHeight = getRecommendCardHeight(width, height, s) + vs(26);

  // Dynamic action button sizing based on available width
  const useWindowDimensions = require('react-native').useWindowDimensions;
  const windowWidth = useWindowDimensions().width;
  const isNarrowScreen = windowWidth < 380;
  const adaptiveCircleSize = isNarrowScreen ? s(38) : deckCircleSize;
  const adaptiveIconSize = isNarrowScreen ? Math.max(14, Math.round(adaptiveCircleSize * 0.4)) : deckIconSize;
  const adaptiveActionGap = isNarrowScreen ? s(6) : actionRowGap;

  const [recommendations, setRecommendations] = useState<Track[]>([]);
  const [isLoadingRecs, setIsLoadingRecs] = useState<boolean>(true);
  const [isRefreshingCrate, setIsRefreshingCrate] = useState<boolean>(false);
  const [crateEmptyNotice, setCrateEmptyNotice] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [activeFilter, setActiveFilter] = useState<HomeFilter>('all');
  const [draggingQueueIdx, setDraggingQueueIdx] = useState<number>(-1);
  const activeQueueDragIdx = useSharedValue(-1);
  const targetQueueDragIdx = useSharedValue(-1);
  const queueDragTranslationY = useSharedValue(0);
  const [playlistTargetTrack, setPlaylistTargetTrack] = useState<Track | null>(null);
  const [likedThisSession, setLikedThisSession] = useState<Track[]>([]);
  const [displayName, setDisplayName] = useState<string>('');
  const [greetingSeed, setGreetingSeed] = useState<number>(() => Math.floor(Math.random() * 4));
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLoadingRecsRef = useRef<boolean>(false);
  const refreshRotation = useSharedValue(0);

  useEffect(() => {
    if (isRefreshingCrate) {
      refreshRotation.value = 0;
      refreshRotation.value = withRepeat(
        withTiming(360, { duration: 750, easing: Easing.linear }),
        -1,
        false
      );
    } else {
      cancelAnimation(refreshRotation);
      refreshRotation.value = 0;
    }
  }, [isRefreshingCrate, refreshRotation]);

  const refreshSpinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${refreshRotation.value}deg` }],
  }));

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

  const loadRecommendations = useCallback(async (replaceExisting: boolean = false) => {
    if (isLoadingRecsRef.current) return;
    isLoadingRecsRef.current = true;
    setIsLoadingRecs(true);
    if (replaceExisting) {
      setIsRefreshingCrate(true);
    }
    setCrateEmptyNotice(null);

    try {
      const currentDeck = recommendationsRef.current;
      const existingDeckIds =
        currentDeck.length > 0 ? new Set(currentDeck.map((t) => t.videoId)) : undefined;

      const recs = await getRecommendations(undefined, currentTrackIdRef.current, existingDeckIds);
      if (recs && recs.length > 0) {
        if (replaceExisting) {
          setRecommendations(recs);
          setCachedHomeRecommendations(recs).catch(() => {});
        } else {
          setRecommendations((prev) => {
            if (prev.length === 0) {
              setCachedHomeRecommendations(recs).catch(() => {});
              return recs;
            }
            const existingIds = new Set(prev.map((t) => t.videoId));
            const uniqueToAdd = recs.filter((t) => !existingIds.has(t.videoId));
            const merged = [...prev, ...uniqueToAdd];
            setCachedHomeRecommendations(merged).catch(() => {});
            return merged;
          });
        }
        VibeAudio.setRecommendedTrack(recs[0]).catch(() => {});
      } else if (replaceExisting) {
        setRecommendations([]);
        setCrateEmptyNotice(
          'No fresh tracks found right now. Try again in a moment or reset dismissed history in Settings.'
        );
      } else if (currentDeck.length === 0) {
        setCrateEmptyNotice('No tracks available right now. Tap Refresh Crate to try again.');
      }
    } catch (e) {
      console.warn('Failed to load recommendations', e);
      if (replaceExisting && recommendationsRef.current.length === 0) {
        setCrateEmptyNotice('Could not reach music service right now. Tap Refresh Crate to retry.');
      } else if (replaceExisting) {
        showToast('Could not refresh crate right now');
      }
    } finally {
      isLoadingRecsRef.current = false;
      setIsLoadingRecs(false);
      setIsRefreshingCrate(false);
      setIsRefreshing(false);
    }
  }, [showToast]);

  const handleRefreshCrate = useCallback(() => {
    if (isLoadingRecsRef.current) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    void loadRecommendations(true);
  }, [loadRecommendations]);

  useEffect(() => {
    let active = true;
    getCachedHomeRecommendations()
      .then((cached) => {
        if (active && cached.length > 0 && recommendationsRef.current.length === 0) {
          setRecommendations(cached);
          setIsLoadingRecs(false);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) {
          void loadRecommendations(false);
        }
      });
    return () => {
      active = false;
    };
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
  const upNextKeys = React.useMemo(() => {
    const counts = new Map<string, number>();
    return upNextTracks.map((t) => {
      const c = counts.get(t.videoId) || 0;
      counts.set(t.videoId, c + 1);
      return c === 0 ? t.videoId : `${t.videoId}__${c}`;
    });
  }, [upNextTracks]);
  const topCard = recommendations[0];
  const shelfTracks = recommendations.slice(3, 15);
  const pinnedPlaylists = playlists.filter((pl) =>
    (settings.pinnedPlaylistIds || []).includes(pl.id)
  );
  const hasPinnedCollections = settings.pinLikedToHome || settings.pinDownloadsToHome;
  const hasAnyPinned = hasPinnedCollections || pinnedPlaylists.length > 0;

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.canvas }]}
      contentContainerStyle={{ paddingBottom: vs(170) }}
      scrollEnabled={draggingQueueIdx === -1}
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
            loadRecommendations(true);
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
        style={[
          styles.heroGradient,
          { paddingHorizontal: s(18), paddingTop: vs(14), paddingBottom: vs(10) },
        ]}
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1, marginRight: s(10) }}>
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
              <VibeLogo size={s(16)} />
              <Text style={[styles.brandBadgeText, { color: colors.mauve, fontSize: fs(11) }]}>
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
            <Text
              style={[
                styles.greetingText,
                { color: colors.textPrimary, fontSize: fs(21), lineHeight: Math.round(fs(26)) },
              ]}
              numberOfLines={2}
            >
              {getRotatingGreeting(displayName, greetingSeed, isNewYear)}
            </Text>
          </View>

          <View style={[styles.headerActions, { gap: s(8) }]}>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onOpenSearch();
              }}
              style={[
                styles.iconCircle,
                {
                  width: s(38),
                  height: s(38),
                  borderRadius: s(19),
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
              accessibilityLabel="Search music"
            >
              <SearchIcon size={s(18)} color={colors.textPrimary} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onOpenSettings();
              }}
              style={[
                styles.iconCircle,
                {
                  width: s(38),
                  height: s(38),
                  borderRadius: s(19),
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
              accessibilityLabel="Settings"
            >
              <SettingsIcon size={s(18)} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Quick Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.chipRow, { marginTop: vs(12), gap: s(8) }]}
        >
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
                  {
                    paddingVertical: vs(6.5),
                    paddingHorizontal: s(13),
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                  active && {
                    backgroundColor: colors.mauveGlow,
                    borderColor: isNewYear ? 'rgba(249, 226, 175, 0.42)' : colors.mauve,
                  },
                ]}
                activeOpacity={0.8}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.filterChipText,
                    { color: colors.textSecondary, fontSize: fs(12.5) },
                    active && { color: colors.mauve, fontWeight: '700' },
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </LinearGradient>

      {/* 1. Spotify-Style 2-Column Recent Songs Grid (Liked Songs removed from top grid) */}
      {activeFilter === 'all' && recents.length > 0 && (
        <View style={[styles.section, { marginTop: vs(12), paddingHorizontal: s(18) }]}>
          <View style={[styles.quickGrid, { gap: s(8) }]}>
            {[0, 1].map((colIdx) => {
              const colItems = recents.slice(0, 6).filter((_, idx) => idx % 2 === colIdx);
              if (colItems.length === 0) return <View key={colIdx} style={styles.quickColumn} />;
              return (
                <View key={colIdx} style={[styles.quickColumn, { gap: s(8) }]}>
                  {colItems.map((item, rowIdx) => {
                    const isPlayingThis = playbackState.currentTrack?.videoId === item.videoId;
                    return (
                      <TouchableOpacity
                        key={`${item.videoId}_${colIdx}_${rowIdx}`}
                        onPress={() => handleRecentTap(item)}
                        style={[
                          styles.quickTile,
                          {
                            height: s(52),
                            borderRadius: s(10),
                            backgroundColor: colors.surface,
                            borderColor: colors.borderSubtle,
                          },
                          isPlayingThis && {
                            borderColor: colors.borderAccent,
                            backgroundColor: colors.mauveGlow,
                          },
                        ]}
                        activeOpacity={0.82}
                      >
                        <SongArtwork uri={item.artworkUrl} size={s(50)} borderRadius={0} iconSize={s(20)} />
                        <View style={[styles.quickTileMeta, { paddingHorizontal: s(8) }]}>
                          <Text
                            style={[
                              styles.quickTileTitle,
                              { color: colors.textPrimary, fontSize: fs(12) },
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

      {/* Optional Pinned Sections (Special Collections separated from Pinned Playlists) */}
      {activeFilter === 'all' && hasAnyPinned && (
        <View style={[styles.section, { marginTop: vs(14), paddingHorizontal: s(18) }]}>
          <View style={[styles.sectionHeaderRow, { marginBottom: vs(10) }]}>
            <View style={styles.badgeRow}>
              <Pin size={s(15)} color={colors.mauve} />
              <Text style={[styles.sectionTitle, { color: colors.textPrimary, fontSize: fs(16.5) }]}>
                Pinned
              </Text>
            </View>
          </View>

          {hasPinnedCollections && (
            <View style={[styles.quickGrid, { gap: s(8), marginBottom: pinnedPlaylists.length > 0 ? vs(8) : 0 }]}>
              {settings.pinLikedToHome && (
                <TouchableOpacity
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    onOpenLikedSongs();
                  }}
                  style={[
                    styles.pinnedTile,
                    {
                      height: s(56),
                      borderRadius: s(12),
                      backgroundColor: colors.surface,
                      borderColor: colors.borderSubtle,
                    },
                  ]}
                  activeOpacity={0.82}
                >
                  <LikedSongsBadge size={s(54)} borderRadius={0} iconSize={s(21)} />
                  <View style={[styles.quickTileMeta, { paddingHorizontal: s(10) }]}>
                    <Text
                      style={[styles.quickTileTitle, { color: colors.textPrimary, fontSize: fs(13) }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                      ellipsizeMode="tail"
                    >
                      Liked Songs
                    </Text>
                    <Text
                      style={{ color: colors.textSecondary, fontSize: fs(11), marginTop: 1 }}
                      numberOfLines={1}
                    >
                      {likedTracks.length} {likedTracks.length === 1 ? 'track' : 'tracks'}
                    </Text>
                  </View>
                </TouchableOpacity>
              )}

              {settings.pinDownloadsToHome && (
                <TouchableOpacity
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    onOpenDownloads();
                  }}
                  style={[
                    styles.pinnedTile,
                    {
                      height: s(56),
                      borderRadius: s(12),
                      backgroundColor: colors.surface,
                      borderColor: colors.borderSubtle,
                    },
                  ]}
                  activeOpacity={0.82}
                >
                  <DownloadsBadge size={s(54)} borderRadius={0} iconSize={s(21)} />
                  <View style={[styles.quickTileMeta, { paddingHorizontal: s(10) }]}>
                    <Text
                      style={[styles.quickTileTitle, { color: colors.textPrimary, fontSize: fs(13) }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                      ellipsizeMode="tail"
                    >
                      Downloads
                    </Text>
                    <Text
                      style={{ color: colors.textSecondary, fontSize: fs(11), marginTop: 1 }}
                      numberOfLines={1}
                    >
                      {downloadedTracks.length} {downloadedTracks.length === 1 ? 'track' : 'tracks'}
                    </Text>
                  </View>
                </TouchableOpacity>
              )}
            </View>
          )}

          {pinnedPlaylists.length > 0 && (
            <View style={[styles.pinnedPlaylistGrid, { gap: s(8) }]}>
              {pinnedPlaylists.map((pl) => (
                <TouchableOpacity
                  key={pl.id}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    onOpenPlaylist(pl);
                  }}
                  style={[
                    styles.pinnedPlaylistTile,
                    {
                      height: s(54),
                      borderRadius: s(12),
                      backgroundColor: colors.surface,
                      borderColor: colors.borderSubtle,
                    },
                  ]}
                  activeOpacity={0.82}
                >
                  <SongArtwork
                    uri={pl.artworkPreviews?.[0] || ''}
                    size={s(52)}
                    borderRadius={0}
                    iconSize={s(20)}
                  />
                  <View style={[styles.quickTileMeta, { paddingHorizontal: s(10) }]}>
                    <Text
                      style={[styles.quickTileTitle, { color: colors.textPrimary, fontSize: fs(13) }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                      ellipsizeMode="tail"
                    >
                      {pl.name}
                    </Text>
                    <Text
                      style={{ color: colors.textSecondary, fontSize: fs(11), marginTop: 1 }}
                      numberOfLines={1}
                    >
                      {pl.trackCount || 0} {(pl.trackCount || 0) === 1 ? 'track' : 'tracks'}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>
      )}

      {/* 2. Up Next Queue Shelf (Strictly inside Up Next tab, removed from main Home) */}
      {activeFilter === 'queue' && upNextTracks.length > 0 && (
        <View style={[styles.section, { marginTop: vs(14), paddingHorizontal: s(18) }]}>
          <View style={[styles.sectionHeaderRow, { marginBottom: vs(10) }]}>
            <View style={styles.badgeRow}>
              <ListMusic size={s(17)} color={colors.mauve} />
              <Text style={[styles.sectionTitle, { color: colors.textPrimary, fontSize: fs(17) }]}>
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
              <Text style={[styles.clearQueueText, { color: colors.mauve, fontSize: fs(12) }]}>
                Clear
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.upNextList}>
            {upNextTracks.map((track, idx) => {
              const actualQueueIndex = safeQueueIndex + 1 + idx;
              const queueArtSize = s(44);
              const queueRowHeight = queueArtSize + 18;
              return (
                <SwipeableQueueRow
                  key={upNextKeys[idx] || `${track.videoId}_${idx}`}
                  track={track}
                  idx={idx}
                  actualQueueIndex={actualQueueIndex}
                  totalUpNext={upNextTracks.length}
                  rowHeight={queueRowHeight}
                  screenWidth={width}
                  artSize={queueArtSize}
                  titleFontSize={fs(13.5)}
                  artistFontSize={fs(11.5)}
                  activeDragIdx={activeQueueDragIdx}
                  dragTargetIdx={targetQueueDragIdx}
                  dragTranslationY={queueDragTranslationY}
                  onDragStateChange={setDraggingQueueIdx}
                  onReorder={(from, to) => reorderQueue(safeQueueIndex + 1 + from, safeQueueIndex + 1 + to)}
                  onPressTrack={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    playTrack(track, queue, actualQueueIndex);
                  }}
                  onMoveUp={() => reorderQueue(actualQueueIndex, actualQueueIndex - 1)}
                  onMoveDown={() => reorderQueue(actualQueueIndex, actualQueueIndex + 1)}
                  onRemove={() => removeFromQueue(actualQueueIndex)}
                />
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
        <View style={[styles.section, { marginTop: vs(14), paddingHorizontal: s(18) }]}>
          <View style={[styles.sectionHeaderRow, { marginBottom: vs(10) }]}>
            <View style={styles.badgeRow}>
              <Sparkles size={s(16)} color={colors.mauve} />
              <Text style={[styles.sectionTitle, { color: colors.textPrimary, fontSize: fs(17) }]}>
                {isNewYear ? '2027 Vibes' : (() => {
                  const h = new Date().getHours();
                  if (h >= 5 && h < 12) return 'Morning Vibes';
                  if (h >= 12 && h < 17) return 'Afternoon Vibes';
                  if (h >= 17 && h < 22) return 'Evening Vibes';
                  return 'Late Night Vibes';
                })()}
              </Text>
            </View>
            <TouchableOpacity
              onPress={handleRefreshCrate}
              disabled={isLoadingRecs || isRefreshingCrate}
              style={styles.refreshIconBtn}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityLabel="Refresh crate"
            >
              <Animated.View style={refreshSpinStyle}>
                <RefreshCw
                  size={s(16)}
                  color={isRefreshingCrate ? colors.mauve : colors.textSecondary}
                />
              </Animated.View>
            </TouchableOpacity>
          </View>

          {isRefreshingCrate || (isLoadingRecs && recommendations.length === 0) ? (
            <View
              style={[
                styles.cardLoadingContainer,
                {
                  height: cardStackHeight,
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderWidth: 1,
                  borderRadius: s(20),
                },
              ]}
            >
              <ActivityIndicator size="large" color={colors.mauve} />
              <Text style={[styles.emptyText, { color: colors.textSecondary, marginTop: vs(12), fontSize: fs(13) }]}>
                {isRefreshingCrate ? 'Refreshing crate...' : 'Loading picks...'}
              </Text>
            </View>
          ) : recommendations.length === 0 ? (
            <View
              style={[
                styles.cardEmptyContainer,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                {crateEmptyNotice
                  ? crateEmptyNotice
                  : isNewYear
                    ? "You've spun through the 2027 crate!"
                    : "You've explored the current crate!"}
              </Text>
              <TouchableOpacity
                onPress={handleRefreshCrate}
                style={[styles.reloadBtn, { backgroundColor: colors.mauve }]}
                activeOpacity={0.8}
              >
                <Text style={[styles.reloadBtnText, { color: colors.canvas }]}>Refresh Crate</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={[styles.cardStackContainer, { height: cardStackHeight }]}>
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
                <View style={[styles.crateBottomSection, { marginTop: vs(4), gap: vs(10) }]}>
                  <View style={[styles.crateActionRow, { gap: s(8) }]}>
                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                        handleSwipeLeftDismiss(topCard);
                      }}
                      style={[
                        styles.crateBtn,
                        styles.crateSkipBtn,
                        { paddingVertical: vs(10), paddingHorizontal: s(6), gap: s(4), borderRadius: s(12) },
                      ]}
                      activeOpacity={0.82}
                    >
                      <X size={s(15)} color={Colors.red} />
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.82}
                        style={[styles.crateBtnText, { color: Colors.red, fontSize: fs(12.5) }]}
                      >
                        Skip
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => handlePreview10s(topCard)}
                      style={[
                        styles.crateBtn,
                        { paddingVertical: vs(10), paddingHorizontal: s(6), gap: s(4), borderRadius: s(12) },
                      ]}
                      activeOpacity={0.82}
                    >
                      <Play size={s(13.5)} color={Colors.textPrimary} fill={Colors.textPrimary} />
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.82}
                        style={[styles.crateBtnText, { fontSize: fs(12.5) }]}
                      >
                        {isCompact ? 'Preview' : 'Preview 10s'}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                        handleSwipeRightLike(topCard);
                      }}
                      style={[
                        styles.crateBtn,
                        styles.crateLikeBtn,
                        { paddingVertical: vs(10), paddingHorizontal: s(6), gap: s(4), borderRadius: s(12) },
                      ]}
                      activeOpacity={0.85}
                    >
                      <Heart size={s(14.5)} color="#FFFFFF" fill="#FFFFFF" />
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.82}
                        style={[styles.crateBtnText, { color: '#FFFFFF', fontSize: fs(12.5) }]}
                      >
                        {isCompact ? 'Like' : 'I Like This'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View
                    style={[
                      styles.insightPill,
                      { paddingVertical: vs(8), paddingHorizontal: s(11), borderRadius: s(12) },
                    ]}
                  >
                    <Sparkles size={s(13)} color={Colors.mauve} />
                    <Text style={[styles.insightPillText, { fontSize: fs(11.5) }]} numberOfLines={1}>
                      {topCard.isExploratory
                        ? isNewYear
                          ? '2027 explore • Broadens your taste profile'
                          : 'Explore pick • Broadens your taste profile'
                        : topCard.genre
                          ? `${isNewYear ? '2027 Vibes' : 'Picked for you'} • Matches your ${topCard.genre} taste`
                          : isNewYear
                            ? '2027 Vibes • Fresh picks tailored to your taste'
                            : 'Picked for you • Based on your listening & likes'}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.likedSessionCard,
                      { padding: s(11), borderRadius: s(14), gap: vs(7) },
                    ]}
                  >
                    <View style={styles.likedSessionHeader}>
                      <Text style={[styles.likedSessionTitle, { fontSize: fs(12) }]}>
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
                            <Text style={[styles.likedChipText, { fontSize: fs(11.5) }]} numberOfLines={1}>
                              {item.title}
                            </Text>
                          </View>
                        ))}
                      </ScrollView>
                    ) : (
                      <Text style={[styles.likedEmptyHint, { fontSize: fs(11.5) }]}>
                        Swipe right or tap {isCompact ? 'Like' : 'I Like This'} to train future crate picks.
                      </Text>
                    )}
                  </View>
                </View>
              ) : (
                topCard && (
                  <View style={[styles.deckActionBar, { gap: adaptiveActionGap }]}>
                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                        handleSwipeLeftDismiss(topCard);
                      }}
                      style={[
                        styles.deckActionCircle,
                        styles.deckSkipBtn,
                        {
                          width: adaptiveCircleSize,
                          height: adaptiveCircleSize,
                          borderRadius: adaptiveCircleSize / 2,
                          flexShrink: 1,
                        },
                      ]}
                      accessibilityLabel="Skip track"
                    >
                      <X size={adaptiveIconSize} color={Colors.red} />
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                        setPlaylistTargetTrack(topCard);
                      }}
                      style={[
                        styles.deckActionCircle,
                        {
                          width: adaptiveCircleSize,
                          height: adaptiveCircleSize,
                          borderRadius: adaptiveCircleSize / 2,
                          flexShrink: 1,
                        },
                      ]}
                      accessibilityLabel="Add to playlist"
                    >
                      <ListPlus size={adaptiveIconSize} color={Colors.textPrimary} />
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                        void toggleLike(topCard);
                      }}
                      style={[
                        styles.deckActionCircle,
                        {
                          width: adaptiveCircleSize,
                          height: adaptiveCircleSize,
                          borderRadius: adaptiveCircleSize / 2,
                          flexShrink: 1,
                        },
                        isLiked(topCard.videoId) && {
                          borderColor: colors.mauve,
                          backgroundColor: colors.mauveGlow,
                        },
                      ]}
                      accessibilityLabel={isLiked(topCard.videoId) ? 'Unlike track' : 'Like track'}
                    >
                      <Heart
                        size={adaptiveIconSize}
                        color={isLiked(topCard.videoId) ? colors.mauve : colors.textPrimary}
                        fill={isLiked(topCard.videoId) ? colors.mauve : 'none'}
                      />
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => handleCardTap(topCard)}
                      style={[
                        styles.deckPlayPill,
                        {
                          paddingVertical: vs(10),
                          paddingHorizontal: isCompact ? s(10) : s(14),
                          gap: s(5),
                          flexShrink: 1,
                          minWidth: 0,
                        },
                      ]}
                      activeOpacity={0.85}
                    >
                      <Play size={s(14)} color={Colors.canvas} fill={Colors.canvas} />
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.78}
                        style={[styles.deckPlayText, { fontSize: fs(13) }]}
                      >
                        Play Now
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                        handleSwipeRightQueue(topCard);
                      }}
                      style={[
                        styles.deckActionCircle,
                        styles.deckQueueBtn,
                        {
                          width: adaptiveCircleSize,
                          height: adaptiveCircleSize,
                          borderRadius: adaptiveCircleSize / 2,
                          flexShrink: 1,
                        },
                      ]}
                      accessibilityLabel="Add to queue"
                    >
                      <Plus size={adaptiveIconSize} color={Colors.mauve} />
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
        <View style={[styles.section, { marginTop: vs(16), paddingHorizontal: s(18) }]}>
          <Text style={[styles.sectionTitle, { marginBottom: vs(10), color: colors.textPrimary, fontSize: fs(17) }]}>
            Fresh Picks
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.shelfStrip, { gap: s(12) }]}
          >
            {shelfTracks.map((track, idx) => (
              <TouchableOpacity
                key={`${track.videoId}_${idx}`}
                onPress={() => handleCardTap(track)}
                style={[styles.shelfCard, { width: s(128) }]}
                activeOpacity={0.82}
              >
                <SongArtwork uri={track.artworkUrl} size={s(128)} borderRadius={12} iconSize={s(40)} />
                <Text style={[styles.shelfTitle, { color: colors.textPrimary, fontSize: fs(13) }]} numberOfLines={1}>
                  {track.title}
                </Text>
                <Text style={[styles.shelfArtist, { color: colors.textSecondary, fontSize: fs(11.5) }]} numberOfLines={1}>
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
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
    overflow: 'hidden',
    flexWrap: 'nowrap',
  },
  deckActionCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    flexShrink: 1,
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
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.mauve,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 999,
    overflow: 'hidden',
  },
  deckPlayText: {
    color: Colors.canvas,
    fontSize: 13.5,
    fontWeight: '800',
    flexShrink: 1,
  },
  crateBottomSection: {
    marginTop: 6,
    gap: 12,
  },
  crateActionRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    overflow: 'hidden',
    flexWrap: 'nowrap',
  },
  crateBtn: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    overflow: 'hidden',
  },
  crateSkipBtn: {
    backgroundColor: 'rgba(243, 139, 168, 0.08)',
  },
  crateLikeBtn: {
    backgroundColor: '#9B72CF',
    borderColor: Colors.mauve,
  },
  pinnedTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    overflow: 'hidden',
  },
  pinnedPlaylistGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  pinnedPlaylistTile: {
    width: '48.6%',
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    overflow: 'hidden',
  },
  swipeRowContainer: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 12,
  },
  swipeDeleteBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(243, 139, 168, 0.18)',
    borderColor: 'rgba(243, 139, 168, 0.38)',
    borderWidth: 1,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    gap: 6,
  },
  swipeDeleteText: {
    color: Colors.red,
    fontSize: 12.5,
    fontWeight: '700',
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
