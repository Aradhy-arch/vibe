import React, { useEffect, useRef } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';
import { useAppTheme } from '../hooks/useAppTheme';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

const BURST_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

const BURSTS = [
  { id: 'b1', x: SCREEN_WIDTH * 0.16, y: SCREEN_HEIGHT * 0.09, size: 84, duration: 5400, delay: 0, primary: '#F9E2AF', secondary: '#CBA6F7' },
  { id: 'b2', x: SCREEN_WIDTH * 0.8, y: SCREEN_HEIGHT * 0.13, size: 92, duration: 6400, delay: 2200, primary: '#CBA6F7', secondary: '#F9E2AF' },
  { id: 'b3', x: SCREEN_WIDTH * 0.52, y: SCREEN_HEIGHT * 0.23, size: 72, duration: 7000, delay: 4000, primary: '#F5E0DC', secondary: '#CBA6F7' },
];

const STARS = [
  { id: 's1', x: SCREEN_WIDTH * 0.09, y: SCREEN_HEIGHT * 0.08, size: 13, duration: 2800, delay: 200, color: '#F9E2AF' },
  { id: 's2', x: SCREEN_WIDTH * 0.34, y: SCREEN_HEIGHT * 0.15, size: 10, duration: 3400, delay: 1100, color: '#CBA6F7' },
  { id: 's3', x: SCREEN_WIDTH * 0.62, y: SCREEN_HEIGHT * 0.08, size: 14, duration: 3100, delay: 600, color: '#F9E2AF' },
  { id: 's4', x: SCREEN_WIDTH * 0.88, y: SCREEN_HEIGHT * 0.2, size: 11, duration: 3600, delay: 1600, color: '#F5E0DC' },
  { id: 's5', x: SCREEN_WIDTH * 0.22, y: SCREEN_HEIGHT * 0.27, size: 9, duration: 3200, delay: 900, color: '#B4BEFE' },
  { id: 's6', x: SCREEN_WIDTH * 0.74, y: SCREEN_HEIGHT * 0.31, size: 12, duration: 3800, delay: 400, color: '#F9E2AF' },
];

const RIBBON_PALETTE = ['#F9E2AF', '#CBA6F7', '#F5E0DC', '#B4BEFE'];
const RIBBONS = Array.from({ length: 12 }, (_, i) => ({
  id: `r_${i}`,
  x: (((i * 43 + 9) % 90) / 100) * SCREEN_WIDTH,
  width: i % 2 === 0 ? 10 : 8,
  height: i % 2 === 0 ? 4 : 3.5,
  duration: 8200 + (i % 5) * 1400,
  delay: (i * 680) % 5200,
  sway: (i % 2 === 0 ? 1 : -1) * (12 + (i % 3) * 5),
  tint: RIBBON_PALETTE[i % RIBBON_PALETTE.length],
}));

const FireworkBurst: React.FC<(typeof BURSTS)[number]> = React.memo(
  ({ x, y, size, duration, delay, primary, secondary }) => {
    const progress = useRef(new Animated.Value(0)).current;

    useEffect(() => {
      const anim = Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(progress, {
            toValue: 1,
            duration,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(progress, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ])
      );
      anim.start();
      return () => anim.stop();
    }, [delay, duration, progress]);

    const scale = progress.interpolate({
      inputRange: [0, 0.25, 0.65, 1],
      outputRange: [0.3, 0.96, 1.18, 1.2],
    });
    const opacity = progress.interpolate({
      inputRange: [0, 0.2, 0.55, 0.72, 1],
      outputRange: [0, 0.44, 0.14, 0, 0],
    });
    const rotate = progress.interpolate({
      inputRange: [0, 1],
      outputRange: ['0deg', '28deg'],
    });

    return (
      <Animated.View
        style={{
          position: 'absolute',
          left: x - size / 2,
          top: y - size / 2,
          width: size,
          height: size,
          opacity,
          transform: [{ scale }, { rotate }],
        }}
      >
        <Svg width={size} height={size} viewBox="0 0 100 100">
          {BURST_ANGLES.map((deg, idx) => {
            const rad = (deg * Math.PI) / 180;
            const x1 = 50 + Math.cos(rad) * 14;
            const y1 = 50 + Math.sin(rad) * 14;
            const x2 = 50 + Math.cos(rad) * 38;
            const y2 = 50 + Math.sin(rad) * 38;
            const dotX = 50 + Math.cos(rad) * 44;
            const dotY = 50 + Math.sin(rad) * 44;
            const stroke = idx % 2 === 0 ? primary : secondary;
            return (
              <G key={deg}>
                <Line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={stroke}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                />
                <Circle cx={dotX} cy={dotY} r={2.3} fill={stroke} />
              </G>
            );
          })}
          <Circle cx={50} cy={50} r={3.2} fill={primary} />
        </Svg>
      </Animated.View>
    );
  }
);

const StarTwinkle: React.FC<(typeof STARS)[number]> = React.memo(
  ({ x, y, size, duration, delay, color }) => {
    const pulse = useRef(new Animated.Value(0)).current;

    useEffect(() => {
      const anim = Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(pulse, {
            toValue: 1,
            duration: duration / 2,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(pulse, {
            toValue: 0,
            duration: duration / 2,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      );
      anim.start();
      return () => anim.stop();
    }, [delay, duration, pulse]);

    const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.18, 0.78] });
    const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.22] });
    const rotate = pulse.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '20deg'] });

    return (
      <Animated.View
        style={{
          position: 'absolute',
          left: x,
          top: y,
          width: size,
          height: size,
          opacity,
          transform: [{ scale }, { rotate }],
        }}
      >
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path
            d="M12 1 L14.4 9.6 L23 12 L14.4 14.4 L12 23 L9.6 14.4 L1 12 L9.6 9.6 Z"
            fill={color}
          />
        </Svg>
      </Animated.View>
    );
  }
);

const ConfettiRibbon: React.FC<(typeof RIBBONS)[number]> = React.memo(
  ({ x, width, height, duration, delay, sway, tint }) => {
    const progress = useRef(new Animated.Value(0)).current;

    useEffect(() => {
      const anim = Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(progress, {
            toValue: 1,
            duration,
            easing: Easing.linear,
            useNativeDriver: true,
          }),
          Animated.timing(progress, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ])
      );
      anim.start();
      return () => anim.stop();
    }, [delay, duration, progress]);

    const translateY = progress.interpolate({
      inputRange: [0, 1],
      outputRange: [-20, SCREEN_HEIGHT + 24],
    });
    const translateX = progress.interpolate({
      inputRange: [0, 0.5, 1],
      outputRange: [0, sway, -sway * 0.6],
    });
    const rotate = progress.interpolate({
      inputRange: [0, 1],
      outputRange: ['0deg', '360deg'],
    });
    const scaleX = progress.interpolate({
      inputRange: [0, 0.25, 0.5, 0.75, 1],
      outputRange: [1, 0.4, 1, 0.35, 1],
    });
    const opacity = progress.interpolate({
      inputRange: [0, 0.1, 0.85, 1],
      outputRange: [0, 0.46, 0.38, 0],
    });

    return (
      <Animated.View
        style={[
          styles.ribbon,
          {
            left: x,
            width,
            height,
            backgroundColor: tint,
            opacity,
            transform: [{ translateX }, { translateY }, { rotate }, { scaleX }],
          },
        ]}
      />
    );
  }
);

export const NewYearOverlay: React.FC = () => {
  const { isNewYear } = useAppTheme();
  if (!isNewYear) return null;

  return (
    <View style={styles.container} pointerEvents="none">
      {BURSTS.map((b) => (
        <FireworkBurst key={b.id} {...b} />
      ))}
      {STARS.map((s) => (
        <StarTwinkle key={s.id} {...s} />
      ))}
      {RIBBONS.map((r) => (
        <ConfettiRibbon key={r.id} {...r} />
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
  ribbon: {
    position: 'absolute',
    top: 0,
    borderRadius: 2,
  },
});
