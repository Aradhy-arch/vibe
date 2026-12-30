import React, { useEffect } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useAppTheme } from '../hooks/useAppTheme';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

interface ParticleConfig {
  id: number;
  x: number;
  width: number;
  height: number;
  radius: number;
  opacity: number;
  duration: number;
  delay: number;
  sway: number;
  tint: string;
}

const PALETTE = ['#CBA6F7', '#B4BEFE', '#F5E0DC', '#F5C2E7'];

const PARTICLES: ParticleConfig[] = Array.from({ length: 18 }, (_, i) => {
  const isBokeh = i % 3 === 0;
  const isConfetti = i % 3 === 2;
  const baseSize = isBokeh ? 7 + (i % 3) * 2.5 : isConfetti ? 4 : 4.5;
  return {
    id: i,
    x: (((i * 53 + 17) % 92) / 100) * SCREEN_WIDTH,
    width: isConfetti ? baseSize * 1.7 : baseSize,
    height: baseSize,
    radius: isBokeh ? baseSize / 2 : 1.5,
    opacity: isBokeh ? 0.16 : 0.34,
    duration: 8500 + (i % 5) * 1600,
    delay: (i * 450) % 5000,
    sway: (i % 2 === 0 ? 1 : -1) * (10 + (i % 4) * 5),
    tint: PALETTE[i % PALETTE.length],
  };
});

const SparkleParticle: React.FC<{ config: ParticleConfig }> = React.memo(({ config }) => {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = 0;
    progress.value = withDelay(
      config.delay,
      withRepeat(
        withTiming(1, {
          duration: config.duration,
          easing: Easing.linear,
        }),
        -1,
        false
      )
    );
  }, [config.delay, config.duration, progress]);

  const animatedStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const translateY = SCREEN_HEIGHT + 24 - p * (SCREEN_HEIGHT + 48);
    const translateX = Math.sin(p * Math.PI * 2) * config.sway;
    const rotate = `${Math.round(p * 260)}deg`;
    return {
      transform: [{ translateX }, { translateY }, { rotate }],
    };
  });

  return (
    <Animated.View
      style={[
        styles.particle,
        {
          left: config.x,
          width: config.width,
          height: config.height,
          borderRadius: config.radius,
          opacity: config.opacity,
          backgroundColor: config.tint,
        },
        animatedStyle,
      ]}
    />
  );
});

export const NewYearOverlay: React.FC = () => {
  const { isNewYear } = useAppTheme();
  if (!isNewYear) return null;

  return (
    <View style={styles.container} pointerEvents="none">
      {PARTICLES.map((particle) => (
        <SparkleParticle key={particle.id} config={particle} />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    zIndex: 950,
    overflow: 'hidden',
  },
  particle: {
    position: 'absolute',
    top: 0,
  },
});
