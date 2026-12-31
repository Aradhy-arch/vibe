import React from 'react';
import { StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ArrowDownToLine } from 'lucide-react-native';

interface DownloadsBadgeProps {
  size?: number;
  borderRadius?: number;
  iconSize?: number;
}

export const DownloadsBadge: React.FC<DownloadsBadgeProps> = React.memo(
  ({ size = 54, borderRadius = 12, iconSize }) => {
    const resolvedIconSize = iconSize ?? Math.max(18, Math.round(size * 0.42));

    return (
      <LinearGradient
        colors={['#74C7EC', '#3E9E99']}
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
        <ArrowDownToLine
          size={resolvedIconSize}
          color="#FFFFFF"
          strokeWidth={2.4}
        />
      </LinearGradient>
    );
  }
);

const styles = StyleSheet.create({
  badge: {
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
});
