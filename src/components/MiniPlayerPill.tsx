import React from 'react';
import {
  Image,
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
import { Music, Pause, Play, SkipForward } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { usePlayer } from '../context/PlayerContext';
import { Colors, Typography } from '../theme/catppuccin';

export const MiniPlayerPill: React.FC = () => {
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
      if (event.translationY < -40 || event.velocityY < -300) {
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

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View style={[styles.container, animatedStyle]}>
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={expandNowPlaying}
          style={styles.pill}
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

          {/* Left Thumbnail */}
          {currentTrack.artworkUrl ? (
            <Image
              source={{ uri: currentTrack.artworkUrl }}
              style={styles.thumbnail}
              resizeMode="cover"
            />
          ) : (
            <View style={[styles.thumbnail, styles.fallbackThumbnail]}>
              <Music size={18} color={Colors.textMuted} />
            </View>
          )}

          {/* Center Info */}
          <View style={styles.infoWrapper}>
            <Text style={styles.title} numberOfLines={1}>
              {currentTrack.title}
            </Text>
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
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 10,
  },
  progressBarTrack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2.5,
    backgroundColor: 'rgba(69, 71, 90, 0.4)',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: Colors.mauve,
  },
  thumbnail: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.surface,
  },
  fallbackThumbnail: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  infoWrapper: {
    flex: 1,
    marginHorizontal: 12,
  },
  title: {
    ...Typography.titleMedium,
    fontSize: 14,
    fontWeight: '600',
  },
  artist: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
