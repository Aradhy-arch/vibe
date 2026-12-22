import React, { useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useAppTheme } from '../hooks/useAppTheme';
import { Colors } from '../theme/catppuccin';

interface ToastProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
}

export const Toast: React.FC<ToastProps> = ({
  message,
  actionLabel,
  onAction,
  onDismiss,
}) => {
  const { colors, isChristmas } = useAppTheme();

  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, []);

  const handleAction = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (onAction) {
      onAction();
    }
    onDismiss();
  };

  return (
    <Animated.View
      entering={FadeInDown.duration(220)}
      pointerEvents="box-none"
      style={styles.container}
    >
      <View
        style={[
          styles.toastCard,
          {
            backgroundColor: isChristmas ? '#1C2522' : colors.surfaceElevated,
            borderColor: isChristmas ? '#2A3631' : colors.border,
          },
        ]}
      >
        <View
          style={[
            styles.accentIndicator,
            { backgroundColor: isChristmas ? '#E6C07B' : colors.mauve },
          ]}
        />
        <Text
          style={[styles.messageText, { color: colors.textPrimary }]}
          numberOfLines={2}
        >
          {message}
        </Text>
        {actionLabel && (
          <TouchableOpacity
            onPress={handleAction}
            style={[
              styles.actionButton,
              {
                backgroundColor: isChristmas ? 'rgba(230, 192, 123, 0.16)' : colors.mauveGlow,
                borderColor: isChristmas ? 'rgba(230, 192, 123, 0.35)' : colors.borderAccent,
              },
            ]}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.actionLabel,
                { color: isChristmas ? '#E6C07B' : colors.mauve },
              ]}
            >
              {actionLabel}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 146,
    left: 16,
    right: 16,
    zIndex: 9999,
    alignItems: 'center',
  },
  toastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 11,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 12,
    elevation: 10,
    maxWidth: '100%',
  },
  accentIndicator: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: Colors.mauve,
    marginRight: 10,
  },
  messageText: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '500',
    flexShrink: 1,
  },
  actionButton: {
    marginLeft: 14,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(203, 166, 247, 0.16)',
    borderColor: Colors.borderAccent,
    borderWidth: 1,
  },
  actionLabel: {
    color: Colors.mauve,
    fontSize: 12,
    fontWeight: '700',
  },
});
