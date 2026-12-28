import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Dimensions,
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
  Snowflake,
  X,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import * as FileSystem from 'expo-file-system/legacy';
import { usePlayer } from '../context/PlayerContext';
import { useAppTheme } from '../hooks/useAppTheme';
import { getTrackLyrics, LyricLine, TrackLyrics } from '../services/lyricsService';
import { Colors, Typography } from '../theme/catppuccin';
import { AddToPlaylistModal } from './AddToPlaylistModal';
import { SongArtwork } from './SongArtwork';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const ARTWORK_SIZE = Math.min(SCREEN_WIDTH - 56, Math.round(SCREEN_HEIGHT * 0.36), 320);
const PANEL_HEIGHT = Math.min(ARTWORK_SIZE - 12, Math.round(SCREEN_HEIGHT * 0.35), 308);

const AnimatedLyricLine: React.FC<{
  text: string;
  isActive: boolean;
  isChristmas: boolean;
  onPress: () => void;
}> = React.memo(({ text, isActive, isChristmas, onPress }) => {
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
          isChristmas && { color: '#A9B4AF' },
          isActive && styles.lyricLineActive,
          isActive &&
            isChristmas && {
              color: '#E6C07B',
            },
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
  const { colors, isChristmas } = useAppTheme();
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
  const [isSleepTimerVisible, setIsSleepTimerVisible] = useState(false);
  const [customSleepMinutes, setCustomSleepMinutes] = useState('');
  const [lyrics, setLyrics] = useState<TrackLyrics | null>(null);
  const [isLoadingLyrics, setIsLoadingLyrics] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubPositionMs, setScrubPositionMs] = useState(0);
  const [trackWidth, setTrackWidth] = useState(Math.max(SCREEN_WIDTH - 48, 1));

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
  const upNextTracks = queue.slice(safeQueueIndex + 1);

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
    if (isNowPlayingExpanded && isChristmas) {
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
  }, [isNowPlayingExpanded, isChristmas, festiveTwinkle]);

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
      await removeDownload(currentTrack.videoId);
    } else {
      await downloadTrack(currentTrack);
    }
  };

  useEffect(() => {
    if (!isNowPlayingExpanded || (!isSleepTimerVisible && !isAddToPlaylistVisible)) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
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
  }, [isNowPlayingExpanded, isSleepTimerVisible, isAddToPlaylistVisible]);

  if (!currentTrack || !isNowPlayingExpanded) return null;

  return (
    <View style={[styles.fullscreenOverlay, { backgroundColor: colors.canvas }]}>
      <LinearGradient
        colors={
          isChristmas
            ? ['#141A18', '#1C2522', '#2A1F20']
            : ['#2E224A', '#1B192B', colors.canvas]
        }
        locations={[0, 0.48, 1]}
        style={StyleSheet.absoluteFill}
      />

      <Animated.View
        style={[
          styles.content,
          {
            paddingTop: Math.max(insets.top, 12) + 4,
            paddingBottom: insets.bottom > 0 ? insets.bottom + 12 : 24,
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
            <View style={styles.headerCenterAbs} pointerEvents="box-none">
              <View style={styles.headerGrabber} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                {isChristmas && <Snowflake size={10} color="#E6C07B" />}
                <Text style={[styles.headerOverline, { color: isChristmas ? '#A9B4AF' : colors.textSecondary }]}>
                  PLAYING NOW
                </Text>
                {isChristmas && <Snowflake size={10} color="#E6C07B" />}
              </View>
              <Text style={[styles.headerSource, { color: isChristmas ? '#E6C07B' : colors.mauve }]}>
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
                  backgroundColor: isChristmas
                    ? 'rgba(224, 90, 90, 0.22)'
                    : colors.mauveGlow,
                },
              ]}
              hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
              accessibilityLabel="Toggle lyrics"
            >
              <Mic2
                size={20}
                color={
                  isLyricsVisible
                    ? isChristmas
                      ? '#E6C07B'
                      : colors.mauve
                    : isChristmas
                      ? '#A9B4AF'
                      : colors.textSecondary
                }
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
              <ListPlus size={22} color={isChristmas ? '#E6C07B' : colors.mauve} />
            </TouchableOpacity>
          </View>
        </View>

          {/* Main Showcase: Queue / Synced Lyrics / Hero Artwork */}
          {isQueueVisible ? (
            <View
              style={[
                styles.panelBox,
                isChristmas && {
                  backgroundColor: '#1C2522',
                  borderColor: '#2A3631',
                },
              ]}
            >
              <View style={styles.panelHeader}>
                <Text style={[styles.panelTitle, isChristmas && { color: '#F2EFE9' }]}>
                  Up Next ({upNextTracks.length})
                </Text>
                <View style={styles.panelHeaderActions}>
                  {upNextTracks.length > 0 && (
                    <TouchableOpacity
                      onPress={clearQueue}
                      style={[
                        styles.panelChipBtn,
                        isChristmas && { backgroundColor: '#2A3631' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.panelChipText,
                          isChristmas && { color: '#E6C07B' },
                        ]}
                      >
                        Clear
                      </Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    onPress={() => setIsQueueVisible(false)}
                    style={styles.panelCloseBtn}
                  >
                    <X size={18} color={isChristmas ? '#A9B4AF' : Colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              </View>
              {upNextTracks.length === 0 ? (
                <View style={styles.lyricsLoadingCenter}>
                  <ListMusic size={34} color={isChristmas ? '#A9B4AF' : Colors.textMuted} />
                  <Text style={[styles.noLyricsTitle, isChristmas && { color: '#F2EFE9' }]}>
                    Queue is empty
                  </Text>
                  <Text style={[styles.noLyricsSubtitle, isChristmas && { color: '#A9B4AF' }]}>
                    Swipe right on discovery cards or tap + on any track to queue next.
                  </Text>
                </View>
              ) : (
                <FlatList
                  data={upNextTracks}
                  keyExtractor={(item, i) => `${item.videoId}_${i}`}
                  showsVerticalScrollIndicator={false}
                  renderItem={({ item, index }) => {
                    const actualIdx = safeQueueIndex + 1 + index;
                    return (
                      <TouchableOpacity
                        style={[
                          styles.queueRow,
                          isChristmas && { borderBottomColor: '#2A3631' },
                        ]}
                        onPress={() => playTrack(item, queue, actualIdx)}
                        activeOpacity={0.75}
                      >
                        <SongArtwork uri={item.artworkUrl} size={42} borderRadius={8} />
                        <View style={styles.queueMeta}>
                          <Text
                            style={[styles.queueTitle, isChristmas && { color: '#F2EFE9' }]}
                            numberOfLines={1}
                          >
                            {item.title}
                          </Text>
                          <Text
                            style={[styles.queueArtist, isChristmas && { color: '#A9B4AF' }]}
                            numberOfLines={1}
                          >
                            {item.artist}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  }}
                />
              )}
            </View>
          ) : isLyricsVisible ? (
            <View
              style={[
                styles.panelBox,
                isChristmas && {
                  backgroundColor: '#1C2522',
                  borderColor: '#2A3631',
                },
              ]}
            >
              {isChristmas && (
                <LinearGradient
                  colors={['rgba(20, 26, 24, 0.94)', 'rgba(28, 37, 34, 0.88)', 'rgba(42, 31, 32, 0.92)']}
                  locations={[0, 0.55, 1]}
                  style={StyleSheet.absoluteFill}
                  pointerEvents="none"
                />
              )}
              {isLoadingLyrics ? (
                <View style={styles.lyricsLoadingCenter}>
                  <ActivityIndicator size="large" color={isChristmas ? '#E6C07B' : colors.mauve} />
                  <Text style={[styles.lyricsLoadingText, isChristmas && { color: '#A9B4AF' }]}>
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
                        isChristmas={isChristmas}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          seekTo(item.timeMs);
                        }}
                      />
                    )}
                  />
                  <LinearGradient
                    colors={[
                      isChristmas ? '#141A18' : 'rgba(24, 24, 37, 0.92)',
                      'transparent',
                    ]}
                    style={styles.lyricsFadeTop}
                    pointerEvents="none"
                  />
                  <LinearGradient
                    colors={[
                      'transparent',
                      isChristmas ? '#241D1E' : 'rgba(24, 24, 37, 0.92)',
                    ]}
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
                    <Text style={[styles.plainLyricsText, isChristmas && { color: '#F2EFE9' }]}>
                      {lyrics.plain}
                    </Text>
                  </ScrollView>
                  <LinearGradient
                    colors={[
                      isChristmas ? '#141A18' : 'rgba(24, 24, 37, 0.92)',
                      'transparent',
                    ]}
                    style={styles.lyricsFadeTop}
                    pointerEvents="none"
                  />
                  <LinearGradient
                    colors={[
                      'transparent',
                      isChristmas ? '#241D1E' : 'rgba(24, 24, 37, 0.92)',
                    ]}
                    style={styles.lyricsFadeBottom}
                    pointerEvents="none"
                  />
                </View>
              ) : (
                <View style={styles.lyricsLoadingCenter}>
                  <Mic2 size={36} color={isChristmas ? '#A9B4AF' : Colors.textMuted} />
                  <Text style={[styles.noLyricsTitle, isChristmas && { color: '#F2EFE9' }]}>
                    No Lyrics Found
                  </Text>
                  <Text style={[styles.noLyricsSubtitle, isChristmas && { color: '#A9B4AF' }]}>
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
                    backgroundColor: isChristmas ? 'rgba(230, 192, 123, 0.18)' : colors.mauveGlow,
                    shadowColor: isChristmas ? '#E6C07B' : colors.mauve,
                  },
                  ambientTwinkleStyle,
                ]}
              />
              <SongArtwork
                uri={currentTrack.artworkUrl}
                size={ARTWORK_SIZE}
                borderRadius={20}
                iconSize={76}
              />
            </View>
          )}

          {/* Track Metadata + Download Offline Button */}
          <View style={styles.infoRow}>
            <View style={styles.infoTextWrap}>
              <Text
                style={[
                  styles.trackTitle,
                  { color: isChristmas ? '#F2EFE9' : colors.textPrimary },
                ]}
                numberOfLines={1}
              >
                {currentTrack.title}
              </Text>
              <Text
                style={[
                  styles.trackArtist,
                  { color: isChristmas ? '#A9B4AF' : colors.textSecondary },
                ]}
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
                isChristmas && { backgroundColor: '#1C2522', borderColor: '#2A3631' },
                liked &&
                  (isChristmas
                    ? { borderColor: '#E05A5A', backgroundColor: 'rgba(224, 90, 90, 0.16)' }
                    : { borderColor: colors.mauve, backgroundColor: colors.mauveGlow }),
              ]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel={liked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
            >
              <Heart
                size={20}
                color={
                  liked
                    ? isChristmas
                      ? '#E05A5A'
                      : colors.mauve
                    : isChristmas
                      ? '#A9B4AF'
                      : Colors.textSecondary
                }
                fill={liked ? (isChristmas ? '#E05A5A' : colors.mauve) : 'none'}
              />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleDownloadToggle}
              style={[
                styles.downloadCircle,
                isChristmas && { backgroundColor: '#1C2522', borderColor: '#2A3631' },
                downloaded && (isChristmas ? { borderColor: '#E6C07B', backgroundColor: 'rgba(230, 192, 123, 0.14)' } : styles.downloadCircleActive),
              ]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel={
                downloaded ? 'Remove offline download' : 'Download for offline listening'
              }
            >
              {downloading ? (
                <ActivityIndicator size="small" color={isChristmas ? '#E6C07B' : Colors.mauve} />
              ) : downloaded ? (
                <Check size={20} color={isChristmas ? '#E6C07B' : Colors.green} strokeWidth={2.5} />
              ) : (
                <Download size={20} color={isChristmas ? '#A9B4AF' : Colors.textSecondary} />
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
                      backgroundColor: isChristmas ? colors.peach : colors.mauve,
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
              <Text
                style={[
                  Typography.timestamp,
                  { color: isChristmas ? '#A9B4AF' : colors.textSecondary },
                ]}
              >
                {formatTime(currentPos)}
              </Text>
              <Text
                style={[
                  Typography.timestamp,
                  { color: isChristmas ? '#A9B4AF' : colors.textSecondary },
                ]}
              >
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
              <RotateCcw size={20} color={isChristmas ? '#A9B4AF' : Colors.textSecondary} />
              <Text style={[styles.jumpBtnText, isChristmas && { color: '#A9B4AF' }]}>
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
                color={isChristmas ? '#F2EFE9' : Colors.textPrimary}
                fill={isChristmas ? '#F2EFE9' : Colors.textPrimary}
              />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                togglePlayPause();
              }}
              style={[
                styles.playPauseButton,
                { backgroundColor: isChristmas ? '#E6C07B' : '#CDD6F4' },
              ]}
              accessibilityLabel={playbackState.isPlaying ? 'Pause' : 'Play'}
            >
              {isTrackLoading ? (
                <ActivityIndicator size="small" color={isChristmas ? '#141A18' : colors.canvas} />
              ) : playbackState.isPlaying ? (
                <Pause
                  size={32}
                  color={isChristmas ? '#141A18' : colors.canvas}
                  fill={isChristmas ? '#141A18' : colors.canvas}
                />
              ) : (
                <Play
                  size={32}
                  color={isChristmas ? '#141A18' : colors.canvas}
                  fill={isChristmas ? '#141A18' : colors.canvas}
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
                color={isChristmas ? '#F2EFE9' : Colors.textPrimary}
                fill={isChristmas ? '#F2EFE9' : Colors.textPrimary}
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
              <RotateCw size={20} color={isChristmas ? '#A9B4AF' : Colors.textSecondary} />
              <Text style={[styles.jumpBtnText, isChristmas && { color: '#A9B4AF' }]}>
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
                isChristmas && { backgroundColor: '#1C2522', borderColor: '#2A3631' },
                sleepTimerMode !== 'off' &&
                  (isChristmas
                    ? { borderColor: '#E05A5A', backgroundColor: 'rgba(224, 90, 90, 0.16)' }
                    : styles.utilityPillActive),
              ]}
              activeOpacity={0.8}
              accessibilityLabel="Sleep timer"
            >
              <Moon
                size={15}
                color={
                  sleepTimerMode !== 'off'
                    ? isChristmas
                      ? '#E6C07B'
                      : Colors.mauve
                    : isChristmas
                      ? '#A9B4AF'
                      : Colors.textSecondary
                }
              />
              <Text
                style={[
                  styles.utilityPillText,
                  isChristmas && { color: '#A9B4AF' },
                  sleepTimerMode !== 'off' &&
                    (isChristmas
                      ? { color: '#F2EFE9', fontWeight: '700' }
                      : styles.utilityPillTextActive),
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
                isChristmas && { backgroundColor: '#1C2522', borderColor: '#2A3631' },
                playbackState.loopMode &&
                  (isChristmas
                    ? { borderColor: '#E05A5A', backgroundColor: 'rgba(224, 90, 90, 0.16)' }
                    : styles.utilityPillActive),
              ]}
              activeOpacity={0.8}
              accessibilityLabel="Toggle repeat mode"
            >
              <Repeat
                size={15}
                color={
                  playbackState.loopMode
                    ? isChristmas
                      ? '#E6C07B'
                      : Colors.mauve
                    : isChristmas
                      ? '#A9B4AF'
                      : Colors.textSecondary
                }
              />
              <Text
                style={[
                  styles.utilityPillText,
                  isChristmas && { color: '#A9B4AF' },
                  playbackState.loopMode &&
                    (isChristmas
                      ? { color: '#F2EFE9', fontWeight: '700' }
                      : styles.utilityPillTextActive),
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
                isChristmas && { backgroundColor: '#1C2522', borderColor: '#2A3631' },
                isQueueVisible &&
                  (isChristmas
                    ? { borderColor: '#E05A5A', backgroundColor: 'rgba(224, 90, 90, 0.16)' }
                    : styles.utilityPillActive),
              ]}
              activeOpacity={0.8}
            >
              <ListMusic
                size={15}
                color={
                  isQueueVisible
                    ? isChristmas
                      ? '#E6C07B'
                      : Colors.mauve
                    : isChristmas
                      ? '#A9B4AF'
                      : Colors.textSecondary
                }
              />
              <Text
                style={[
                  styles.utilityPillText,
                  isChristmas && { color: '#A9B4AF' },
                  isQueueVisible &&
                    (isChristmas
                      ? { color: '#F2EFE9', fontWeight: '700' }
                      : styles.utilityPillTextActive),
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
            <View
              style={[
                styles.sleepSheet,
                isChristmas && { backgroundColor: '#141A18', borderColor: '#2A3631' },
              ]}
            >
              <View style={styles.sleepHeader}>
                <View style={styles.sleepTitleRow}>
                  <Moon size={18} color={isChristmas ? '#E6C07B' : Colors.mauve} />
                  <Text style={[styles.sleepTitle, isChristmas && { color: '#F2EFE9' }]}>
                    Sleep Timer
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setIsSleepTimerVisible(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <X size={20} color={isChristmas ? '#A9B4AF' : Colors.textMuted} />
                </TouchableOpacity>
              </View>

              {sleepTimerMode !== 'off' && (
                <View
                  style={[
                    styles.sleepActiveBanner,
                    isChristmas && { backgroundColor: '#1C2522', borderColor: '#2A3631' },
                  ]}
                >
                  <Text
                    style={[
                      styles.sleepActiveText,
                      isChristmas && { color: '#E6C07B' },
                    ]}
                  >
                    {sleepTimerMode === 'countdown'
                      ? `Pausing in ${formatSleepCountdown(sleepTimerRemainingSec)}`
                      : 'Pausing at end of current track'}
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      cancelSleepTimer();
                      setIsSleepTimerVisible(false);
                    }}
                    style={[
                      styles.sleepCancelBtn,
                      isChristmas && { backgroundColor: 'rgba(224, 90, 90, 0.18)' },
                    ]}
                  >
                    <Text
                      style={[
                        styles.sleepCancelText,
                        isChristmas && { color: '#E05A5A' },
                      ]}
                    >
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
                    style={[
                      styles.sleepPresetBtn,
                      isChristmas && { backgroundColor: '#1C2522', borderColor: '#2A3631' },
                    ]}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.sleepPresetText,
                        isChristmas && { color: '#F2EFE9' },
                      ]}
                    >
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
                    isChristmas && { backgroundColor: '#1C2522', borderColor: '#2A3631' },
                    sleepTimerMode === 'end_of_track' &&
                      (isChristmas
                        ? { borderColor: '#E05A5A', backgroundColor: 'rgba(224, 90, 90, 0.16)' }
                        : styles.sleepPresetBtnActive),
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.sleepPresetText,
                      isChristmas && { color: '#F2EFE9' },
                      sleepTimerMode === 'end_of_track' &&
                        (isChristmas ? { color: '#E6C07B' } : styles.sleepPresetTextActive),
                    ]}
                  >
                    End of track
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.sleepCustomRow}>
                <TextInput
                  style={[
                    styles.sleepCustomInput,
                    isChristmas && {
                      backgroundColor: '#1C2522',
                      borderColor: '#2A3631',
                      color: '#F2EFE9',
                    },
                  ]}
                  placeholder="Custom minutes..."
                  placeholderTextColor={isChristmas ? '#72827B' : Colors.textMuted}
                  keyboardType="number-pad"
                  value={customSleepMinutes}
                  onChangeText={setCustomSleepMinutes}
                  maxLength={3}
                />
                <TouchableOpacity
                  onPress={handleSetCustomSleepTimer}
                  style={[
                    styles.sleepCustomSetBtn,
                    isChristmas && { backgroundColor: '#E05A5A' },
                    !customSleepMinutes.trim() && { opacity: 0.45 },
                  ]}
                  disabled={!customSleepMinutes.trim()}
                  activeOpacity={0.85}
                >
                  <Text
                    style={[
                      styles.sleepCustomSetText,
                      isChristmas && { color: '#F2EFE9' },
                    ]}
                  >
                    Set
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
    left: 84,
    right: 84,
    alignItems: 'center',
    justifyContent: 'center',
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
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: Colors.textSecondary,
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
    width: ARTWORK_SIZE,
    height: PANEL_HEIGHT,
    alignSelf: 'center',
    backgroundColor: 'rgba(24, 24, 37, 0.78)',
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 20,
    overflow: 'hidden',
    marginVertical: 4,
    padding: 14,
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
    paddingVertical: 7,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderSubtle,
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
});
