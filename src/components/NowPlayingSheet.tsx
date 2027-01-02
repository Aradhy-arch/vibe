import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  SharedValue,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Check,
  ChevronDown,
  Download,
  GripVertical,
  Heart,
  ListMusic,
  ListPlus,
  Mic2,
  Moon,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import * as FileSystem from 'expo-file-system/legacy';
import { usePlayer } from '../context/PlayerContext';
import { useAppTheme } from '../hooks/useAppTheme';
import { useResponsive } from '../hooks/useResponsive';
import { getTrackLyrics, LyricLine, TrackLyrics } from '../services/lyricsService';
import { Colors, Typography } from '../theme/catppuccin';
import { Track } from '../types';
import { AddToPlaylistModal } from './AddToPlaylistModal';
import { SongArtwork } from './SongArtwork';

const triggerQueueHaptic = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
};

const SwipeableSheetQueueRow: React.FC<{
  item: Track;
  index: number;
  totalCount: number;
  rowHeight: number;
  panelWidth: number;
  artSize: number;
  activeDragIdx: SharedValue<number>;
  dragTargetIdx: SharedValue<number>;
  dragTranslationY: SharedValue<number>;
  onDragStateChange: (draggingIndex: number) => void;
  onReorder: (from: number, to: number) => void;
  onPress: () => void;
  onRemove: () => void;
}> = React.memo(({
  item,
  index,
  totalCount,
  rowHeight,
  panelWidth,
  artSize,
  activeDragIdx,
  dragTargetIdx,
  dragTranslationY,
  onDragStateChange,
  onReorder,
  onPress,
  onRemove,
}) => {
  const translateX = useSharedValue(0);
  const removedRef = useRef(false);
  const threshold = Math.min(-panelWidth * 0.28, -80);

  useEffect(() => {
    removedRef.current = false;
    translateX.value = 0;
  }, [item.videoId, translateX]);

  const handleRemove = useCallback(() => {
    if (removedRef.current) return;
    removedRef.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onRemove();
  }, [onRemove]);

  const pan = Gesture.Pan()
    .activeOffsetX([-14, 14])
    .failOffsetY([-12, 12])
    .onUpdate((e) => {
      translateX.value = Math.min(0, e.translationX);
    })
    .onEnd(() => {
      if (translateX.value <= threshold) {
        translateX.value = withTiming(-panelWidth, { duration: 180 }, (finished) => {
          'worklet';
          if (finished) runOnJS(handleRemove)();
        });
      } else {
        translateX.value = withSpring(0, { damping: 18, stiffness: 200 });
      }
    });

  const dragGesture = Gesture.Pan()
    .activeOffsetY([-4, 4])
    .failOffsetX([-20, 20])
    .onStart(() => {
      activeDragIdx.value = index;
      dragTargetIdx.value = index;
      dragTranslationY.value = 0;
      runOnJS(onDragStateChange)(index);
      runOnJS(triggerQueueHaptic)();
    })
    .onUpdate((e) => {
      const minY = -index * rowHeight;
      const maxY = (totalCount - 1 - index) * rowHeight;
      const clampedY = Math.max(minY, Math.min(e.translationY, maxY));
      dragTranslationY.value = clampedY;
      const nextTarget = Math.max(
        0,
        Math.min(totalCount - 1, Math.round(index + clampedY / rowHeight))
      );
      if (nextTarget !== dragTargetIdx.value) {
        dragTargetIdx.value = nextTarget;
        runOnJS(triggerQueueHaptic)();
      }
    })
    .onFinalize(() => {
      const from = activeDragIdx.value;
      const to = dragTargetIdx.value;
      activeDragIdx.value = -1;
      dragTargetIdx.value = -1;
      dragTranslationY.value = 0;
      runOnJS(onDragStateChange)(-1);
      if (from === index && to !== -1 && from !== to) {
        runOnJS(onReorder)(from, to);
      }
    });

  const swipeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const reorderStyle = useAnimatedStyle(() => {
    const active = activeDragIdx.value;
    const target = dragTargetIdx.value;
    if (active === index) {
      return {
        transform: [{ translateY: dragTranslationY.value }, { scale: 1.02 }],
        zIndex: 50,
        elevation: 6,
      };
    }
    let shift = 0;
    if (active !== -1 && target !== -1) {
      if (active < target && index > active && index <= target) {
        shift = -rowHeight;
      } else if (active > target && index >= target && index < active) {
        shift = rowHeight;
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
    <Animated.View style={reorderStyle}>
      <View style={[styles.queueSwipeWrap, { height: rowHeight }]}>
        <View style={styles.queueDeleteBack} pointerEvents="none">
          <Trash2 size={14} color={Colors.red} />
        </View>
        <GestureDetector gesture={pan}>
          <Animated.View style={[styles.queueRowSurface, { height: rowHeight }, swipeStyle]}>
            <View style={[styles.queueRow, { height: rowHeight }]}>
              <TouchableOpacity
                style={styles.queueRowTap}
                onPress={onPress}
                activeOpacity={0.75}
              >
                <SongArtwork uri={item.artworkUrl} size={artSize} borderRadius={8} />
                <View style={styles.queueMeta}>
                  <Text style={styles.queueTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={styles.queueArtist} numberOfLines={1}>
                    {item.artist}
                  </Text>
                </View>
              </TouchableOpacity>
              <GestureDetector gesture={dragGesture}>
                <View style={styles.queueDragHandle} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <GripVertical size={17} color={Colors.textMuted} />
                </View>
              </GestureDetector>
            </View>
          </Animated.View>
        </GestureDetector>
      </View>
    </Animated.View>
  );
});

const AnimatedLyricLine: React.FC<{
  text: string;
  isActive: boolean;
  onPress: () => void;
}> = React.memo(({ text, isActive, onPress }) => {
  const opacity = useSharedValue(isActive ? 1.0 : 0.55);
  const scale = useSharedValue(isActive ? 1.04 : 1.0);

  useEffect(() => {
    opacity.value = withTiming(isActive ? 1.0 : 0.55, { duration: 240 });
    scale.value = withSpring(isActive ? 1.04 : 1.0, { damping: 14, stiffness: 120 });
  }, [isActive, opacity, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      style={styles.lyricLineHit}
    >
      <Animated.Text
        style={[
          styles.lyricLineText,
          isActive && styles.lyricLineActive,
          animatedStyle,
        ]}
      >
        {text}
      </Animated.Text>
    </TouchableOpacity>
  );
});

export const NowPlayingSheet: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { colors, activeEvent, effectsEnabled } = useAppTheme();
  const isEventActive = effectsEnabled && activeEvent.id !== 'default';
  const { width: screenWidth, height: screenHeight, s, fs, vs } = useResponsive();
  const artworkSize = Math.round(
    Math.min(screenWidth - s(52), screenHeight * 0.35, 320)
  );
  const panelHeight = Math.round(
    Math.min(artworkSize - s(8), screenHeight * 0.34, 308)
  );

  const {
    playbackState,
    queue,
    settings,
    isTrackLoading,
    isNowPlayingExpanded,
    setIsNowPlayingExpanded,
    playTrack,
    togglePlayPause,
    seekTo,
    quickSeek,
    skipNext,
    skipPrevious,
    toggleLoop,
    downloadTrack,
    removeDownload,
    isDownloaded,
    isDownloading,
    getDownloadedTrack,
    isLiked,
    toggleLike,
    removeFromQueue,
    reorderQueue,
    clearQueue,
    sleepTimerMode,
    sleepTimerRemainingSec,
    setSleepTimerMinutes,
    setSleepTimerEndOfTrack,
    cancelSleepTimer,
  } = usePlayer();

  const [isAddToPlaylistVisible, setIsAddToPlaylistVisible] = useState(false);
  const [isLyricsVisible, setIsLyricsVisible] = useState(false);
  const [isQueueVisible, setIsQueueVisible] = useState(false);
  const [draggingQueueIdx, setDraggingQueueIdx] = useState(-1);
  const activeQueueDragIdx = useSharedValue(-1);
  const targetQueueDragIdx = useSharedValue(-1);
  const queueDragTranslationY = useSharedValue(0);
  const [isSleepTimerVisible, setIsSleepTimerVisible] = useState(false);
  const [isRemoveDownloadConfirmOpen, setIsRemoveDownloadConfirmOpen] = useState(false);
  const [customSleepMinutes, setCustomSleepMinutes] = useState('');
  const [lyrics, setLyrics] = useState<TrackLyrics | null>(null);
  const [isLoadingLyrics, setIsLoadingLyrics] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubPositionMs, setScrubPositionMs] = useState(0);
  const [trackWidth, setTrackWidth] = useState(Math.max(screenWidth - s(48), 1));

  const lyricsListRef = useRef<FlatList<LyricLine>>(null);
  const formatSleepCountdown = (totalSec: number): string => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const handleSetCustomSleepTimer = () => {
    const parsed = parseInt(customSleepMinutes.trim(), 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setSleepTimerMinutes(parsed);
    setCustomSleepMinutes('');
    setIsSleepTimerVisible(false);
  };

  const currentTrack = playbackState.currentTrack;
  const safePositionMs =
    Number.isFinite(playbackState.positionMs) && playbackState.positionMs > 0
      ? playbackState.positionMs
      : 0;
  const currentPos =
    isScrubbing && Number.isFinite(scrubPositionMs) ? scrubPositionMs : safePositionMs;
  const duration =
    Number.isFinite(playbackState.durationMs) && playbackState.durationMs > 0
      ? playbackState.durationMs
      : 1000;
  const progressRatio = Math.min(Math.max(currentPos / duration, 0), 1);

  const downloaded = currentTrack ? isDownloaded(currentTrack.videoId) : false;
  const downloading = currentTrack ? isDownloading(currentTrack.videoId) : false;
  const liked = currentTrack ? isLiked(currentTrack.videoId) : false;
  const safeQueueIndex = Math.max(0, playbackState.queueIndex || 0);
  const upNextTracks = useMemo(
    () => queue.slice(safeQueueIndex + 1),
    [queue, safeQueueIndex]
  );
  const upNextKeys = useMemo(() => {
    const counts = new Map<string, number>();
    return upNextTracks.map((t) => {
      const c = counts.get(t.videoId) || 0;
      counts.set(t.videoId, c + 1);
      return c === 0 ? t.videoId : `${t.videoId}__${c}`;
    });
  }, [upNextTracks]);
  const queueArtSize = s(42);
  const queueRowHeight = queueArtSize + 14;
  const handleReorderUpNext = useCallback(
    (fromOffset: number, toOffset: number) => {
      reorderQueue(safeQueueIndex + 1 + fromOffset, safeQueueIndex + 1 + toOffset);
    },
    [reorderQueue, safeQueueIndex]
  );

  // Fetch lyrics when track changes
  useEffect(() => {
    let isCancelled = false;
    async function loadLyrics() {
      if (!currentTrack) {
        setLyrics(null);
        return;
      }
      setIsLoadingLyrics(true);
      try {
        const dl = getDownloadedTrack(currentTrack.videoId);
        if (dl?.localLyricsUri) {
          try {
            const raw = await FileSystem.readAsStringAsync(dl.localLyricsUri);
            const parsed = JSON.parse(raw) as TrackLyrics;
            if (!isCancelled && parsed && (parsed.synced?.length || parsed.plain)) {
              setLyrics(parsed);
              return;
            }
          } catch {}
        }

        const result = await getTrackLyrics(
          currentTrack.artist,
          currentTrack.title,
          currentTrack.durationSec
        );
        if (!isCancelled) {
          setLyrics(result);
        }
      } catch (e) {
        console.warn('Lyrics load failed:', e);
      } finally {
        if (!isCancelled) {
          setIsLoadingLyrics(false);
        }
      }
    }

    loadLyrics();
    return () => {
      isCancelled = true;
    };
  }, [currentTrack?.videoId, currentTrack?.title, currentTrack?.artist]);

  const activeLyricIndex = useMemo(() => {
    if (!lyrics?.synced || lyrics.synced.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.synced.length; i++) {
      if (lyrics.synced[i].timeMs <= currentPos) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics?.synced, currentPos]);

  useEffect(() => {
    if (
      isLyricsVisible &&
      lyrics?.synced &&
      activeLyricIndex >= 0 &&
      activeLyricIndex < lyrics.synced.length &&
      lyricsListRef.current
    ) {
      try {
        lyricsListRef.current.scrollToIndex({
          index: activeLyricIndex,
          viewPosition: 0.35,
          animated: true,
        });
      } catch {}
    }
  }, [activeLyricIndex, isLyricsVisible, lyrics?.synced]);

  const formatTime = (ms: number) => {
    const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
    const totalSec = Math.floor(safeMs / 1000);
    const m = Math.floor(totalSec / 60);
    const s = Math.floor(totalSec % 60);
    return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const closeSheet = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsQueueVisible(false);
    setIsNowPlayingExpanded(false);
  }, [setIsNowPlayingExpanded]);

  const sheetTranslateY = useSharedValue(0);
  const festiveTwinkle = useSharedValue(0.82);

  useEffect(() => {
    if (isNowPlayingExpanded) {
      sheetTranslateY.value = 0;
    }
  }, [isNowPlayingExpanded, sheetTranslateY]);

  useEffect(() => {
    if (isNowPlayingExpanded && isEventActive) {
      festiveTwinkle.value = withRepeat(
        withSequence(
          withTiming(1.0, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.55, { duration: 1800, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );
    } else {
      festiveTwinkle.value = 0.85;
    }
  }, [isNowPlayingExpanded, isEventActive, festiveTwinkle]);

  const ambientTwinkleStyle = useAnimatedStyle(() => ({
    opacity: festiveTwinkle.value,
  }));

  const dismissGesture = Gesture.Pan()
    .activeOffsetY([12, 9999])
    .failOffsetX([-20, 20])
    .onUpdate((event) => {
      if (event.translationY > 0) {
        sheetTranslateY.value = event.translationY;
      }
    })
    .onEnd((event) => {
      if (event.translationY > 80 || event.velocityY > 500) {
        sheetTranslateY.value = 0;
        runOnJS(closeSheet)();
      } else {
        sheetTranslateY.value = withSpring(0);
      }
    });

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: sheetTranslateY.value }],
  }));

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          setIsScrubbing(true);
          const safeWidth = trackWidth > 0 ? trackWidth : 1;
          const x = evt.nativeEvent.locationX || 0;
          const ratio = Math.max(0, Math.min(x / safeWidth, 1));
          setScrubPositionMs(ratio * duration);
        },
        onPanResponderMove: (evt) => {
          const safeWidth = trackWidth > 0 ? trackWidth : 1;
          const x = evt.nativeEvent.locationX || 0;
          const ratio = Math.max(0, Math.min(x / safeWidth, 1));
          setScrubPositionMs(ratio * duration);
        },
        onPanResponderRelease: async (evt) => {
          const safeWidth = trackWidth > 0 ? trackWidth : 1;
          const x = evt.nativeEvent.locationX || 0;
          const ratio = Math.max(0, Math.min(x / safeWidth, 1));
          const targetMs = ratio * duration;
          await seekTo(targetMs);
          setIsScrubbing(false);
        },
        onPanResponderTerminate: () => {
          setIsScrubbing(false);
        },
      }),
    [trackWidth, duration, seekTo]
  );

  const handleDownloadToggle = async () => {
    if (!currentTrack) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    if (downloaded) {
      setIsRemoveDownloadConfirmOpen(true);
    } else {
      await downloadTrack(currentTrack);
    }
  };

  const confirmRemoveDownload = async () => {
    if (!currentTrack) return;
    setIsRemoveDownloadConfirmOpen(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    await removeDownload(currentTrack.videoId);
  };

  useEffect(() => {
    if (
      !isNowPlayingExpanded ||
      (!isSleepTimerVisible && !isAddToPlaylistVisible && !isRemoveDownloadConfirmOpen)
    ) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isRemoveDownloadConfirmOpen) {
        setIsRemoveDownloadConfirmOpen(false);
        return true;
      }
      if (isSleepTimerVisible) {
        setIsSleepTimerVisible(false);
        return true;
      }
      if (isAddToPlaylistVisible) {
        setIsAddToPlaylistVisible(false);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [isNowPlayingExpanded, isSleepTimerVisible, isAddToPlaylistVisible, isRemoveDownloadConfirmOpen]);

  if (!currentTrack || !isNowPlayingExpanded) return null;

  return (
    <View style={[styles.fullscreenOverlay, { backgroundColor: colors.canvas }]}>
      <LinearGradient
        colors={
          isEventActive
            ? ['#352354', '#221C34', colors.canvas]
            : ['#2E224A', '#1B192B', colors.canvas]
        }
        locations={[0, 0.48, 1]}
        style={StyleSheet.absoluteFill}
      />

      <Animated.View
        style={[
          styles.content,
          {
            paddingHorizontal: s(22),
            paddingTop: Math.max(insets.top, 10) + 4,
            paddingBottom: insets.bottom > 0 ? insets.bottom + vs(10) : vs(20),
          },
          sheetAnimatedStyle,
        ]}
      >
        {/* Header with dedicated center swipe-to-dismiss area so side buttons never get blocked */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              closeSheet();
            }}
            style={styles.headerIconBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityLabel="Collapse player"
          >
            <ChevronDown size={26} color={colors.textPrimary} />
          </TouchableOpacity>

          <GestureDetector gesture={dismissGesture}>
            <View
              style={[
                styles.headerCenterAbs,
                { left: s(74), right: s(74) },
              ]}
              pointerEvents="box-none"
            >
              <View style={styles.headerGrabber} />
              <View style={styles.headerOverlineRow}>
                {isEventActive && screenWidth >= 340 && (
                  <Sparkles size={s(9)} color={activeEvent.accentColor} style={{ flexShrink: 0 }} />
                )}
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                  style={[
                    styles.headerOverline,
                    { color: colors.textSecondary, fontSize: fs(10.5) },
                  ]}
                >
                  {isEventActive ? activeEvent.nowPlayingOverline : 'Playing Now'}
                </Text>
                {isEventActive && screenWidth >= 340 && (
                  <Sparkles size={s(9)} color={activeEvent.accentColor} style={{ flexShrink: 0 }} />
                )}
              </View>
              <Text
                numberOfLines={1}
                style={[styles.headerSource, { color: colors.mauve, fontSize: fs(12) }]}
              >
                {isTrackLoading
                  ? 'Loading audio...'
                  : downloaded
                    ? 'Offline Library'
                    : 'Studio Audio'}
              </Text>
            </View>
          </GestureDetector>

          <View style={styles.headerRightActions}>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setIsQueueVisible(false);
                setIsLyricsVisible((prev) => !prev);
              }}
              style={[
                styles.headerIconBtn,
                isLyricsVisible && {
                  backgroundColor: colors.mauveGlow,
                },
              ]}
              hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
              accessibilityLabel="Toggle lyrics"
            >
              <Mic2
                size={20}
                color={isLyricsVisible ? colors.mauve : colors.textSecondary}
              />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setIsAddToPlaylistVisible(true);
              }}
              style={styles.headerIconBtn}
              hitSlop={{ top: 10, bottom: 10, left: 8, right: 10 }}
              accessibilityLabel="Add to playlist"
            >
              <ListPlus size={22} color={colors.mauve} />
            </TouchableOpacity>
          </View>
        </View>

          {/* Main Showcase: Queue / Synced Lyrics / Hero Artwork */}
          {isQueueVisible ? (
            <View style={[styles.panelBox, { width: artworkSize, height: panelHeight }]}>
              <View style={styles.panelHeader}>
                <Text style={[styles.panelTitle, { fontSize: fs(15) }]}>
                  Up Next ({upNextTracks.length})
                </Text>
                <View style={styles.panelHeaderActions}>
                  {upNextTracks.length > 0 && (
                    <TouchableOpacity
                      onPress={clearQueue}
                      style={styles.panelChipBtn}
                    >
                      <Text style={styles.panelChipText}>
                        Clear
                      </Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    onPress={() => setIsQueueVisible(false)}
                    style={styles.panelCloseBtn}
                  >
                    <X size={18} color={Colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              </View>
              {upNextTracks.length === 0 ? (
                <View style={styles.lyricsLoadingCenter}>
                  <ListMusic size={34} color={Colors.textMuted} />
                  <Text style={styles.noLyricsTitle}>
                    Queue is empty
                  </Text>
                  <Text style={styles.noLyricsSubtitle}>
                    Swipe right on discovery cards or tap + on any track to queue next.
                  </Text>
                </View>
              ) : (
                <FlatList
                  data={upNextTracks}
                  keyExtractor={(_, i) => upNextKeys[i] || String(i)}
                  scrollEnabled={draggingQueueIdx === -1}
                  removeClippedSubviews={false}
                  showsVerticalScrollIndicator={false}
                  CellRendererComponent={({ index: cellIdx, style, children, ...props }) => (
                    <View
                      {...props}
                      style={[
                        style,
                        cellIdx === draggingQueueIdx ? { zIndex: 100, elevation: 8 } : { zIndex: 1 },
                      ]}
                    >
                      {children}
                    </View>
                  )}
                  renderItem={({ item, index }) => {
                    const actualIdx = safeQueueIndex + 1 + index;
                    return (
                      <SwipeableSheetQueueRow
                        item={item}
                        index={index}
                        totalCount={upNextTracks.length}
                        rowHeight={queueRowHeight}
                        panelWidth={artworkSize}
                        artSize={queueArtSize}
                        activeDragIdx={activeQueueDragIdx}
                        dragTargetIdx={targetQueueDragIdx}
                        dragTranslationY={queueDragTranslationY}
                        onDragStateChange={setDraggingQueueIdx}
                        onReorder={handleReorderUpNext}
                        onPress={() => playTrack(item, queue, actualIdx)}
                        onRemove={() => removeFromQueue(actualIdx)}
                      />
                    );
                  }}
                />
              )}
            </View>
          ) : isLyricsVisible ? (
            <View style={[styles.panelBox, { width: artworkSize, height: panelHeight }]}>
              {isLoadingLyrics ? (
                <View style={styles.lyricsLoadingCenter}>
                  <ActivityIndicator size="large" color={colors.mauve} />
                  <Text style={styles.lyricsLoadingText}>
                    Fetching synced lyrics...
                  </Text>
                </View>
              ) : lyrics?.synced && lyrics.synced.length > 0 ? (
                <View style={{ flex: 1, position: 'relative' }}>
                  <FlatList
                    ref={lyricsListRef}
                    data={lyrics.synced}
                    keyExtractor={(_, i) => String(i)}
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.lyricsListContent}
                    onScrollToIndexFailed={() => {}}
                    renderItem={({ item, index }) => (
                      <AnimatedLyricLine
                        text={item.text}
                        isActive={index === activeLyricIndex}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          seekTo(item.timeMs);
                        }}
                      />
                    )}
                  />
                  <LinearGradient
                    colors={['rgba(24, 24, 37, 0.92)', 'transparent']}
                    style={styles.lyricsFadeTop}
                    pointerEvents="none"
                  />
                  <LinearGradient
                    colors={['transparent', 'rgba(24, 24, 37, 0.92)']}
                    style={styles.lyricsFadeBottom}
                    pointerEvents="none"
                  />
                </View>
              ) : lyrics?.plain ? (
                <View style={{ flex: 1, position: 'relative' }}>
                  <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.plainLyricsContent}
                    style={{ flex: 1, width: '100%' }}
                  >
                    <Text style={styles.plainLyricsText}>
                      {lyrics.plain}
                    </Text>
                  </ScrollView>
                  <LinearGradient
                    colors={['rgba(24, 24, 37, 0.92)', 'transparent']}
                    style={styles.lyricsFadeTop}
                    pointerEvents="none"
                  />
                  <LinearGradient
                    colors={['transparent', 'rgba(24, 24, 37, 0.92)']}
                    style={styles.lyricsFadeBottom}
                    pointerEvents="none"
                  />
                </View>
              ) : (
                <View style={styles.lyricsLoadingCenter}>
                  <Mic2 size={36} color={Colors.textMuted} />
                  <Text style={styles.noLyricsTitle}>
                    No Lyrics Found
                  </Text>
                  <Text style={styles.noLyricsSubtitle}>
                    Lyrics for "{currentTrack.title}" are not cataloged yet.
                  </Text>
                </View>
              )}
            </View>
          ) : (
            <View style={styles.artworkContainer}>
              <Animated.View
                style={[
                  styles.ambientGlow,
                  {
                    backgroundColor: colors.mauveGlow,
                    shadowColor: colors.mauve,
                  },
                  ambientTwinkleStyle,
                ]}
              />
              <SongArtwork
                uri={currentTrack.artworkUrl}
                size={artworkSize}
                borderRadius={s(20)}
                iconSize={s(72)}
              />
            </View>
          )}

          {/* Track Metadata + Download Offline Button */}
          <View style={styles.infoRow}>
            <View style={styles.infoTextWrap}>
              <Text
                style={[styles.trackTitle, { color: colors.textPrimary, fontSize: fs(20), lineHeight: Math.round(fs(25)) }]}
                numberOfLines={1}
              >
                {currentTrack.title}
              </Text>
              <Text
                style={[styles.trackArtist, { color: colors.textSecondary, fontSize: fs(14.5) }]}
                numberOfLines={1}
              >
                {currentTrack.artist}
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                void toggleLike(currentTrack);
              }}
              style={[
                styles.downloadCircle,
                { marginRight: 8 },
                liked && { borderColor: colors.mauve, backgroundColor: colors.mauveGlow },
              ]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel={liked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
            >
              <Heart
                size={20}
                color={liked ? colors.mauve : Colors.textSecondary}
                fill={liked ? colors.mauve : 'none'}
              />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleDownloadToggle}
              style={[
                styles.downloadCircle,
                downloaded && styles.downloadCircleActive,
              ]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel={
                downloaded ? 'Remove offline download' : 'Download for offline listening'
              }
            >
              {downloading ? (
                <ActivityIndicator size="small" color={Colors.mauve} />
              ) : downloaded ? (
                <Check size={20} color={Colors.green} strokeWidth={2.5} />
              ) : (
                <Download size={20} color={Colors.textSecondary} />
              )}
            </TouchableOpacity>
          </View>

          {/* Interactive Scrubber */}
          <View style={styles.scrubberContainer}>
            <View
              style={styles.scrubberTrackHit}
              onLayout={(e) => {
                const w = e.nativeEvent.layout.width;
                if (w > 0) setTrackWidth(w);
              }}
              {...panResponder.panHandlers}
            >
              <View style={styles.scrubberTrack}>
                <View
                  style={[
                    styles.scrubberFill,
                    {
                      width: `${progressRatio * 100}%`,
                      backgroundColor: colors.mauve,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.scrubberThumb,
                    { left: `${progressRatio * 100}%` },
                  ]}
                />
              </View>
            </View>
            <View style={styles.timestampRow}>
              <Text style={[Typography.timestamp, { color: colors.textSecondary }]}>
                {formatTime(currentPos)}
              </Text>
              <Text style={[Typography.timestamp, { color: colors.textSecondary }]}>
                {formatTime(duration)}
              </Text>
            </View>
          </View>

          {/* Symmetrical Primary Transport Controls: -Xs | Prev | Play/Pause | Next | +Xs */}
          <View style={styles.mainControlsRow}>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                quickSeek('backward');
              }}
              style={styles.jumpBtn}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityLabel={`Rewind ${settings.seekStep} seconds`}
            >
              <RotateCcw size={20} color={Colors.textSecondary} />
              <Text style={styles.jumpBtnText}>
                -{settings.seekStep}s
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                skipPrevious();
              }}
              style={styles.navButton}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityLabel="Previous track"
            >
              <SkipBack
                size={30}
                color={Colors.textPrimary}
                fill={Colors.textPrimary}
              />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                togglePlayPause();
              }}
              style={[
                styles.playPauseButton,
                {
                  width: s(64),
                  height: s(64),
                  borderRadius: s(32),
                  backgroundColor: isEventActive ? activeEvent.accentColor : '#CDD6F4',
                },
              ]}
              accessibilityLabel={playbackState.isPlaying ? 'Pause' : 'Play'}
            >
              {isTrackLoading ? (
                <ActivityIndicator size="small" color={colors.canvas} />
              ) : playbackState.isPlaying ? (
                <Pause
                  size={32}
                  color={colors.canvas}
                  fill={colors.canvas}
                />
              ) : (
                <Play
                  size={32}
                  color={colors.canvas}
                  fill={colors.canvas}
                  style={{ marginLeft: 3 }}
                />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                skipNext();
              }}
              style={styles.navButton}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityLabel="Next track"
            >
              <SkipForward
                size={30}
                color={Colors.textPrimary}
                fill={Colors.textPrimary}
              />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                quickSeek('forward');
              }}
              style={styles.jumpBtn}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityLabel={`Forward ${settings.seekStep} seconds`}
            >
              <RotateCw size={20} color={Colors.textSecondary} />
              <Text style={styles.jumpBtnText}>
                +{settings.seekStep}s
              </Text>
            </TouchableOpacity>
          </View>

          {/* Bottom Utility Pills: Sleep Timer | Loop | Queue */}
          <View style={styles.utilityRow}>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setIsSleepTimerVisible(true);
              }}
              style={[
                styles.utilityPill,
                sleepTimerMode !== 'off' && styles.utilityPillActive,
              ]}
              activeOpacity={0.8}
              accessibilityLabel="Sleep timer"
            >
              <Moon
                size={15}
                color={sleepTimerMode !== 'off' ? Colors.mauve : Colors.textSecondary}
              />
              <Text
                style={[
                  styles.utilityPillText,
                  sleepTimerMode !== 'off' && styles.utilityPillTextActive,
                ]}
              >
                {sleepTimerMode === 'countdown'
                  ? formatSleepCountdown(sleepTimerRemainingSec)
                  : sleepTimerMode === 'end_of_track'
                    ? 'Track End'
                    : 'Sleep'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                toggleLoop();
              }}
              style={[
                styles.utilityPill,
                playbackState.loopMode && styles.utilityPillActive,
              ]}
              activeOpacity={0.8}
              accessibilityLabel="Toggle repeat mode"
            >
              <Repeat
                size={15}
                color={playbackState.loopMode ? Colors.mauve : Colors.textSecondary}
              />
              <Text
                style={[
                  styles.utilityPillText,
                  playbackState.loopMode && styles.utilityPillTextActive,
                ]}
              >
                Loop
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setIsLyricsVisible(false);
                setIsQueueVisible((prev) => !prev);
              }}
              style={[
                styles.utilityPill,
                isQueueVisible && styles.utilityPillActive,
              ]}
              activeOpacity={0.8}
            >
              <ListMusic
                size={15}
                color={isQueueVisible ? Colors.mauve : Colors.textSecondary}
              />
              <Text
                style={[
                  styles.utilityPillText,
                  isQueueVisible && styles.utilityPillTextActive,
                ]}
              >
                Queue ({upNextTracks.length})
              </Text>
            </TouchableOpacity>
          </View>
        </Animated.View>

        <AddToPlaylistModal
          asOverlay
          visible={isAddToPlaylistVisible}
          onClose={() => setIsAddToPlaylistVisible(false)}
          track={currentTrack}
        />

        {/* Sleep Timer In-Sheet Overlay */}
        {isSleepTimerVisible && (
          <View style={styles.sleepOverlayAbsolute}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setIsSleepTimerVisible(false)}
            />
            <View style={styles.sleepSheet}>
              <View style={styles.sleepHeader}>
                <View style={styles.sleepTitleRow}>
                  <Moon size={18} color={Colors.mauve} />
                  <Text style={styles.sleepTitle}>
                    Sleep Timer
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setIsSleepTimerVisible(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <X size={20} color={Colors.textMuted} />
                </TouchableOpacity>
              </View>

              {sleepTimerMode !== 'off' && (
                <View style={styles.sleepActiveBanner}>
                  <Text style={styles.sleepActiveText}>
                    {sleepTimerMode === 'countdown'
                      ? `Pausing in ${formatSleepCountdown(sleepTimerRemainingSec)}`
                      : 'Pausing at end of current track'}
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      cancelSleepTimer();
                      setIsSleepTimerVisible(false);
                    }}
                    style={styles.sleepCancelBtn}
                  >
                    <Text style={styles.sleepCancelText}>
                      Off
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              <View style={styles.sleepPresetGrid}>
                {[10, 15, 30, 45, 60].map((mins) => (
                  <TouchableOpacity
                    key={mins}
                    onPress={() => {
                      setSleepTimerMinutes(mins);
                      setIsSleepTimerVisible(false);
                    }}
                    style={styles.sleepPresetBtn}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.sleepPresetText}>
                      {mins} min
                    </Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity
                  onPress={() => {
                    setSleepTimerEndOfTrack();
                    setIsSleepTimerVisible(false);
                  }}
                  style={[
                    styles.sleepPresetBtn,
                    sleepTimerMode === 'end_of_track' && styles.sleepPresetBtnActive,
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.sleepPresetText,
                      sleepTimerMode === 'end_of_track' && styles.sleepPresetTextActive,
                    ]}
                  >
                    End of track
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.sleepCustomRow}>
                <TextInput
                  style={styles.sleepCustomInput}
                  placeholder="Custom minutes..."
                  placeholderTextColor={Colors.textMuted}
                  keyboardType="number-pad"
                  value={customSleepMinutes}
                  onChangeText={setCustomSleepMinutes}
                  maxLength={3}
                />
                <TouchableOpacity
                  onPress={handleSetCustomSleepTimer}
                  style={[
                    styles.sleepCustomSetBtn,
                    !customSleepMinutes.trim() && { opacity: 0.45 },
                  ]}
                  disabled={!customSleepMinutes.trim()}
                  activeOpacity={0.85}
                >
                  <Text style={styles.sleepCustomSetText}>
                    Set
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* Confirm Remove Downloaded Track Overlay */}
        {isRemoveDownloadConfirmOpen && (
          <View style={styles.confirmOverlayAbsolute}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setIsRemoveDownloadConfirmOpen(false)}
            />
            <View
              style={[
                styles.confirmModalBox,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  padding: s(20),
                  borderRadius: s(20),
                },
              ]}
            >
              <View
                style={[
                  styles.confirmIconWrap,
                  { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                ]}
              >
                <Trash2 size={s(20)} color="rgba(243, 139, 168, 0.88)" />
              </View>
              <Text style={[styles.confirmTitle, { color: colors.textPrimary, fontSize: fs(18) }]}>
                Remove Download?
              </Text>
              <Text style={[styles.confirmDesc, { color: colors.textSecondary, fontSize: fs(13.5) }]}>
                Remove "{currentTrack.title}" from offline downloads? You can download it again anytime.
              </Text>
              <View style={styles.confirmActions}>
                <TouchableOpacity
                  onPress={() => setIsRemoveDownloadConfirmOpen(false)}
                  style={[
                    styles.confirmCancelBtn,
                    { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.confirmCancelText, { color: colors.textSecondary, fontSize: fs(14) }]}>
                    Cancel
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={confirmRemoveDownload}
                  style={styles.confirmRemoveBtn}
                  activeOpacity={0.85}
                >
                  <Text style={[styles.confirmRemoveText, { color: colors.red, fontSize: fs(14) }]}>
                    Remove
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
    </View>
  );
};

const styles = StyleSheet.create({
  fullscreenOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 2000,
    backgroundColor: Colors.canvas,
  },
  canvas: {
    flex: 1,
    backgroundColor: Colors.canvas,
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'space-between',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    position: 'relative',
    minHeight: 48,
  },
  headerCenterAbs: {
    position: 'absolute',
    left: 76,
    right: 76,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  headerOverlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    maxWidth: '100%',
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerIconBtnActive: {
    backgroundColor: 'rgba(203, 166, 247, 0.16)',
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 4,
  },
  headerGrabber: {
    width: 34,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(205, 214, 244, 0.24)',
    marginBottom: 4,
  },
  headerOverline: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: Colors.textSecondary,
    flexShrink: 1,
    textAlign: 'center',
  },
  headerSource: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.mauve,
    marginTop: 1,
  },
  artworkContainer: {
    alignSelf: 'center',
    position: 'relative',
    marginVertical: 8,
  },
  ambientGlow: {
    position: 'absolute',
    top: 14,
    left: 16,
    right: 16,
    bottom: -12,
    borderRadius: 24,
    backgroundColor: Colors.mauveGlow,
    shadowColor: Colors.mauve,
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.45,
    shadowRadius: 32,
  },
  panelBox: {
    alignSelf: 'center',
    backgroundColor: 'rgba(24, 24, 37, 0.78)',
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 20,
    overflow: 'hidden',
    marginVertical: 4,
    padding: 14,
  },
  queueSwipeWrap: {
    position: 'relative',
    overflow: 'hidden',
  },
  queueDeleteBack: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(243, 139, 168, 0.16)',
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingRight: 14,
  },
  queueRowSurface: {
    backgroundColor: 'rgba(24, 24, 37, 0.96)',
  },
  lyricsFadeTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 26,
  },
  lyricsFadeBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 26,
  },
  panelHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  panelTitle: {
    ...Typography.titleMedium,
    fontSize: 15,
  },
  panelHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  panelChipBtn: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: Colors.surfacePill,
  },
  panelChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.mauve,
  },
  panelCloseBtn: {
    padding: 4,
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderSubtle,
  },
  queueRowTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    gap: 10,
  },
  queueDragHandle: {
    paddingHorizontal: 6,
    paddingVertical: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  queueMeta: {
    flex: 1,
  },
  queueTitle: {
    color: Colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  queueArtist: {
    color: Colors.textSecondary,
    fontSize: 11.5,
    marginTop: 1,
  },
  lyricsLoadingCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  lyricsLoadingText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 12,
  },
  lyricsListContent: {
    paddingVertical: 40,
  },
  lyricLineHit: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    width: '100%',
    alignItems: 'center',
  },
  lyricLineText: {
    ...Typography.body,
    fontSize: 16,
    lineHeight: 24,
    color: '#6C7086',
    fontWeight: '500',
    textAlign: 'center',
  },
  lyricLineActive: {
    color: Colors.mauve,
    fontSize: 19,
    lineHeight: 27,
    fontWeight: '700',
  },
  plainLyricsContent: {
    paddingVertical: 16,
    paddingHorizontal: 8,
  },
  plainLyricsText: {
    ...Typography.body,
    color: Colors.textPrimary,
    fontSize: 15,
    lineHeight: 25,
    textAlign: 'center',
  },
  noLyricsTitle: {
    ...Typography.titleMedium,
    color: Colors.textPrimary,
    marginTop: 12,
    fontSize: 15,
  },
  noLyricsSubtitle: {
    ...Typography.caption,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    gap: 12,
  },
  infoTextWrap: {
    flex: 1,
  },
  trackTitle: {
    ...Typography.titleLarge,
    fontSize: 21,
    lineHeight: 26,
  },
  trackArtist: {
    ...Typography.body,
    fontSize: 15,
    color: Colors.textSecondary,
    marginTop: 3,
  },
  downloadCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  downloadCircleActive: {
    borderColor: Colors.borderAccent,
    backgroundColor: 'rgba(203, 166, 247, 0.12)',
  },
  scrubberContainer: {
    marginTop: 4,
  },
  scrubberTrackHit: {
    paddingVertical: 12,
    justifyContent: 'center',
  },
  scrubberTrack: {
    height: 4.5,
    borderRadius: 2.5,
    backgroundColor: 'rgba(205, 214, 244, 0.16)',
    position: 'relative',
    justifyContent: 'center',
  },
  scrubberFill: {
    height: '100%',
    backgroundColor: Colors.mauve,
    borderRadius: 2.5,
  },
  scrubberThumb: {
    position: 'absolute',
    width: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: '#FFFFFF',
    marginLeft: -6.5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 4,
  },
  timestampRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  mainControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginVertical: 4,
  },
  jumpBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 38,
    height: 38,
  },
  jumpBtnText: {
    fontSize: 9,
    fontWeight: '700',
    color: Colors.textSecondary,
    marginTop: -2,
  },
  activeDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.mauve,
    marginTop: 3,
  },
  navButton: {
    padding: 8,
  },
  playPauseButton: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#CDD6F4',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
  },
  utilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 6,
    marginBottom: 8,
  },
  utilityPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: 'rgba(49, 50, 68, 0.65)',
    borderColor: Colors.borderSubtle,
    borderWidth: 1,
  },
  utilityPillActive: {
    borderColor: Colors.borderAccent,
    backgroundColor: 'rgba(203, 166, 247, 0.16)',
  },
  utilityPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  utilityPillTextActive: {
    color: Colors.mauve,
  },
  sleepOverlayAbsolute: {
    ...StyleSheet.absoluteFill,
    zIndex: 70,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  sleepSheet: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 20,
    padding: 20,
    marginBottom: 12,
  },
  sleepHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sleepTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sleepTitle: {
    ...Typography.titleMedium,
    fontSize: 17,
  },
  sleepActiveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  sleepActiveText: {
    color: Colors.mauve,
    fontSize: 13,
    fontWeight: '600',
  },
  sleepCancelBtn: {
    backgroundColor: 'rgba(243, 139, 168, 0.14)',
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  sleepCancelText: {
    color: Colors.red,
    fontSize: 12,
    fontWeight: '700',
  },
  sleepPresetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sleepPresetBtn: {
    width: '31.5%',
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    alignItems: 'center',
  },
  sleepPresetBtnActive: {
    borderColor: Colors.mauve,
    backgroundColor: 'rgba(203, 166, 247, 0.16)',
  },
  sleepPresetText: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  sleepPresetTextActive: {
    color: Colors.mauve,
  },
  sleepCustomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
  },
  sleepCustomInput: {
    flex: 1,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: Colors.textPrimary,
    fontSize: 14,
  },
  sleepCustomSetBtn: {
    backgroundColor: Colors.mauve,
    paddingVertical: 11,
    paddingHorizontal: 18,
    borderRadius: 12,
  },
  sleepCustomSetText: {
    color: Colors.canvas,
    fontSize: 14,
    fontWeight: '700',
  },
  confirmOverlayAbsolute: {
    ...StyleSheet.absoluteFill,
    zIndex: 85,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  confirmModalBox: {
    width: '100%',
    maxWidth: 380,
    borderWidth: 1,
    alignItems: 'center',
  },
  confirmIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  confirmTitle: {
    ...Typography.titleMedium,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  confirmDesc: {
    ...Typography.body,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  confirmActions: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
  },
  confirmCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmCancelText: {
    fontWeight: '600',
  },
  confirmRemoveBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(243, 139, 168, 0.14)',
    borderColor: 'rgba(243, 139, 168, 0.36)',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmRemoveText: {
    fontWeight: '700',
  },
});
