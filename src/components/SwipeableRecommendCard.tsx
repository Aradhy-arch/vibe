import React from 'react';
import {
  Dimensions,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Check, ListPlus, Music, Trash2 } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { Colors, Typography } from '../theme/catppuccin';
import { Track } from '../types';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SWIPE_THRESHOLD = SCREEN_WIDTH * 0.35;

interface SwipeableRecommendCardProps {
  track: Track;
  onSwipeLeft: (track: Track) => void; // Dismiss
  onSwipeRight: (track: Track) => void; // Quick Queue
  onTap: (track: Track) => void;
  isTopCard?: boolean;
}

export const SwipeableRecommendCard: React.FC<SwipeableRecommendCardProps> = ({
  track,
  onSwipeLeft,
  onSwipeRight,
  onTap,
  isTopCard = true,
}) => {
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const triggerHaptic = (style: Haptics.ImpactFeedbackStyle) => {
    Haptics.impactAsync(style);
  };

  const handleDismiss = () => {
    onSwipeLeft(track);
  };

  const handleQueue = () => {
    onSwipeRight(track);
  };

  const panGesture = Gesture.Pan()
    .enabled(isTopCard)
    .onUpdate((event) => {
      translateX.value = event.translationX;
      translateY.value = event.translationY * 0.25;
    })
    .onEnd((event) => {
      if (translateX.value < -SWIPE_THRESHOLD) {
        // Fling off to the left (Dismiss)
        runOnJS(triggerHaptic)(Haptics.ImpactFeedbackStyle.Light);
        translateX.value = withTiming(-SCREEN_WIDTH * 1.5, { duration: 250 }, () => {
          runOnJS(handleDismiss)();
        });
      } else if (translateX.value > SWIPE_THRESHOLD) {
        // Fling off to the right (Quick Queue / Save)
        runOnJS(triggerHaptic)(Haptics.ImpactFeedbackStyle.Medium);
        translateX.value = withTiming(SCREEN_WIDTH * 1.5, { duration: 250 }, () => {
          runOnJS(handleQueue)();
        });
      } else {
        // Spring back to center
        translateX.value = withSpring(0, { damping: 15 });
        translateY.value = withSpring(0, { damping: 15 });
      }
    });

  const cardAnimatedStyle = useAnimatedStyle(() => {
    const rotate = interpolate(
      translateX.value,
      [-SCREEN_WIDTH / 2, 0, SCREEN_WIDTH / 2],
      [-12, 0, 12]
    );

    return {
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value },
        { rotate: `${rotate}deg` },
      ],
    };
  });

  const rightOverlayStyle = useAnimatedStyle(() => {
    const opacity = interpolate(translateX.value, [20, SWIPE_THRESHOLD], [0, 0.9]);
    return { opacity };
  });

  const leftOverlayStyle = useAnimatedStyle(() => {
    const opacity = interpolate(translateX.value, [-SWIPE_THRESHOLD, -20], [0.9, 0]);
    return { opacity };
  });

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View style={[styles.cardContainer, cardAnimatedStyle]}>
        <TouchableOpacity
          activeOpacity={0.92}
          onPress={() => onTap(track)}
          style={styles.innerCard}
        >
          {/* Cover Art */}
          <View style={styles.imageWrapper}>
            {track.artworkUrl ? (
              <Image source={{ uri: track.artworkUrl }} style={styles.artwork} resizeMode="cover" />
            ) : (
              <View style={[styles.artwork, styles.artworkFallback]}>
                <Music size={48} color={Colors.textMuted} />
              </View>
            )}

            {/* Quick Queue Glow / Overlay Indicator (Swiping Right) */}
            <Animated.View style={[styles.swipeOverlay, styles.queueOverlay, rightOverlayStyle]}>
              <View style={styles.overlayPill}>
                <ListPlus size={22} color={Colors.mauve} />
                <Text style={styles.queueOverlayText}>ADD TO QUEUE</Text>
              </View>
            </Animated.View>

            {/* Dismiss Glow / Overlay Indicator (Swiping Left) */}
            <Animated.View style={[styles.swipeOverlay, styles.dismissOverlay, leftOverlayStyle]}>
              <View style={[styles.overlayPill, styles.dismissPill]}>
                <Trash2 size={22} color={Colors.red} />
                <Text style={styles.dismissOverlayText}>DISMISS</Text>
              </View>
            </Animated.View>

            {/* Duration Badge */}
            <View style={styles.durationBadge}>
              <Text style={styles.durationText}>{formatDuration(track.durationSec)}</Text>
            </View>
          </View>

          {/* Metadata Section */}
          <View style={styles.metadataContainer}>
            <Text style={styles.title} numberOfLines={1}>
              {track.title}
            </Text>
            <Text style={styles.artist} numberOfLines={1}>
              {track.artist}
            </Text>
          </View>
        </TouchableOpacity>
      </Animated.View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  cardContainer: {
    width: SCREEN_WIDTH - 40,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 20,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
  },
  innerCard: {
    width: '100%',
  },
  imageWrapper: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: Colors.surfacePill,
    position: 'relative',
    overflow: 'hidden',
  },
  artwork: {
    width: '100%',
    height: '100%',
  },
  artworkFallback: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  swipeOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
  },
  queueOverlay: {
    backgroundColor: 'rgba(203, 166, 247, 0.4)',
  },
  dismissOverlay: {
    backgroundColor: 'rgba(243, 139, 168, 0.4)',
  },
  overlayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.canvas,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 30,
    borderColor: Colors.mauve,
    borderWidth: 1.5,
  },
  dismissPill: {
    borderColor: Colors.red,
  },
  queueOverlayText: {
    color: Colors.mauve,
    fontWeight: '800',
    fontSize: 14,
    letterSpacing: 0.5,
  },
  dismissOverlayText: {
    color: Colors.red,
    fontWeight: '800',
    fontSize: 14,
    letterSpacing: 0.5,
  },
  durationBadge: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: 'rgba(30, 30, 46, 0.85)',
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  durationText: {
    ...Typography.timestamp,
    fontSize: 11,
    color: Colors.textPrimary,
  },
  metadataContainer: {
    padding: 16,
  },
  title: {
    ...Typography.titleMedium,
    fontSize: 18,
  },
  artist: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginTop: 4,
  },
});
