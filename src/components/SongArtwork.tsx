import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Music } from 'lucide-react-native';
import { Colors } from '../theme/catppuccin';

interface SongArtworkProps {
  uri?: string | null;
  size: number;
  borderRadius?: number;
  iconSize?: number;
}

export const SongArtwork: React.FC<SongArtworkProps> = React.memo(({
  uri,
  size,
  borderRadius = 10,
  iconSize,
}) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);

  const raw = typeof uri === 'string' ? uri.trim() : '';
  const normalizedUri = raw.startsWith('//') ? `https:${raw}` : raw;
  const shouldAttempt = Boolean(normalizedUri.length > 0 && !hasError);

  useEffect(() => {
    setIsLoaded(false);
    setHasError(false);
  }, [normalizedUri]);

  return (
    <View
      pointerEvents="none"
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius,
        },
      ]}
    >
      {/* 1. Base Layer: Always 100% visible glowing Mauve vinyl icon */}
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.fallbackBase, { borderRadius }]}
      >
        <Music size={iconSize || Math.round(size * 0.46)} color={Colors.mauve} />
      </View>

      {/* 2. Image Layer: ONLY visible (opacity 1) when onLoad successfully fires! */}
      {shouldAttempt && (
        <Image
          source={{ uri: normalizedUri! }}
          style={[
            StyleSheet.absoluteFill,
            {
              width: size,
              height: size,
              borderRadius,
              opacity: isLoaded ? 1 : 0,
            },
          ]}
          resizeMode="cover"
          fadeDuration={120}
          onLoad={() => {
            setIsLoaded(true);
            setHasError(false);
          }}
          onError={() => {
            setHasError(true);
            setIsLoaded(false);
          }}
        />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.border,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fallbackBase: {
    backgroundColor: 'rgba(42, 43, 60, 0.98)',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
