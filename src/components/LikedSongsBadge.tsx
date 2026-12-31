import React from 'react';
import { StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Heart } from 'lucide-react-native';

interface LikedSongsBadgeProps {
  size?: number;
  borderRadius?: number;
  iconSize?: number;
}

export const LikedSongsBadge: React.FC<LikedSongsBadgeProps> = React.memo(
  ({ size = 54, borderRadius = 12, iconSize }) => {
    const resolvedIconSize = iconSize ?? Math.max(18, Math.round(size * 0.42));

    return (
      <LinearGradient
        colors={['#B4BEFE', '#CBA6F7']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.badge,
          {
            width: size,
            height: size,
            borderRadius,
          },
        ]}
      >
        <Heart
          size={resolvedIconSize}
          color="#FFFFFF"
          fill="#FFFFFF"
        />
      </LinearGradient>
    );
  }
);

const styles = StyleSheet.create({
  badge: {
    justifyContent: 'center',
    alignItems: 'center',
  },
});
