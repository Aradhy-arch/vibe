import React, { useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  FadeInDown,
  FadeOutDown,
  Layout,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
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
  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, []);

  const handleAction = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (onAction) {
      onAction();
    }
    onDismiss();
  };

  return (
    <Animated.View
      entering={FadeInDown.springify().damping(18)}
      exiting={FadeOutDown.duration(200)}
      layout={Layout.springify()}
      style={styles.container}
    >
      <View style={styles.toastCard}>
        <View style={styles.accentIndicator} />
        <Text style={styles.messageText} numberOfLines={2}>
          {message}
        </Text>
        {actionLabel && (
          <TouchableOpacity
            onPress={handleAction}
            style={styles.actionButton}
            activeOpacity={0.7}
          >
            <Text style={styles.actionLabel}>{actionLabel}</Text>
          </TouchableOpacity>
        )}
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 96,
    left: 20,
    right: 20,
    zIndex: 9999,
    alignItems: 'center',
  },
  toastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 24,
    paddingVertical: 10,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
    maxWidth: '100%',
  },
  accentIndicator: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.peach,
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
    borderRadius: 12,
    backgroundColor: 'rgba(250, 179, 135, 0.15)',
    borderColor: Colors.peach,
    borderWidth: 1,
  },
  actionLabel: {
    color: Colors.peach,
    fontSize: 12,
    fontWeight: '700',
  },
});
