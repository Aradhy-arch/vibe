import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Heart, ListPlus, Music, Play, Trash2 } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useResponsive } from '../hooks/useResponsive';
import { Colors, Typography } from '../theme/catppuccin';
import { Track } from '../types';

export function getRecommendCardHeight(width: number, height: number, scaleFn: (n: number) => number): number {
  const cardWidth = Math.min(width - scaleFn(36), 440);
  return Math.round(Math.min(cardWidth * 0.88, height * 0.37, 324));
}

interface SwipeableRecommendCardProps {
  track: Track;
  onSwipeLeft: (track: Track) => void; // Dismiss
  onSwipeRight: (track: Track) => void; // Quick Queue or I Like This
  onTap: (track: Track) => void;
  isTopCard?: boolean;
  swipeRightMode?: 'queue' | 'like';
}

const SwipeableRecommendCardComponent: React.FC<SwipeableRecommendCardProps> = ({
  track,
  onSwipeLeft,
  onSwipeRight,
  onTap,
  isTopCard = true,
  swipeRightMode = 'queue',
}) => {
  const { width, height, s, fs } = useResponsive();
  const cardWidth = Math.min(width - s(36), 440);
  const cardHeight = getRecommendCardHeight(width, height, s);
  const swipeThreshold = width * 0.34;

  const [imgError, setImgError] = useState(false);
  const [isImgLoaded, setIsImgLoaded] = useState(false);
  const hasTriggeredRef = useRef(false);
  const isMountedRef = useRef(true);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    hasTriggeredRef.current = false;
    setImgError(false);
    setIsImgLoaded(false);
    translateX.value = 0;
    translateY.value = 0;
  }, [track.videoId, translateX, translateY]);

  const rawArt = typeof track.artworkUrl === 'string' ? track.artworkUrl.trim() : '';
  const normalizedArt = rawArt.startsWith('//') ? `https:${rawArt}` : rawArt;

  const formatDuration = (sec: number) => {
    const safeSec = Number.isFinite(sec) && sec > 0 ? sec : 0;
    const m = Math.floor(safeSec / 60);
    const s = Math.floor(safeSec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const triggerHaptic = useCallback((style: Haptics.ImpactFeedbackStyle) => {
    Haptics.impactAsync(style).catch(() => {});
  }, []);

  const handleDismiss = useCallback(() => {
    if (!isMountedRef.current || hasTriggeredRef.current) return;
    hasTriggeredRef.current = true;
    onSwipeLeft(track);
  }, [onSwipeLeft, track]);

  const handleQueue = useCallback(() => {
    if (!isMountedRef.current || hasTriggeredRef.current) return;
    hasTriggeredRef.current = true;
    onSwipeRight(track);
  }, [onSwipeRight, track]);

  const panGesture = Gesture.Pan()
    .enabled(isTopCard)
    .activeOffsetX([-15, 15])
    .failOffsetY([-15, 15])
    .onUpdate((event) => {
      translateX.value = event.translationX;
      translateY.value = event.translationY * 0.2;
    })
    .onEnd(() => {
      if (translateX.value < -swipeThreshold) {
        runOnJS(triggerHaptic)(Haptics.ImpactFeedbackStyle.Light);
        translateX.value = withTiming(-width * 1.5, { duration: 240 }, (finished) => {
          'worklet';
          if (finished) {
            runOnJS(handleDismiss)();
          }
        });
      } else if (translateX.value > swipeThreshold) {
        runOnJS(triggerHaptic)(Haptics.ImpactFeedbackStyle.Medium);
        translateX.value = withTiming(width * 1.5, { duration: 240 }, (finished) => {
          'worklet';
          if (finished) {
            runOnJS(handleQueue)();
          }
        });
      } else {
        translateX.value = withSpring(0, { damping: 16 });
        translateY.value = withSpring(0, { damping: 16 });
      }
    });

  const cardAnimatedStyle = useAnimatedStyle(() => {
    const rotate = interpolate(
      translateX.value,
      [-width / 2, 0, width / 2],
      [-10, 0, 10]
    );

    return {
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value },
        { rotate: `${rotate}deg` },
      ],
    };
  });

  const rightOverlayStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [20, swipeThreshold], [0, 0.92]),
  }));

  const leftOverlayStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [-swipeThreshold, -20], [0.92, 0]),
  }));

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View
        style={[
          styles.cardContainer,
          { width: cardWidth, borderRadius: s(20) },
          cardAnimatedStyle,
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.94}
          onPress={() => onTap(track)}
          style={styles.innerCard}
        >
          <View style={[styles.imageWrapper, { height: cardHeight }]} pointerEvents="none">
            <View style={[StyleSheet.absoluteFill, styles.artworkFallback]} pointerEvents="none">
              <Music size={s(58)} color={Colors.mauve} />
            </View>

            {normalizedArt.length > 0 && !imgError && (
              <Image
                source={{ uri: normalizedArt }}
                style={[StyleSheet.absoluteFill, { opacity: isImgLoaded ? 1 : 0 }]}
                resizeMode="cover"
                onLoad={() => {
                  setIsImgLoaded(true);
                  setImgError(false);
                }}
                onError={() => {
                  setImgError(true);
                  setIsImgLoaded(false);
                }}
              />
            )}

            {/* Editorial Gradient Overlay on Artwork Bottom */}
            <LinearGradient
              colors={['transparent', 'rgba(17, 17, 27, 0.45)', 'rgba(17, 17, 27, 0.95)']}
              locations={[0.38, 0.72, 1]}
              style={StyleSheet.absoluteFill}
            />

            {/* Top Genre & Duration Pills */}
            <View style={styles.topBadgeRow}>
              <View style={styles.genrePill}>
                <Text style={styles.genrePillText}>
                  {track.genre || (track.isExploratory ? 'Explore' : 'Picked for you')}
                </Text>
              </View>
              <View style={styles.durationBadge}>
                <Text style={styles.durationText}>{formatDuration(track.durationSec)}</Text>
              </View>
            </View>

            {/* Track Info Layered Inside Card Bottom */}
            <View style={[styles.overlayMeta, { paddingHorizontal: s(14), paddingBottom: s(14), gap: s(10) }]}>
              <View style={styles.metaTextGroup}>
                <Text style={[styles.title, { fontSize: fs(18) }]} numberOfLines={1}>
                  {track.title}
                </Text>
                <Text style={[styles.artist, { fontSize: fs(13) }]} numberOfLines={1}>
                  {track.artist}
                </Text>
              </View>

              <View style={[styles.playCircle, { width: s(40), height: s(40), borderRadius: s(20) }]}>
                <Play size={s(17)} color={Colors.canvas} fill={Colors.canvas} style={{ marginLeft: 2 }} />
              </View>
            </View>

            {/* Swipe Overlays */}
            <Animated.View style={[styles.swipeOverlay, styles.queueOverlay, rightOverlayStyle]}>
              <View style={styles.overlayPill}>
                {swipeRightMode === 'like' ? (
                  <Heart size={20} color={Colors.mauve} fill={Colors.mauve} />
                ) : (
                  <ListPlus size={20} color={Colors.mauve} />
                )}
                <Text style={styles.queueOverlayText}>
                  {swipeRightMode === 'like' ? 'I LIKE THIS' : 'ADD TO QUEUE'}
                </Text>
              </View>
            </Animated.View>

            <Animated.View style={[styles.swipeOverlay, styles.dismissOverlay, leftOverlayStyle]}>
              <View style={[styles.overlayPill, styles.dismissPill]}>
                <Trash2 size={20} color={Colors.red} />
                <Text style={styles.dismissOverlayText}>SKIP</Text>
              </View>
            </Animated.View>
          </View>
        </TouchableOpacity>
      </Animated.View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  cardContainer: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.42,
    shadowRadius: 16,
    elevation: 10,
  },
  innerCard: {
    width: '100%',
  },
  imageWrapper: {
    width: '100%',
    backgroundColor: Colors.surfacePill,
    position: 'relative',
    justifyContent: 'space-between',
  },
  artworkFallback: {
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#1E1B2E',
  },
  topBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
  },
  genrePill: {
    backgroundColor: 'rgba(17, 17, 27, 0.72)',
    borderColor: Colors.borderAccent,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  genrePillText: {
    color: Colors.mauve,
    fontSize: 11,
    fontWeight: '700',
  },
  durationBadge: {
    backgroundColor: 'rgba(17, 17, 27, 0.72)',
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 4,
    paddingHorizontal: 9,
  },
  durationText: {
    ...Typography.timestamp,
    fontSize: 11,
    color: Colors.textPrimary,
  },
  overlayMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 12,
  },
  metaTextGroup: {
    flex: 1,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  artist: {
    color: Colors.textSecondary,
    fontSize: 13.5,
    fontWeight: '500',
    marginTop: 2,
  },
  playCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Colors.mauve,
    justifyContent: 'center',
    alignItems: 'center',
  },
  swipeOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  queueOverlay: {
    backgroundColor: 'rgba(203, 166, 247, 0.35)',
  },
  dismissOverlay: {
    backgroundColor: 'rgba(243, 139, 168, 0.35)',
  },
  overlayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.canvas,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderColor: Colors.mauve,
    borderWidth: 1.5,
  },
  dismissPill: {
    borderColor: Colors.red,
  },
  queueOverlayText: {
    color: Colors.mauve,
    fontWeight: '800',
    fontSize: 13,
    letterSpacing: 0.4,
  },
  dismissOverlayText: {
    color: Colors.red,
    fontWeight: '800',
    fontSize: 13,
    letterSpacing: 0.4,
  },
});

export const SwipeableRecommendCard = React.memo(SwipeableRecommendCardComponent);
