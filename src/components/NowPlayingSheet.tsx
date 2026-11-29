import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Modal,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Check,
  ChevronDown,
  Download,
  ListPlus,
  Mic2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { usePlayer } from '../context/PlayerContext';
import { getTrackLyrics, LyricLine, TrackLyrics } from '../services/lyricsService';
import { Colors, Typography } from '../theme/catppuccin';
import { AddToPlaylistModal } from './AddToPlaylistModal';
import { SongArtwork } from './SongArtwork';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const ARTWORK_SIZE = Math.min(SCREEN_WIDTH - 64, 340);

const AnimatedLyricLine: React.FC<{
  text: string;
  isActive: boolean;
  onPress: () => void;
}> = React.memo(({ text, isActive, onPress }) => {
  const opacity = useSharedValue(isActive ? 1.0 : 0.45);
  const scale = useSharedValue(isActive ? 1.06 : 1.0);

  useEffect(() => {
    opacity.value = withTiming(isActive ? 1.0 : 0.45, { duration: 250 });
    scale.value = withSpring(isActive ? 1.06 : 1.0, { damping: 14, stiffness: 120 });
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
  const {
    playbackState,
    settings,
    isNowPlayingExpanded,
    setIsNowPlayingExpanded,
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
  } = usePlayer();

  const [isAddToPlaylistVisible, setIsAddToPlaylistVisible] = useState(false);
  const [isLyricsVisible, setIsLyricsVisible] = useState(false);
  const [lyrics, setLyrics] = useState<TrackLyrics | null>(null);
  const [isLoadingLyrics, setIsLoadingLyrics] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubPositionMs, setScrubPositionMs] = useState(0);
  const [trackWidth, setTrackWidth] = useState(Math.max(SCREEN_WIDTH - 48, 1));

  const lyricsListRef = useRef<FlatList<LyricLine>>(null);
  const currentTrack = playbackState.currentTrack;
  const safePositionMs = Number.isFinite(playbackState.positionMs) && playbackState.positionMs > 0 ? playbackState.positionMs : 0;
  const currentPos = isScrubbing && Number.isFinite(scrubPositionMs) ? scrubPositionMs : safePositionMs;
  const duration = Number.isFinite(playbackState.durationMs) && playbackState.durationMs > 0 ? playbackState.durationMs : 1000;
  const progressRatio = Math.min(Math.max(currentPos / duration, 0), 1);

  const downloaded = currentTrack ? isDownloaded(currentTrack.videoId) : false;
  const downloading = currentTrack ? isDownloading(currentTrack.videoId) : false;

  // Fetch lyrics when track changes or lyrics mode is opened
  useEffect(() => {
    let isCancelled = false;
    async function loadLyrics() {
      if (!currentTrack) {
        setLyrics(null);
        return;
      }
      setIsLoadingLyrics(true);
      try {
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

  // Synchronized active lyric line calculation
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

  // Auto-scroll lyrics view to keep current active line in focus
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
    setIsNowPlayingExpanded(false);
  }, [setIsNowPlayingExpanded]);

  const sheetTranslateY = useSharedValue(0);

  useEffect(() => {
    if (isNowPlayingExpanded) {
      sheetTranslateY.value = 0;
    }
  }, [isNowPlayingExpanded, sheetTranslateY]);

  // Dedicated dismiss gesture attached ONLY to the header/drag area
  const dismissGesture = Gesture.Pan()
    .activeOffsetY([10, 9999])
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

  // Isolated touch scrubber using PanResponder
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

  if (!currentTrack) return null;

  return (
    <Modal
      visible={isNowPlayingExpanded}
      animationType="slide"
      transparent={false}
      onRequestClose={closeSheet}
    >
      <GestureHandlerRootView style={styles.canvas}>
        <Animated.View
          style={[
            styles.content,
            {
              paddingTop: Math.max(insets.top, 12) + 6,
              paddingBottom: insets.bottom > 0 ? insets.bottom : 20,
            },
            sheetAnimatedStyle,
          ]}
        >
          {/* Header with dismiss drag handle & action icons */}
          <GestureDetector gesture={dismissGesture}>
            <View style={styles.header}>
              <TouchableOpacity
                onPress={closeSheet}
                style={styles.collapseButton}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                accessibilityLabel="Collapse player"
              >
                <ChevronDown size={28} color={Colors.textPrimary} />
              </TouchableOpacity>
              <View style={styles.dragPill} />
              <View style={styles.headerActions}>
                {/* Lyrics Mode Toggle Button */}
                <TouchableOpacity
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setIsLyricsVisible((prev) => !prev);
                  }}
                  style={[
                    styles.headerActionBtn,
                    isLyricsVisible && styles.headerActionBtnActive,
                  ]}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  accessibilityLabel="Toggle lyrics"
                >
                  <Mic2
                    size={21}
                    color={isLyricsVisible ? Colors.mauve : Colors.textSecondary}
                  />
                </TouchableOpacity>

                {/* Add to Playlist Button */}
                <TouchableOpacity
                  onPress={() => setIsAddToPlaylistVisible(true)}
                  style={styles.headerActionBtn}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  accessibilityLabel="Add to playlist"
                >
                  <ListPlus size={22} color={Colors.mauve} />
                </TouchableOpacity>
              </View>
            </View>
          </GestureDetector>

          {/* Center Area: Album Artwork OR Live Synchronized Lyrics Viewer */}
          {isLyricsVisible ? (
            <View style={styles.lyricsContainer}>
              {isLoadingLyrics ? (
                <View style={styles.lyricsLoadingCenter}>
                  <ActivityIndicator size="large" color={Colors.mauve} />
                  <Text style={styles.lyricsLoadingText}>Loading lyrics...</Text>
                </View>
              ) : lyrics?.synced && lyrics.synced.length > 0 ? (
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
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        seekTo(item.timeMs);
                      }}
                    />
                  )}
                />
              ) : lyrics?.plain ? (
                <ScrollView
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={styles.plainLyricsContent}
                  style={{ flex: 1, width: '100%' }}
                >
                  <Text style={styles.plainLyricsText}>{lyrics.plain}</Text>
                </ScrollView>
              ) : (
                <View style={styles.lyricsLoadingCenter}>
                  <Mic2 size={36} color={Colors.textMuted} />
                  <Text style={styles.noLyricsTitle}>No Lyrics Found</Text>
                  <Text style={styles.noLyricsSubtitle}>
                    Lyrics for "{currentTrack.title}" are not yet cataloged.
                  </Text>
                </View>
              )}
            </View>
          ) : (
            /* High-Resolution 1:1 Album Artwork with Ambient Glow */
            <View style={styles.artworkContainer}>
              <View style={styles.ambientGlow} />
              <SongArtwork
                uri={currentTrack.artworkUrl}
                size={ARTWORK_SIZE}
                borderRadius={24}
                iconSize={72}
              />
            </View>
          )}

          {/* Track Title & Clean Artist */}
          <View style={styles.infoSection}>
            <Text style={styles.trackTitle} numberOfLines={2}>
              {currentTrack.title}
            </Text>
            <Text style={styles.trackArtist} numberOfLines={1}>
              {currentTrack.artist}
            </Text>
          </View>

          {/* Scrubbable Mauve Progress Bar & Tabular Timestamps */}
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
                    { width: `${progressRatio * 100}%` },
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
              <Text style={Typography.timestamp}>{formatTime(currentPos)}</Text>
              <Text style={Typography.timestamp}>{formatTime(duration)}</Text>
            </View>
          </View>

          {/* Auxiliary Controls Row: Quick-Seeks on the Left, Loop & Download on the Right */}
          <View style={styles.auxControlsRow}>
            <View style={styles.quickSeekGroup}>
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  quickSeek('backward');
                }}
                style={styles.seekPill}
              >
                <RotateCcw size={15} color={Colors.textSecondary} />
                <Text style={styles.seekPillText}>-{settings.seekStep}s</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  quickSeek('forward');
                }}
                style={styles.seekPill}
              >
                <RotateCw size={15} color={Colors.textSecondary} />
                <Text style={styles.seekPillText}>+{settings.seekStep}s</Text>
              </TouchableOpacity>
            </View>

            {/* Loop button on the right side and Download button at the right */}
            <View style={styles.rightActionsGroup}>
              {/* Loop Toggle on Right Side */}
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  toggleLoop();
                }}
                style={[
                  styles.utilityButton,
                  playbackState.loopMode && styles.utilityButtonActive,
                ]}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Toggle loop mode"
              >
                <Repeat
                  size={20}
                  color={playbackState.loopMode ? Colors.mauve : Colors.textMuted}
                />
              </TouchableOpacity>

              {/* Download Offline Button at the Right */}
              <TouchableOpacity
                onPress={handleDownloadToggle}
                style={[
                  styles.utilityButton,
                  downloaded && styles.downloadButtonActive,
                ]}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel={
                  downloaded ? 'Remove offline download' : 'Download for offline listening'
                }
              >
                {downloading ? (
                  <ActivityIndicator size="small" color={Colors.mauve} />
                ) : downloaded ? (
                  <Check size={20} color={Colors.mauve} />
                ) : (
                  <Download size={20} color={Colors.textMuted} />
                )}
              </TouchableOpacity>
            </View>
          </View>

          {/* Main Playback Transport Row (Skip Back, Big Play/Pause, Skip Next) */}
          <View style={styles.mainControlsRow}>
            {/* Previous Track */}
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                skipPrevious();
              }}
              style={styles.navButton}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityLabel="Previous track"
            >
              <SkipBack size={30} color={Colors.textPrimary} />
            </TouchableOpacity>

            {/* Play / Pause Main Button */}
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                togglePlayPause();
              }}
              style={styles.playPauseButton}
              accessibilityLabel={playbackState.isPlaying ? 'Pause' : 'Play'}
            >
              {playbackState.isPlaying ? (
                <Pause size={34} color={Colors.canvas} />
              ) : (
                <Play size={34} color={Colors.canvas} style={{ marginLeft: 3 }} />
              )}
            </TouchableOpacity>

            {/* Next Track */}
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                skipNext();
              }}
              style={styles.navButton}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityLabel="Next track"
            >
              <SkipForward size={30} color={Colors.textPrimary} />
            </TouchableOpacity>
          </View>
        </Animated.View>

        {/* Add to Playlist Modal */}
        <AddToPlaylistModal
          visible={isAddToPlaylistVisible}
          onClose={() => setIsAddToPlaylistVisible(false)}
          track={currentTrack}
        />
      </GestureHandlerRootView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  canvas: {
    flex: 1,
    backgroundColor: Colors.canvas,
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 36,
    justifyContent: 'space-between',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  collapseButton: {
    padding: 6,
  },
  dragPill: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.border,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerActionBtn: {
    padding: 6,
    borderRadius: 16,
  },
  headerActionBtnActive: {
    backgroundColor: 'rgba(203, 166, 247, 0.18)',
  },
  artworkContainer: {
    alignSelf: 'center',
    position: 'relative',
    marginVertical: 8,
  },
  ambientGlow: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    bottom: -10,
    borderRadius: 24,
    backgroundColor: Colors.mauveGlow,
    shadowColor: Colors.mauve,
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.45,
    shadowRadius: 28,
  },
  lyricsContainer: {
    width: ARTWORK_SIZE,
    height: ARTWORK_SIZE,
    alignSelf: 'center',
    backgroundColor: 'rgba(30, 30, 46, 0.7)',
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 24,
    overflow: 'hidden',
    marginVertical: 8,
    paddingHorizontal: 16,
  },
  lyricsLoadingCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  lyricsLoadingText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 12,
  },
  lyricsListContent: {
    paddingVertical: 48,
  },
  lyricLineHit: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lyricLineText: {
    ...Typography.body,
    fontSize: 16,
    lineHeight: 24,
    color: '#6C7086',
    fontWeight: '500',
    textAlign: 'center',
    flexShrink: 1,
    flexWrap: 'wrap',
  },
  lyricLineActive: {
    color: Colors.mauve,
    fontSize: 19,
    lineHeight: 27,
    fontWeight: '700',
  },
  plainLyricsContent: {
    paddingVertical: 24,
    paddingHorizontal: 12,
  },
  plainLyricsText: {
    ...Typography.body,
    color: Colors.textPrimary,
    fontSize: 15,
    lineHeight: 25,
    textAlign: 'center',
    flexShrink: 1,
    flexWrap: 'wrap',
  },
  noLyricsTitle: {
    ...Typography.titleMedium,
    color: Colors.textPrimary,
    marginTop: 12,
    fontSize: 16,
  },
  noLyricsSubtitle: {
    ...Typography.caption,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  infoSection: {
    marginTop: 6,
    marginBottom: 10,
  },
  trackTitle: {
    ...Typography.titleLarge,
    fontSize: 22,
    lineHeight: 28,
  },
  trackArtist: {
    ...Typography.body,
    fontSize: 16,
    color: Colors.textSecondary,
    marginTop: 4,
  },
  scrubberContainer: {
    marginVertical: 4,
  },
  scrubberTrackHit: {
    paddingVertical: 14,
    justifyContent: 'center',
  },
  scrubberTrack: {
    height: 5,
    borderRadius: 2.5,
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.borderSubtle,
    borderWidth: 1,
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
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: Colors.mauve,
    marginLeft: -7,
    borderColor: Colors.canvas,
    borderWidth: 2,
  },
  timestampRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  auxControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    marginBottom: 4,
  },
  quickSeekGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  seekPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 16,
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.border,
    borderWidth: 1,
  },
  seekPillText: {
    ...Typography.timestamp,
    fontSize: 11,
    color: Colors.textSecondary,
  },
  rightActionsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  utilityButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.border,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  utilityButtonActive: {
    borderColor: Colors.mauve,
    backgroundColor: 'rgba(203, 166, 247, 0.15)',
  },
  downloadButtonActive: {
    borderColor: Colors.mauve,
    backgroundColor: 'rgba(203, 166, 247, 0.15)',
  },
  mainControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 36,
    marginTop: 8,
    marginBottom: 8,
  },
  navButton: {
    padding: 10,
  },
  playPauseButton: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: Colors.mauve,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: Colors.mauve,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
  },
});
