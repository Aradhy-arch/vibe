import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { Cloud, GitMerge, X } from 'lucide-react-native';
import { useAppTheme } from '../hooks/useAppTheme';
import { useResponsive } from '../hooks/useResponsive';
import { CloudBackupSnapshot } from '../services/cloudSyncService';
import { Colors, Typography } from '../theme/catppuccin';

interface CloudConflictModalProps {
  visible: boolean;
  localSnapshot: CloudBackupSnapshot | null;
  cloudSnapshot: CloudBackupSnapshot | null;
  onMerge: (chosenDisplayName: string) => Promise<void>;
  onUseCloudOnly: () => Promise<void>;
  onCancel: () => void;
}

export const CloudConflictModal: React.FC<CloudConflictModalProps> = ({
  visible,
  localSnapshot,
  cloudSnapshot,
  onMerge,
  onUseCloudOnly,
  onCancel,
}) => {
  const { colors } = useAppTheme();
  const { s } = useResponsive();
  const accentCol = colors.mauve;
  const accentBg = colors.mauveGlow;
  const [step, setStep] = useState<'choice' | 'name_picker' | 'confirm_replace'>('choice');
  const [selectedName, setSelectedName] = useState<string>('');
  const [isWorking, setIsWorking] = useState<boolean>(false);

  const localName = (localSnapshot?.display_name || '').trim();
  const cloudName = (cloudSnapshot?.display_name || '').trim();
  const namesDiffer =
    Boolean(localName) &&
    Boolean(cloudName) &&
    localName.toLowerCase() !== cloudName.toLowerCase();

  useEffect(() => {
    if (visible) {
      setStep('choice');
      setSelectedName(localName || cloudName || '');
      setIsWorking(false);
    }
  }, [visible, localName, cloudName]);

  if (!visible || !localSnapshot || !cloudSnapshot) return null;

  const handleMergePress = async () => {
    if (namesDiffer && step === 'choice') {
      setStep('name_picker');
      return;
    }
    setIsWorking(true);
    try {
      const finalName = namesDiffer ? selectedName : localName || cloudName;
      await onMerge(finalName);
    } finally {
      setIsWorking(false);
    }
  };

  const handleUseCloudConfirm = async () => {
    setIsWorking(true);
    try {
      await onUseCloudOnly();
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!isWorking) onCancel();
      }}
    >
      <TouchableWithoutFeedback onPress={() => !isWorking && onCancel()}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, padding: s(18), borderRadius: s(20) }]}>
              <View style={styles.header}>
                <View style={styles.titleRow}>
                  <Cloud size={18} color={accentCol} />
                  <Text style={[styles.title, { color: colors.textPrimary }]}>Account Data Found</Text>
                </View>
                <TouchableOpacity
                  onPress={() => !isWorking && onCancel()}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <X size={20} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              {step === 'choice' && (
                <>
                  <Text style={[styles.body, { color: colors.textSecondary }]}>
                    Both this device ({localSnapshot.playlists.length} playlists,{' '}
                    {localSnapshot.liked_tracks.length} likes) and your cloud backup (
                    {cloudSnapshot.playlists.length} playlists,{' '}
                    {cloudSnapshot.liked_tracks.length} likes) have saved data.
                  </Text>

                  <TouchableOpacity
                    onPress={handleMergePress}
                    style={[styles.primaryBtn, { backgroundColor: accentCol }]}
                    disabled={isWorking}
                    activeOpacity={0.85}
                  >
                    {isWorking ? (
                      <ActivityIndicator size="small" color={colors.canvas} />
                    ) : (
                      <>
                        <GitMerge size={16} color={colors.canvas} />
                        <Text style={[styles.primaryBtnText, { color: colors.canvas }]}>Merge Profiles</Text>
                      </>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => setStep('confirm_replace')}
                    style={[
                      styles.secondaryBtn,
                      { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                    ]}
                    disabled={isWorking}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.secondaryBtnText, { color: colors.textPrimary }]}>
                      Use Cloud Only
                    </Text>
                  </TouchableOpacity>
                </>
              )}

              {step === 'name_picker' && (
                <>
                  <Text style={[styles.body, { color: colors.textSecondary }]}>
                    Which display name would you like to keep after merging?
                  </Text>

                  <View style={styles.namePillRow}>
                    {[localName, cloudName].map((candidate) => {
                      const active = selectedName === candidate;
                      return (
                        <TouchableOpacity
                          key={candidate}
                          onPress={() => setSelectedName(candidate)}
                          style={[
                            styles.namePill,
                            { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                            active && { borderColor: accentCol, backgroundColor: accentBg },
                          ]}
                          activeOpacity={0.8}
                        >
                          <Text
                            style={[
                              styles.namePillText,
                              { color: colors.textSecondary },
                              active && { color: accentCol, fontWeight: '700' },
                            ]}
                            numberOfLines={1}
                          >
                            {candidate}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <TouchableOpacity
                    onPress={handleMergePress}
                    style={[styles.primaryBtn, { backgroundColor: accentCol }]}
                    disabled={isWorking}
                    activeOpacity={0.85}
                  >
                    {isWorking ? (
                      <ActivityIndicator size="small" color={colors.canvas} />
                    ) : (
                      <Text style={[styles.primaryBtnText, { color: colors.canvas }]}>Merge & Save</Text>
                    )}
                  </TouchableOpacity>
                </>
              )}

              {step === 'confirm_replace' && (
                <>
                  <Text style={[styles.body, { color: colors.textSecondary }]}>
                    This will replace your local playlists, likes, and taste profile with your
                    cloud backup. Offline downloaded audio files stay intact.
                  </Text>

                  <TouchableOpacity
                    onPress={handleUseCloudConfirm}
                    style={[
                      styles.dangerBtn,
                      {
                        backgroundColor: 'rgba(243, 139, 168, 0.14)',
                        borderColor: 'rgba(243, 139, 168, 0.36)',
                        borderWidth: 1,
                      },
                    ]}
                    disabled={isWorking}
                    activeOpacity={0.85}
                  >
                    {isWorking ? (
                      <ActivityIndicator size="small" color={colors.red} />
                    ) : (
                      <Text style={[styles.dangerBtnText, { color: colors.red }]}>
                        Replace Local with Cloud
                      </Text>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => setStep('choice')}
                    style={[
                      styles.secondaryBtn,
                      { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                    ]}
                    disabled={isWorking}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.secondaryBtnText, { color: colors.textPrimary }]}>Back</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 20,
    padding: 20,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    ...Typography.titleMedium,
    fontSize: 17,
  },
  body: {
    ...Typography.body,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  namePillRow: {
    flexDirection: 'row',
    gap: 10,
    marginVertical: 4,
  },
  namePill: {
    flex: 1,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    alignItems: 'center',
  },
  namePillActive: {
    borderColor: Colors.mauve,
    backgroundColor: 'rgba(203, 166, 247, 0.16)',
  },
  namePillText: {
    color: Colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  namePillTextActive: {
    color: Colors.mauve,
    fontWeight: '700',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.mauve,
    paddingVertical: 13,
    borderRadius: 12,
    marginTop: 4,
  },
  primaryBtnText: {
    color: Colors.canvas,
    fontSize: 14.5,
    fontWeight: '700',
  },
  secondaryBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    paddingVertical: 12,
    borderRadius: 12,
  },
  secondaryBtnText: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  dangerBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.red,
    paddingVertical: 13,
    borderRadius: 12,
    marginTop: 4,
  },
  dangerBtnText: {
    color: Colors.canvas,
    fontSize: 14.5,
    fontWeight: '700',
  },
});
