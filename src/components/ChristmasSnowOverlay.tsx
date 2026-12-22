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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import { useAppTheme } from '../hooks/useAppTheme';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

interface FlakeConfig {
  id: number;
  x: number;
  size: number;
  opacity: number;
  duration: number;
  delay: number;
  sway: number;
  tint: string;
}

const FLAKES: FlakeConfig[] = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  x: ((i * 67 + 23) % 94) / 100 * SCREEN_WIDTH,
  size: i % 3 === 0 ? 4.2 : i % 2 === 0 ? 3 : 2.2,
  opacity: i % 3 === 0 ? 0.36 : i % 2 === 0 ? 0.25 : 0.18,
  duration: 7200 + (i % 5) * 1400,
  delay: (i * 420) % 4500,
  sway: (i % 2 === 0 ? 1 : -1) * (10 + (i % 4) * 5),
  tint: i % 7 === 0 ? '#F4D17A' : '#F2F7F4',
}));

const SnowFlakeDot: React.FC<{ config: FlakeConfig }> = React.memo(({ config }) => {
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
    const translateY = -24 + p * (SCREEN_HEIGHT + 48);
    const translateX = Math.sin(p * Math.PI * 2) * config.sway;
    return {
      transform: [{ translateX }, { translateY }],
    };
  });

  return (
    <Animated.View
      style={[
        styles.flake,
        {
          left: config.x,
          width: config.size,
          height: config.size,
          borderRadius: config.size / 2,
          opacity: config.opacity,
          backgroundColor: config.tint,
        },
        animatedStyle,
      ]}
    />
  );
});

export const ChristmasSnowOverlay: React.FC = () => {
  const { isChristmas } = useAppTheme();
  const insets = useSafeAreaInsets();
  if (!isChristmas) return null;

  const snowTopOffset = Math.max(insets.top - 2, 18);

  return (
    <View style={styles.container} pointerEvents="none">
      {/* Crisp white snow bank resting along the top header edge below status icons */}
      <Svg
        width={SCREEN_WIDTH}
        height={22}
        viewBox="0 0 360 22"
        preserveAspectRatio="none"
        style={[styles.topSnowBank, { top: snowTopOffset }]}
      >
        <Defs>
          <SvgGradient id="topSnowGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
            <Stop offset="70%" stopColor="#F2FAF6" stopOpacity="0.90" />
            <Stop offset="100%" stopColor="#D7ECE4" stopOpacity="0.78" />
          </SvgGradient>
        </Defs>
        <Path
          d="M0 4 C32 0, 68 1, 102 4 C138 7, 168 1, 206 4 C244 7, 282 0, 322 3 C340 4, 352 3, 360 4 L360 14 C330 20, 304 10, 274 16 C244 22, 218 11, 186 17 C154 22, 128 11, 96 17 C64 22, 34 11, 0 15 Z"
          fill="url(#topSnowGrad)"
        />
        <Path
          d="M0 5 C36 2, 72 3, 108 5 C144 8, 174 2, 212 5 C250 8, 288 2, 326 4 C344 5, 354 4, 360 5 L360 10 C328 14, 298 7, 266 11 C234 15, 202 8, 170 12 C138 15, 104 8, 70 12 C38 15, 16 9, 0 11 Z"
          fill="#FFFFFF"
          fillOpacity="0.95"
        />
      </Svg>

      {FLAKES.map((flake) => (
        <SnowFlakeDot key={flake.id} config={flake} />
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
  topSnowBank: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  flake: {
    position: 'absolute',
    top: 0,
  },
});
