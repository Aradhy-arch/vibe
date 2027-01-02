import React, { useCallback } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeInDown,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, Heart, Pause, Play, SkipForward, Sparkles } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { usePlayer } from '../context/PlayerContext';
import { useAppTheme } from '../hooks/useAppTheme';
import { useResponsive } from '../hooks/useResponsive';
import { Colors, Typography } from '../theme/catppuccin';
import { SongArtwork } from './SongArtwork';

export const MiniPlayerPill: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { colors, activeEvent, effectsEnabled } = useAppTheme();
  const isEventActive = effectsEnabled && activeEvent.id !== 'default';
  const { s, fs } = useResponsive();
  const {
    playbackState,
    togglePlayPause,
    skipNext,
    setIsNowPlayingExpanded,
    isDownloaded,
    isTrackLoading,
    isLiked,
    toggleLike,
  } = usePlayer();

  const currentTrack = playbackState.currentTrack;
  const safeDuration =
    Number.isFinite(playbackState.durationMs) && playbackState.durationMs > 0
      ? playbackState.durationMs
      : 0;
  const safePos =
    Number.isFinite(playbackState.positionMs) && playbackState.positionMs > 0
      ? playbackState.positionMs
      : 0;
  const progressRatio = safeDuration > 0 ? Math.min(Math.max(safePos / safeDuration, 0), 1) : 0;

  const translateY = useSharedValue(0);

  const expandNowPlaying = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsNowPlayingExpanded(true);
  }, [setIsNowPlayingExpanded]);

  const handlePlayPause = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    await togglePlayPause();
  };

  const handleSkipNext = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await skipNext();
  };

  // Upward drag expands into Now Playing
  const panGesture = Gesture.Pan()
    .activeOffsetY([-12, 12])
    .failOffsetX([-20, 20])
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

  const downloaded = isDownloaded(currentTrack.videoId);
  const liked = isLiked(currentTrack.videoId);
  const bottomInset = insets.bottom > 0 ? insets.bottom : 8;
  const bottomPosition = bottomInset + s(54);

  return (
    <Animated.View
      entering={FadeInDown.duration(240)}
      style={[
        styles.container,
        { bottom: bottomPosition, left: s(8), right: s(8) },
        animatedStyle,
      ]}
    >
      <View
        style={[
          styles.bar,
          {
            backgroundColor: colors.surface,
            borderColor: isEventActive ? colors.borderAccent : colors.border,
            paddingHorizontal: s(10),
            paddingVertical: s(7),
          },
        ]}
      >
        <GestureDetector gesture={panGesture}>
          <TouchableOpacity
            activeOpacity={0.92}
            onPress={expandNowPlaying}
            style={styles.barMainTap}
            accessibilityLabel="Open now playing"
          >
            {/* Album Art */}
            <SongArtwork
              uri={currentTrack.artworkUrl}
              size={s(42)}
              borderRadius={9}
              iconSize={s(19)}
            />

            {/* Track Meta */}
            <View style={styles.infoWrapper}>
              <Text style={[styles.title, { color: colors.textPrimary, fontSize: fs(13.5) }]} numberOfLines={1}>
                {currentTrack.title}
              </Text>
              <View style={styles.subRow}>
                {isEventActive && (
                  <Sparkles size={10} color={activeEvent.accentColor} strokeWidth={2.2} />
                )}
                {downloaded && (
                  <View style={styles.offlineDotWrap}>
                    <Check size={10} color={colors.green} strokeWidth={3} />
                  </View>
                )}
                <Text style={[styles.artist, { color: colors.textSecondary, fontSize: fs(11.5) }]} numberOfLines={1}>
                  {isTrackLoading ? 'Loading audio...' : currentTrack.artist}
                </Text>
              </View>
            </View>
          </TouchableOpacity>
        </GestureDetector>

        {/* Controls kept outside GestureDetector so Play/Pause & Next taps never conflict with drag */}
        <View style={styles.controls}>
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              void toggleLike(currentTrack);
            }}
            style={styles.nextBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel={liked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
          >
            <Heart
              size={s(17)}
              color={liked ? colors.mauve : colors.textSecondary}
              fill={liked ? colors.mauve : 'none'}
            />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handlePlayPause}
            style={[
              styles.playBtn,
              {
                width: s(34),
                height: s(34),
                borderRadius: s(17),
                backgroundColor: colors.mauve,
              },
            ]}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel={playbackState.isPlaying ? 'Pause' : 'Play'}
          >
            {isTrackLoading ? (
              <ActivityIndicator size="small" color={colors.canvas} />
            ) : playbackState.isPlaying ? (
              <Pause size={18} color={colors.canvas} fill={colors.canvas} />
            ) : (
              <Play size={18} color={colors.canvas} fill={colors.canvas} style={{ marginLeft: 1.5 }} />
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleSkipNext}
            style={styles.nextBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Skip to next track"
          >
            <SkipForward size={20} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        {/* Crisp Accent Progress Bar Along Bottom Edge */}
        <View style={styles.progressBarTrack} pointerEvents="none">
          <View
            style={[
              styles.progressBarFill,
              {
                width: `${Math.max(progressRatio * 100, 1)}%`,
                backgroundColor: colors.mauve,
              },
            ]}
          />
        </View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 10,
    right: 10,
    zIndex: 1000,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 10,
    paddingBottom: 10,
    position: 'relative',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 10,
  },
  barMainTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoWrapper: {
    flex: 1,
    marginLeft: 11,
    marginRight: 8,
    justifyContent: 'center',
  },
  title: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    gap: 5,
  },
  offlineDotWrap: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(166, 227, 161, 0.18)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  artist: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Colors.textSecondary,
    flex: 1,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  playBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.mauve,
    justifyContent: 'center',
    alignItems: 'center',
  },
  nextBtn: {
    padding: 6,
  },
  progressBarTrack: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 2.5,
    backgroundColor: 'rgba(205, 214, 244, 0.08)',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: Colors.mauve,
  },
});
