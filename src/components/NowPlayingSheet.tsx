import React, { useState } from 'react';
import {
  Dimensions,
  Image,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import {
  ChevronDown,
  ListPlus,
  Music,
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
import { Colors, Typography } from '../theme/catppuccin';
import { AddToPlaylistModal } from './AddToPlaylistModal';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const ARTWORK_SIZE = Math.min(SCREEN_WIDTH - 64, 340);

export const NowPlayingSheet: React.FC = () => {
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
  } = usePlayer();

  const [isAddToPlaylistVisible, setIsAddToPlaylistVisible] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubPositionMs, setScrubPositionMs] = useState(0);

  const currentTrack = playbackState.currentTrack;
  const currentPos = isScrubbing ? scrubPositionMs : playbackState.positionMs;
  const duration = playbackState.durationMs || 1000;
  const progressRatio = Math.min(Math.max(currentPos / duration, 0), 1);

  const formatTime = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = Math.floor(totalSec % 60);
    return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const closeSheet = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setIsNowPlayingExpanded(false);
  };

  const sheetTranslateY = useSharedValue(0);

  const dismissGesture = Gesture.Pan()
    .onUpdate((event) => {
      if (event.translationY > 0) {
        sheetTranslateY.value = event.translationY;
      }
    })
    .onEnd((event) => {
      if (event.translationY > 100 || event.velocityY > 600) {
        runOnJS(closeSheet)();
      }
      sheetTranslateY.value = withSpring(0);
    });

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: sheetTranslateY.value }],
  }));

  // Scrub bar gesture
  const scrubBarWidth = SCREEN_WIDTH - 48;
  const scrubGesture = Gesture.Pan()
    .onBegin((e) => {
      runOnJS(setIsScrubbing)(true);
      const ratio = Math.max(0, Math.min(e.x / scrubBarWidth, 1));
      runOnJS(setScrubPositionMs)(ratio * duration);
    })
    .onUpdate((e) => {
      const ratio = Math.max(0, Math.min(e.x / scrubBarWidth, 1));
      runOnJS(setScrubPositionMs)(ratio * duration);
    })
    .onEnd((e) => {
      const ratio = Math.max(0, Math.min(e.x / scrubBarWidth, 1));
      const targetMs = ratio * duration;
      runOnJS(seekTo)(targetMs);
      runOnJS(setIsScrubbing)(false);
    });

  if (!currentTrack) return null;

  return (
    <Modal
      visible={isNowPlayingExpanded}
      animationType="slide"
      transparent={false}
      onRequestClose={closeSheet}
    >
      <View style={styles.canvas}>
        <GestureDetector gesture={dismissGesture}>
          <Animated.View style={[styles.content, sheetAnimatedStyle]}>
            {/* Header / Collapse Bar */}
            <View style={styles.header}>
              <TouchableOpacity
                onPress={closeSheet}
                style={styles.collapseButton}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <ChevronDown size={28} color={Colors.textPrimary} />
              </TouchableOpacity>
              <View style={styles.dragPill} />
              <TouchableOpacity
                onPress={() => setIsAddToPlaylistVisible(true)}
                style={styles.addPlaylistButton}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <ListPlus size={22} color={Colors.mauve} />
              </TouchableOpacity>
            </View>

            {/* High-Resolution 1:1 Album Artwork with Ambient Glow */}
            <View style={styles.artworkContainer}>
              <View style={styles.ambientGlow} />
              {currentTrack.artworkUrl ? (
                <Image
                  source={{ uri: currentTrack.artworkUrl }}
                  style={styles.artwork}
                  resizeMode="cover"
                />
              ) : (
                <View style={[styles.artwork, styles.fallbackArtwork]}>
                  <Music size={72} color={Colors.textMuted} />
                </View>
              )}
            </View>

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
              <GestureDetector gesture={scrubGesture}>
                <View style={styles.scrubberTrackHit}>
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
              </GestureDetector>
              <View style={styles.timestampRow}>
                <Text style={Typography.timestamp}>{formatTime(currentPos)}</Text>
                <Text style={Typography.timestamp}>{formatTime(duration)}</Text>
              </View>
            </View>

            {/* Playback Controls & Quick-Seek Pills */}
            <View style={styles.controlsSection}>
              {/* Loop Toggle */}
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  toggleLoop();
                }}
                style={[
                  styles.loopButton,
                  playbackState.loopMode && styles.loopButtonActive,
                ]}
              >
                <Repeat
                  size={20}
                  color={playbackState.loopMode ? Colors.mauve : Colors.textMuted}
                />
              </TouchableOpacity>

              {/* Quick-Seek Backward (±5s, ±10s, ±15s) */}
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  quickSeek('backward');
                }}
                style={styles.seekPill}
              >
                <RotateCcw size={16} color={Colors.textSecondary} />
                <Text style={styles.seekPillText}>-{settings.seekStep}s</Text>
              </TouchableOpacity>

              {/* Previous Track */}
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  skipPrevious();
                }}
                style={styles.navButton}
              >
                <SkipBack size={26} color={Colors.textPrimary} />
              </TouchableOpacity>

              {/* Play / Pause Main Button */}
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  togglePlayPause();
                }}
                style={styles.playPauseButton}
              >
                {playbackState.isPlaying ? (
                  <Pause size={32} color={Colors.canvas} />
                ) : (
                  <Play size={32} color={Colors.canvas} style={{ marginLeft: 3 }} />
                )}
              </TouchableOpacity>

              {/* Next Track */}
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  skipNext();
                }}
                style={styles.navButton}
              >
                <SkipForward size={26} color={Colors.textPrimary} />
              </TouchableOpacity>

              {/* Quick-Seek Forward (±5s, ±10s, ±15s) */}
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  quickSeek('forward');
                }}
                style={styles.seekPill}
              >
                <RotateCw size={16} color={Colors.textSecondary} />
                <Text style={styles.seekPillText}>+{settings.seekStep}s</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        </GestureDetector>

        {/* Add to Playlist Modal */}
        <AddToPlaylistModal
          visible={isAddToPlaylistVisible}
          onClose={() => setIsAddToPlaylistVisible(false)}
          track={currentTrack}
        />
      </View>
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
    marginBottom: 8,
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
  addPlaylistButton: {
    padding: 6,
  },
  artworkContainer: {
    alignSelf: 'center',
    position: 'relative',
    marginVertical: 12,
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
  artwork: {
    width: ARTWORK_SIZE,
    height: ARTWORK_SIZE,
    borderRadius: 24,
    borderColor: Colors.border,
    borderWidth: 1,
  },
  fallbackArtwork: {
    backgroundColor: Colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  infoSection: {
    marginTop: 8,
    marginBottom: 16,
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
    marginVertical: 8,
  },
  scrubberTrackHit: {
    paddingVertical: 10,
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
    marginTop: 6,
  },
  controlsSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  loopButton: {
    padding: 8,
    borderRadius: 20,
  },
  loopButtonActive: {
    backgroundColor: 'rgba(203, 166, 247, 0.15)',
  },
  seekPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 8,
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
  navButton: {
    padding: 8,
  },
  playPauseButton: {
    width: 68,
    height: 68,
    borderRadius: 34,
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
