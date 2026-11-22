import React from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeInDown,
  FadeOutDown,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Music, Pause, Play, SkipForward } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { usePlayer } from '../context/PlayerContext';
import { Colors, Typography } from '../theme/catppuccin';
import { SongArtwork } from './SongArtwork';

export const MiniPlayerPill: React.FC = () => {
  const insets = useSafeAreaInsets();
  const {
    playbackState,
    togglePlayPause,
    skipNext,
    setIsNowPlayingExpanded,
  } = usePlayer();

  const currentTrack = playbackState.currentTrack;
  const progressRatio =
    playbackState.durationMs > 0
      ? Math.min(playbackState.positionMs / playbackState.durationMs, 1)
      : 0;

  const translateY = useSharedValue(0);

  const expandNowPlaying = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setIsNowPlayingExpanded(true);
  };

  const handlePlayPause = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await togglePlayPause();
  };

  const handleSkipNext = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await skipNext();
  };

  // Upward drag expands into Now Playing
  const panGesture = Gesture.Pan()
    .onUpdate((event) => {
      if (event.translationY < 0) {
        translateY.value = event.translationY;
      }
    })
    .onEnd((event) => {
      if (event.translationY < -40 || event.velocityY > 300) {
        runOnJS(expandNowPlaying)();
      }
      translateY.value = withSpring(0);
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  if (!currentTrack) {
    return null;
  }

  const bottomPosition = (insets.bottom > 0 ? insets.bottom : 8) + 62;

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View
        entering={FadeInDown.duration(320).springify().damping(15)}
        exiting={FadeOutDown.duration(200)}
        style={[
          styles.container,
          { bottom: bottomPosition },
          animatedStyle,
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={expandNowPlaying}
          style={styles.pill}
          accessibilityLabel="Open now playing"
        >
          {/* Thin Mauve Progress Bar Line across top */}
          <View style={styles.progressBarTrack}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${Math.max(progressRatio * 100, 1)}%` },
              ]}
            />
          </View>

          {/* Left Thumbnail with Guaranteed Music Icon Base Layer */}
          <View style={styles.thumbnailWrapper}>
            <SongArtwork
              uri={currentTrack.artworkUrl}
              size={42}
              borderRadius={10}
              iconSize={20}
            />
          </View>

          {/* Center Info with Mauve Music Icon Indicator */}
          <View style={styles.infoWrapper}>
            <View style={styles.titleRow}>
              <Music size={13} color={Colors.mauve} style={styles.musicLeadingIcon} />
              <Text style={styles.title} numberOfLines={1}>
                {currentTrack.title}
              </Text>
            </View>
            <Text style={styles.artist} numberOfLines={1}>
              {currentTrack.artist}
            </Text>
          </View>

          {/* Controls */}
          <View style={styles.controls}>
            <TouchableOpacity
              onPress={handlePlayPause}
              style={styles.iconButton}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel={playbackState.isPlaying ? 'Pause' : 'Play'}
            >
              {playbackState.isPlaying ? (
                <Pause size={20} color={Colors.mauve} />
              ) : (
                <Play size={20} color={Colors.mauve} />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleSkipNext}
              style={styles.iconButton}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Skip to next track"
            >
              <SkipForward size={20} color={Colors.textPrimary} />
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Animated.View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 84, // Sits comfortably above navigation switcher and safe insets
    left: 14,
    right: 14,
    zIndex: 1000,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 12,
    position: 'relative',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 8,
  },
  progressBarTrack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2.5,
    backgroundColor: 'rgba(203, 166, 247, 0.15)',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: Colors.mauve,
  },
  thumbnailWrapper: {
    position: 'relative',
  },
  infoWrapper: {
    flex: 1,
    marginLeft: 10,
    marginRight: 8,
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  musicLeadingIcon: {
    marginRight: 4,
  },
  title: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textPrimary,
    flex: 1,
  },
  artist: {
    ...Typography.caption,
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconButton: {
    padding: 6,
  },
});
