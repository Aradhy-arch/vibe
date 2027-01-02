import React, { useEffect, useRef } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Path, Polygon } from 'react-native-svg';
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

const KITES = [
  { id: 'k1', startX: SCREEN_WIDTH * 0.12, y: 54, size: 22, color: '#F9E2AF', tailColor: '#FAB387', duration: 9500, delay: 0 },
  { id: 'k2', startX: SCREEN_WIDTH * 0.56, y: 38, size: 18, color: '#C4A7E7', tailColor: '#F9E2AF', duration: 11200, delay: 1400 },
  { id: 'k3', startX: SCREEN_WIDTH * 0.82, y: 74, size: 20, color: '#FAB387', tailColor: '#F9E2AF', duration: 10400, delay: 700 },
];

const FAIRY_BULBS = Array.from({ length: 9 }, (_, i) => ({
  id: `fb_${i}`,
  x: ((i + 0.5) / 9) * SCREEN_WIDTH,
  y: i % 2 === 0 ? 10 : 16,
  color: i % 3 === 0 ? '#F9E2AF' : i % 3 === 1 ? '#FAB387' : '#C4A7E7',
  delay: i * 260,
}));

const PUMPKINS = [
  { id: 'p1', x: SCREEN_WIDTH * 0.08, size: 24, delay: 0 },
  { id: 'p2', x: SCREEN_WIDTH * 0.86, size: 26, delay: 900 },
];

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

const StarTwinkle: React.FC<{
  x: number;
  y: number;
  size: number;
  duration: number;
  delay: number;
  color: string;
}> = React.memo(({ x, y, size, duration, delay, color }) => {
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

  const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.18, 0.72] });
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1.2] });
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
});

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

const DriftingKite: React.FC<(typeof KITES)[number]> = React.memo(
  ({ startX, y, size, color, tailColor, duration, delay }) => {
    const drift = useRef(new Animated.Value(0)).current;

    useEffect(() => {
      const anim = Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(drift, {
            toValue: 1,
            duration: duration / 2,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(drift, {
            toValue: 0,
            duration: duration / 2,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      );
      anim.start();
      return () => anim.stop();
    }, [delay, drift, duration]);

    const translateX = drift.interpolate({ inputRange: [0, 1], outputRange: [-14, 16] });
    const translateY = drift.interpolate({ inputRange: [0, 1], outputRange: [4, -10] });
    const rotate = drift.interpolate({ inputRange: [0, 1], outputRange: ['-8deg', '10deg'] });

    return (
      <Animated.View
        style={{
          position: 'absolute',
          left: startX,
          top: y,
          opacity: 0.42,
          transform: [{ translateX }, { translateY }, { rotate }],
        }}
      >
        <Svg width={size} height={size * 1.35} viewBox="0 0 24 32">
          <Polygon points="12,1 22,11 12,23 2,11" fill={color} />
          <Line x1={12} y1={1} x2={12} y2={23} stroke="#11111B" strokeWidth={0.8} strokeOpacity={0.35} />
          <Line x1={2} y1={11} x2={22} y2={11} stroke="#11111B" strokeWidth={0.8} strokeOpacity={0.35} />
          <Path d="M12 23 Q15 27 10 31" stroke={tailColor} strokeWidth={1.4} fill="none" />
        </Svg>
      </Animated.View>
    );
  }
);

const DiwaliTopLights: React.FC = React.memo(() => {
  const glow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(glow, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [glow]);

  const opacity = glow.interpolate({ inputRange: [0, 1], outputRange: [0.42, 0.85] });

  return (
    <View style={styles.topBand}>
      <Svg width={SCREEN_WIDTH} height={28} viewBox={`0 0 ${SCREEN_WIDTH} 28`}>
        <Path
          d={`M 0 6 Q ${SCREEN_WIDTH * 0.25} 18 ${SCREEN_WIDTH * 0.5} 8 T ${SCREEN_WIDTH} 10`}
          stroke="rgba(249, 226, 175, 0.32)"
          strokeWidth={1.2}
          fill="none"
        />
      </Svg>
      {FAIRY_BULBS.map((b) => (
        <Animated.View
          key={b.id}
          style={{
            position: 'absolute',
            left: b.x - 5,
            top: b.y,
            opacity,
          }}
        >
          <Svg width={10} height={14} viewBox="0 0 10 14">
            <Circle cx={5} cy={7} r={3.2} fill={b.color} />
            <Circle cx={5} cy={7} r={5} fill={b.color} fillOpacity={0.22} />
          </Svg>
        </Animated.View>
      ))}
      {/* Subtle flanking diyas at top corners */}
      <View style={{ position: 'absolute', left: 16, top: 24, opacity: 0.58 }}>
        <Svg width={20} height={18} viewBox="0 0 24 22">
          <Path d="M4 13 Q12 21 20 13 Z" fill="#FAB387" />
          <Path d="M12 3 Q15 8 12 12 Q9 8 12 3 Z" fill="#F9E2AF" />
        </Svg>
      </View>
      <View style={{ position: 'absolute', right: 16, top: 24, opacity: 0.58 }}>
        <Svg width={20} height={18} viewBox="0 0 24 22">
          <Path d="M4 13 Q12 21 20 13 Z" fill="#FAB387" />
          <Path d="M12 3 Q15 8 12 12 Q9 8 12 3 Z" fill="#F9E2AF" />
        </Svg>
      </View>
    </View>
  );
});

const BottomPumpkins: React.FC = React.memo(() => {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 2100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 2100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [pulse]);

  const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.28, 0.52] });

  return (
    <View style={styles.bottomBand}>
      {PUMPKINS.map((p) => (
        <Animated.View
          key={p.id}
          style={{
            position: 'absolute',
            left: p.x,
            bottom: 18,
            opacity,
          }}
        >
          <Svg width={p.size} height={p.size} viewBox="0 0 28 28">
            <Path d="M14 4 L15 8" stroke="#A6E3A1" strokeWidth={2} strokeLinecap="round" />
            <Ellipse cx={14} cy={16} rx={10} ry={8} fill="#FAB387" />
            <Ellipse cx={14} cy={16} rx={5.5} ry={8} fill="#F9E2AF" fillOpacity={0.25} />
            <Polygon points="9,14 11,12 12,15" fill="#11111B" />
            <Polygon points="19,14 17,12 16,15" fill="#11111B" />
            <Path d="M10 18 Q14 21 18 18" stroke="#11111B" strokeWidth={1.4} fill="none" />
          </Svg>
        </Animated.View>
      ))}
    </View>
  );
});

export const NewYearOverlay: React.FC = () => {
  const { activeEvent, effectsEnabled } = useAppTheme();
  if (!effectsEnabled || activeEvent.id === 'default') return null;

  return (
    <View style={styles.container} pointerEvents="none">
      {activeEvent.id === 'new_year' && (
        <>
          {BURSTS.map((b) => (
            <FireworkBurst key={b.id} {...b} />
          ))}
          {STARS.map((s) => (
            <StarTwinkle key={s.id} {...s} />
          ))}
          {RIBBONS.map((r) => (
            <ConfettiRibbon key={r.id} {...r} />
          ))}
        </>
      )}

      {activeEvent.id === 'makar_sankranti' &&
        KITES.map((k) => <DriftingKite key={k.id} {...k} />)}

      {activeEvent.id === 'valentines_day' &&
        STARS.slice(0, 4).map((s, idx) => (
          <StarTwinkle
            key={s.id}
            {...s}
            color={idx % 2 === 0 ? '#F5C2E7' : '#C4A7E7'}
          />
        ))}

      {activeEvent.id === 'holi' && (
        <>
          <StarTwinkle x={SCREEN_WIDTH * 0.12} y={48} size={14} duration={3000} delay={0} color="#F5C2E7" />
          <StarTwinkle x={SCREEN_WIDTH * 0.45} y={32} size={11} duration={3400} delay={600} color="#94E2D5" />
          <StarTwinkle x={SCREEN_WIDTH * 0.78} y={56} size={13} duration={3200} delay={300} color="#F9E2AF" />
          <StarTwinkle x={SCREEN_WIDTH * 0.88} y={96} size={10} duration={3600} delay={900} color="#C4A7E7" />
        </>
      )}

      {activeEvent.id === 'independence_day' && (
        <View style={styles.tricolorBar}>
          <View style={[styles.tricolorSeg, { backgroundColor: '#FAB387' }]} />
          <View style={[styles.tricolorSeg, { backgroundColor: '#CDD6F4' }]} />
          <View style={[styles.tricolorSeg, { backgroundColor: '#A6E3A1' }]} />
        </View>
      )}

      {activeEvent.id === 'raksha_bandhan' &&
        STARS.slice(0, 5).map((s, idx) => (
          <StarTwinkle
            key={s.id}
            {...s}
            color={idx % 2 === 0 ? '#FAB387' : '#F9E2AF'}
          />
        ))}

      {activeEvent.id === 'diwali' && <DiwaliTopLights />}

      {activeEvent.id === 'halloween' && <BottomPumpkins />}

      {activeEvent.id === 'diwali_halloween_fusion' && (
        <>
          <DiwaliTopLights />
          <BottomPumpkins />
        </>
      )}

      {activeEvent.id === 'christmas' &&
        STARS.slice(0, 6).map((s, idx) => (
          <StarTwinkle
            key={s.id}
            {...s}
            color={idx % 2 === 0 ? '#CDD6F4' : '#A6E3A1'}
          />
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
  topBand: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 60,
  },
  bottomBand: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 70,
  },
  tricolorBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2.5,
    flexDirection: 'row',
    opacity: 0.72,
  },
  tricolorSeg: {
    flex: 1,
  },
});
