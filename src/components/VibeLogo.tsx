import React from 'react';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';

interface VibeLogoProps {
  size?: number;
  santaHat?: boolean;
}

/**
 * Vibe concentric triple-ring brand logo matching the app icon,
 * with an optional festive Santa hat perched on top.
 */
export const VibeLogo: React.FC<VibeLogoProps> = React.memo(({ size = 24, santaHat = false }) => {
  if (santaHat) {
    const height = Math.round(size * 1.25);
    return (
      <Svg width={size} height={height} viewBox="0 -7 26 31">
        <Defs>
          <SvgGradient id="vibeRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#F5C2E7" />
            <Stop offset="55%" stopColor="#CBA6F7" />
            <Stop offset="100%" stopColor="#9B72CF" />
          </SvgGradient>
        </Defs>
        <Circle
          cx="12"
          cy="12"
          r="8.9"
          stroke="url(#vibeRingGrad)"
          strokeWidth="2.2"
          fill="none"
        />
        <Circle
          cx="12"
          cy="12"
          r="5.05"
          stroke="url(#vibeRingGrad)"
          strokeWidth="2.1"
          fill="none"
        />
        <Circle cx="12" cy="12" r="2.3" fill="url(#vibeRingGrad)" />

        {/* Festive Santa hat */}
        <Path
          d="M5.2 4.6 C7.2 -2.6, 15.8 -5.4, 21.6 -1.8 C19.2 -0.6, 18.2 2.4, 18.6 4.8 Z"
          fill="#E5394D"
        />
        <Path
          d="M4.3 4.8 C8.5 3.1, 15.2 3.2, 19.3 5.1 C19.6 6.7, 17.6 7.5, 11.8 6.9 C6.3 6.5, 4.0 6.2, 4.3 4.8 Z"
          fill="#FFFFFF"
        />
        <Circle cx="22.1" cy="-1.3" r="2.15" fill="#FFFFFF" />
      </Svg>
    );
  }

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <SvgGradient id="vibeRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#F5C2E7" />
          <Stop offset="55%" stopColor="#CBA6F7" />
          <Stop offset="100%" stopColor="#9B72CF" />
        </SvgGradient>
      </Defs>
      <Circle
        cx="12"
        cy="12"
        r="8.9"
        stroke="url(#vibeRingGrad)"
        strokeWidth="2.2"
        fill="none"
      />
      <Circle
        cx="12"
        cy="12"
        r="5.05"
        stroke="url(#vibeRingGrad)"
        strokeWidth="2.1"
        fill="none"
      />
      <Circle cx="12" cy="12" r="2.3" fill="url(#vibeRingGrad)" />
    </Svg>
  );
});
