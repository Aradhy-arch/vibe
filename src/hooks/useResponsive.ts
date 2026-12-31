import { useMemo } from 'react';
import { PixelRatio, useWindowDimensions } from 'react-native';

const BASE_WIDTH = 390;
const BASE_HEIGHT = 844;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export interface ResponsiveMetrics {
  width: number;
  height: number;
  scale: number;
  vScale: number;
  isCompact: boolean;
  isShort: boolean;
  s: (size: number) => number;
  vs: (size: number) => number;
  ms: (size: number, factor?: number) => number;
  fs: (size: number) => number;
}

/**
 * Dynamic viewport-aware scaling anchored to a 390x844 baseline with clamped bounds.
 * Keeps dense pills, rows, cards, and sheets legible across ~360dp and large phones.
 */
export function useResponsive(): ResponsiveMetrics {
  const { width, height, fontScale } = useWindowDimensions();

  return useMemo(() => {
    const safeW = width > 0 ? width : BASE_WIDTH;
    const safeH = height > 0 ? height : BASE_HEIGHT;
    const rawScale = safeW / BASE_WIDTH;
    const rawVScale = safeH / BASE_HEIGHT;

    const scale = clamp(rawScale, 0.85, 1.18);
    const vScale = clamp(rawVScale, 0.78, 1.16);
    const cappedSystemFontScale = clamp(fontScale || 1, 0.9, 1.15);

    const s = (size: number) =>
      PixelRatio.roundToNearestPixel(size * scale);

    const vs = (size: number) =>
      PixelRatio.roundToNearestPixel(size * vScale);

    const ms = (size: number, factor: number = 0.5) =>
      PixelRatio.roundToNearestPixel(size + (size * scale - size) * factor);

    const fs = (size: number) =>
      PixelRatio.roundToNearestPixel(
        (size + (size * scale - size) * 0.45) * clamp(cappedSystemFontScale, 0.95, 1.1)
      );

    return {
      width: safeW,
      height: safeH,
      scale,
      vScale,
      isCompact: safeW <= 375,
      isShort: safeH <= 740,
      s,
      vs,
      ms,
      fs,
    };
  }, [width, height, fontScale]);
}
