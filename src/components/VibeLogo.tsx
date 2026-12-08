import React from 'react';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Stop } from 'react-native-svg';

interface VibeLogoProps {
  size?: number;
}

/**
 * Vibe concentric triple-ring brand logo matching the app icon.
 */
export const VibeLogo: React.FC<VibeLogoProps> = React.memo(({ size = 24 }) => {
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
