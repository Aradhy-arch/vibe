import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Cloud,
  Database,
  DownloadCloud,
  Heart,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Volume2,
  X,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import * as Updates from 'expo-updates';
import { usePlayer } from '../context/PlayerContext';
import { CloudConflictModal } from '../components/CloudConflictModal';
import { VibeLogo } from '../components/VibeLogo';
import { getAppProfile } from '../db/database';
import { clearAllDismissed } from '../services/audioService';
import {
  CloudBackupSnapshot,
  inspectCloudSignInConflict,
  mergeLocalAndCloudBackups,
  pushLocalBackupToCloud,
  replaceLocalWithCloudBackup,
  signInWithGoogleCustomTab,
  signOutFromCloud,
} from '../services/cloudSyncService';
import { supabase } from '../services/supabaseClient';
import { Colors, Typography } from '../theme/catppuccin';
import { SeekStep } from '../types';
import { toFriendlyErrorMessage } from '../utils/errorMessages';

type UpdateStatusState =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'ready'
  | 'upToDate'
  | 'unavailable'
  | 'error';

interface SettingsScreenProps {
  onBack: () => void;
}

interface ConfirmDialogState {
  title: string;
  desc: string;
  confirmLabel: string;
  isDestructive?: boolean;
  onConfirm: () => Promise<void>;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ onBack }) => {
  const insets = useSafeAreaInsets();
  const { settings, updateSettings, showToast, clearRecentTracks, refreshPlaylists } = usePlayer();
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatusState>('idle');
  const [updateMessage, setUpdateMessage] = useState<string>('');
  const [cloudUserId, setCloudUserId] = useState<string | null>(null);
  const [cloudEmail, setCloudEmail] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isCloudBusy, setIsCloudBusy] = useState<boolean>(false);
  const [conflictData, setConflictData] = useState<{
    userId: string;
    local: CloudBackupSnapshot;
    cloud: CloudBackupSnapshot;
  } | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const profile = await getAppProfile();
        setLastSyncedAt(profile.lastSyncedAt);
        if (supabase) {
          const { data } = await supabase.auth.getSession();
          const user = data?.session?.user;
          setCloudUserId(user?.id || profile.googleUserId || null);
          setCloudEmail(user?.email || null);
        }
      } catch {}
    })();
  }, []);

  const handleCloudSignIn = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsCloudBusy(true);
    try {
      const { userId, email } = await signInWithGoogleCustomTab();
      const resolution = await inspectCloudSignInConflict(userId);
      if (resolution.status === 'restore_cloud') {
        await replaceLocalWithCloudBackup(userId, resolution.cloud);
        await refreshPlaylists();
        setCloudUserId(userId);
        setCloudEmail(email || null);
        setLastSyncedAt(resolution.cloud.updated_at || new Date().toISOString());
        showToast('Cloud backup restored');
      } else if (resolution.status === 'upload_local' || resolution.status === 'empty') {
        const synced = await pushLocalBackupToCloud(userId);
        setCloudUserId(userId);
        setCloudEmail(email || null);
        setLastSyncedAt(synced);
        showToast('Signed in & backed up to Cloud Save');
      } else if (resolution.status === 'conflict') {
        setCloudEmail(email || null);
        setConflictData({ userId, local: resolution.local, cloud: resolution.cloud });
      }
    } catch (e: any) {
      showToast(toFriendlyErrorMessage(e, 'Could not sign in'));
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleSyncNow = async () => {
    if (!cloudUserId || isCloudBusy) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsCloudBusy(true);
    try {
      const synced = await pushLocalBackupToCloud(cloudUserId);
      setLastSyncedAt(synced);
      showToast('Cloud Save synced');
    } catch (e: any) {
      showToast(toFriendlyErrorMessage(e, 'Sync failed'));
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleCloudSignOut = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsCloudBusy(true);
    try {
      await signOutFromCloud();
      setCloudUserId(null);
      setCloudEmail(null);
      showToast('Signed out — local data kept');
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleCheckForUpdates = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (!Updates.isEnabled) {
      setUpdateStatus('unavailable');
      setUpdateMessage('OTA updates are disabled in development / Expo Go builds.');
      showToast('OTA updates require a standalone build');
      return;
    }

    try {
      setUpdateStatus('checking');
      setUpdateMessage('Checking EAS Update channel...');
      const checkResult = await Updates.checkForUpdateAsync();

      if (!checkResult.isAvailable) {
        setUpdateStatus('upToDate');
        setUpdateMessage('You are already running the latest update.');
        showToast('vibe is up to date');
        return;
      }

      setUpdateStatus('downloading');
      setUpdateMessage('Update found! Downloading new bundle...');
      const fetchResult = await Updates.fetchUpdateAsync();

      if (fetchResult.isNew) {
        setUpdateStatus('ready');
        setUpdateMessage('Update downloaded and ready to apply.');
        showToast('Update ready! Tap Restart to apply');
      } else {
        setUpdateStatus('upToDate');
        setUpdateMessage('You are already running the latest update.');
        showToast('vibe is up to date');
      }
    } catch (e: any) {
      console.warn('OTA update check failed:', e);
      setUpdateStatus('error');
      setUpdateMessage(toFriendlyErrorMessage(e, 'Unable to reach update server right now.'));
      showToast('Update check failed');
    }
  };

  const handleApplyUpdate = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      await Updates.reloadAsync();
    } catch (e: any) {
      console.warn('Update reload failed:', e);
      showToast(toFriendlyErrorMessage(e, 'Could not reload app'));
    }
  };

  const currentChannel = Updates.channel || 'preview';
  const currentUpdateLabel = Updates.updateId
    ? `OTA ${Updates.updateId.slice(0, 8)}`
    : Updates.isEmbeddedLaunch
      ? 'Embedded Bundle'
      : 'Development';

  const handleKeepPlayingToggle = async (val: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await updateSettings('keepPlayingOnClose', val);
  };

  const handleSmartAudioMatchToggle = async (val: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await updateSettings('smartAudioMatch', val);
  };

  const handleSeekStepSelect = async (step: SeekStep) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await updateSettings('seekStep', step);
  };

  const promptClearDismissed = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setConfirmDialog({
      title: 'Reset Dismissed Tracks?',
      desc: 'This resets your swipe-dismissed history so previously skipped songs can return to rotation in Recommendations.',
      confirmLabel: 'Reset Rotation',
      isDestructive: false,
      onConfirm: async () => {
        await clearAllDismissed();
        showToast('Reset dismissed track history');
      },
    });
  };

  const promptClearRecents = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setConfirmDialog({
      title: 'Clear Recently Played?',
      desc: 'This will wipe your listening history and clear the Quick Resume strip on the Home screen.',
      confirmLabel: 'Clear History',
      isDestructive: true,
      onConfirm: async () => {
        await clearRecentTracks();
        showToast('Cleared recently played songs');
      },
    });
  };

  const handleExecuteConfirm = async () => {
    if (!confirmDialog) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const action = confirmDialog.onConfirm;
    setConfirmDialog(null);
    await action();
  };

  const seekOptions: SeekStep[] = [5, 10, 15];

  return (
    <View style={styles.container}>
      {/* Top Bar */}
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 12) + 6 }]}>
        <TouchableOpacity
          onPress={onBack}
          style={styles.backBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <ArrowLeft size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Settings</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: (insets.bottom > 0 ? insets.bottom : 8) + 40 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* MUSIC & PLAYBACK SECTION */}
        <View style={styles.sectionHeaderRow}>
          <Volume2 size={18} color={Colors.mauve} />
          <Text style={styles.sectionTitle}>Music & Playback</Text>
        </View>

        {/* 1. Keep Playing When Closed Toggle */}
        <View style={styles.settingCard}>
          <View style={styles.settingMainRow}>
            <View style={styles.settingTextGroup}>
              <Text style={styles.settingLabel}>Keep Playing When Closed</Text>
              <Text style={styles.settingDesc}>
                Keeps audio playing seamlessly via the background MediaSession service even when vibe is closed from Recent Apps.
              </Text>
            </View>
            <Switch
              value={settings.keepPlayingOnClose}
              onValueChange={handleKeepPlayingToggle}
              trackColor={{ false: Colors.surfacePill, true: Colors.mauve }}
              thumbColor={settings.keepPlayingOnClose ? Colors.canvas : Colors.textMuted}
            />
          </View>
        </View>

        {/* 2. Seek Step Selector */}
        <View style={styles.settingCard}>
          <Text style={styles.settingLabel}>Seek Step</Text>
          <Text style={styles.settingDesc}>
            Sets the jump duration for the quick-seek forward/backward pills in Now Playing.
          </Text>
          <View style={styles.pillSelectorRow}>
            {seekOptions.map((opt) => {
              const isSelected = settings.seekStep === opt;
              return (
                <TouchableOpacity
                  key={opt}
                  onPress={() => handleSeekStepSelect(opt)}
                  style={[
                    styles.selectorPill,
                    isSelected && styles.selectorPillActive,
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.selectorPillText,
                      isSelected && styles.selectorPillTextActive,
                    ]}
                  >
                    ±{opt}s
                  </Text>
                  {isSelected && <Check size={14} color={Colors.mauve} style={{ marginLeft: 4 }} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 3. Smart Audio Match */}
        <View style={styles.settingCard}>
          <View style={styles.settingMainRow}>
            <View style={styles.settingTextGroup}>
              <Text style={styles.settingLabel}>Smart Audio Match</Text>
              <Text style={styles.settingDesc}>
                Prioritizes pure official song audio tracks and studio recordings over music videos and live covers.
              </Text>
            </View>
            <Switch
              value={settings.smartAudioMatch}
              onValueChange={handleSmartAudioMatchToggle}
              trackColor={{ false: Colors.surfacePill, true: Colors.mauve }}
              thumbColor={settings.smartAudioMatch ? Colors.canvas : Colors.textMuted}
            />
          </View>
        </View>

        {/* STORAGE & CACHE SECTION */}
        <View style={[styles.sectionHeaderRow, { marginTop: 24 }]}>
          <Database size={18} color={Colors.peach} />
          <Text style={styles.sectionTitle}>Storage & History</Text>
        </View>

        {/* 4. Clear Recently Played */}
        <View style={styles.settingCard}>
          <Text style={styles.settingLabel}>Recently Played History</Text>
          <Text style={styles.settingDesc}>
            Clear your local recent playback log and reset the Quick Resume horizontal strip.
          </Text>
          <TouchableOpacity
            onPress={promptClearRecents}
            style={[styles.actionBtn, styles.actionBtnDanger]}
            activeOpacity={0.8}
          >
            <Trash2 size={16} color={Colors.red} />
            <Text style={[styles.actionBtnText, { color: Colors.red }]}>Clear Recently Played Songs</Text>
          </TouchableOpacity>
        </View>

        {/* 5. Clear Dismissed Recommendations */}
        <View style={styles.settingCard}>
          <Text style={styles.settingLabel}>Recommendations History</Text>
          <Text style={styles.settingDesc}>
            Clear your swipe-dismissed tracks database to bring all previously skipped songs back into rotation.
          </Text>
          <TouchableOpacity
            onPress={promptClearDismissed}
            style={styles.actionBtn}
            activeOpacity={0.8}
          >
            <RotateCcw size={16} color={Colors.peach} />
            <Text style={styles.actionBtnText}>Reset Dismissed Recommendations</Text>
          </TouchableOpacity>
        </View>

        {/* APP UPDATES SECTION */}
        <View style={[styles.sectionHeaderRow, { marginTop: 24 }]}>
          <DownloadCloud size={18} color={Colors.green} />
          <Text style={styles.sectionTitle}>App Updates</Text>
        </View>

        <View style={styles.settingCard}>
          <Text style={styles.settingLabel}>Over-the-Air Updates</Text>
          <Text style={styles.settingDesc}>
            Check for crash fixes and UI improvements directly over EAS Update without reinstalling the APK.
          </Text>
          <Text style={styles.updateMetaText}>
            Channel: {currentChannel} • {currentUpdateLabel}
          </Text>

          {updateMessage.length > 0 && (
            <View
              style={[
                styles.updateStatusBanner,
                updateStatus === 'error' && styles.updateBannerError,
                (updateStatus === 'ready' || updateStatus === 'upToDate') && styles.updateBannerSuccess,
              ]}
            >
              {updateStatus === 'upToDate' || updateStatus === 'ready' ? (
                <CheckCircle2 size={15} color={Colors.green} />
              ) : updateStatus === 'error' ? (
                <AlertTriangle size={15} color={Colors.red} />
              ) : (
                <RefreshCw size={15} color={Colors.mauve} />
              )}
              <Text style={styles.updateStatusText}>{updateMessage}</Text>
            </View>
          )}

          {updateStatus === 'ready' ? (
            <TouchableOpacity
              onPress={handleApplyUpdate}
              style={[styles.actionBtn, styles.updateRestartBtn]}
              activeOpacity={0.8}
            >
              <RotateCcw size={16} color={Colors.canvas} />
              <Text style={[styles.actionBtnText, { color: Colors.canvas }]}>
                Restart & Apply Update
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={handleCheckForUpdates}
              disabled={updateStatus === 'checking' || updateStatus === 'downloading'}
              style={[
                styles.actionBtn,
                styles.updateCheckBtn,
                (updateStatus === 'checking' || updateStatus === 'downloading') && { opacity: 0.7 },
              ]}
              activeOpacity={0.8}
            >
              {updateStatus === 'checking' || updateStatus === 'downloading' ? (
                <ActivityIndicator size="small" color={Colors.mauve} />
              ) : (
                <RefreshCw size={16} color={Colors.mauve} />
              )}
              <Text style={[styles.actionBtnText, { color: Colors.mauve }]}>
                {updateStatus === 'checking'
                  ? 'Checking for Updates...'
                  : updateStatus === 'downloading'
                    ? 'Downloading Update...'
                    : 'Check for Updates'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* CLOUD SAVE SECTION */}
        <View style={[styles.sectionHeaderRow, { marginTop: 24 }]}>
          <Cloud size={18} color={Colors.mauve} />
          <Text style={styles.sectionTitle}>Cloud Save</Text>
        </View>

        <View style={styles.settingCard}>
          <View>
            <Text style={styles.settingLabel}>
              {cloudUserId ? 'Connected to Google' : 'Offline Local Mode'}
            </Text>
            <Text style={styles.settingDesc}>
              {cloudUserId
                ? `${cloudEmail ? `${cloudEmail} • ` : ''}${
                    lastSyncedAt
                      ? `Last synced ${new Date(lastSyncedAt).toLocaleString()}`
                      : 'Ready to sync'
                  }`
                : 'Optional backup for playlists, likes & taste profile. Audio files stay local.'}
            </Text>
          </View>

          {cloudUserId ? (
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <TouchableOpacity
                onPress={handleSyncNow}
                disabled={isCloudBusy}
                style={[styles.actionBtn, styles.updateCheckBtn, { flex: 1, marginTop: 0 }]}
                activeOpacity={0.8}
              >
                {isCloudBusy ? (
                  <ActivityIndicator size="small" color={Colors.mauve} />
                ) : (
                  <RefreshCw size={15} color={Colors.mauve} />
                )}
                <Text style={[styles.actionBtnText, { color: Colors.mauve }]}>Sync Now</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleCloudSignOut}
                disabled={isCloudBusy}
                style={[styles.actionBtn, { flex: 1, marginTop: 0 }]}
                activeOpacity={0.8}
              >
                <LogOut size={15} color={Colors.textSecondary} />
                <Text style={[styles.actionBtnText, { color: Colors.textSecondary }]}>
                  Sign Out
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              onPress={handleCloudSignIn}
              disabled={isCloudBusy}
              style={[styles.actionBtn, styles.updateCheckBtn]}
              activeOpacity={0.8}
            >
              {isCloudBusy ? (
                <ActivityIndicator size="small" color={Colors.mauve} />
              ) : (
                <Cloud size={16} color={Colors.mauve} />
              )}
              <Text style={[styles.actionBtnText, { color: Colors.mauve }]}>
                Sign in with Google
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* PHILOSOPHY & PURITY SECTION */}
        <View style={[styles.sectionHeaderRow, { marginTop: 24 }]}>
          <ShieldCheck size={18} color={Colors.sapphire} />
          <Text style={styles.sectionTitle}>Purity & Identity</Text>
        </View>

        <View style={styles.settingCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <VibeLogo size={28} />
            <View>
              <Text style={styles.brandTitle}>vibe</Text>
              <Text style={styles.brandSubtitle}>Version 1.0.0</Text>
            </View>
          </View>
          <Text style={styles.brandPhilosophy}>
            Built strictly by the people, for the people. Zero ads, optional Cloud Save, zero telemetry, and 100% offline-first.
          </Text>
        </View>

        {/* CREATOR & CREDITS CARD */}
        <View style={[styles.settingCard, styles.creditCard]}>
          <View style={styles.creditHeaderRow}>
            <View style={styles.heartBadge}>
              <Heart size={16} color={Colors.red} fill={Colors.red} />
            </View>
            <Text style={styles.creditHeading}>Creator Credits</Text>
          </View>
          <Text style={styles.creditText}>
            Made with ❤️ by <Text style={styles.creditAuthor}>Aradhy</Text>
          </Text>
          <Text style={styles.creditTagline}>
            vibe • Pure listening without compromise, telemetry, or accounts.
          </Text>
        </View>
      </ScrollView>

      <CloudConflictModal
        visible={!!conflictData}
        localSnapshot={conflictData?.local || null}
        cloudSnapshot={conflictData?.cloud || null}
        onMerge={async (chosenName) => {
          if (!conflictData) return;
          const synced = await mergeLocalAndCloudBackups(
            conflictData.userId,
            conflictData.local,
            conflictData.cloud,
            chosenName
          );
          await refreshPlaylists();
          setCloudUserId(conflictData.userId);
          setLastSyncedAt(synced);
          setConflictData(null);
          showToast('Profiles merged & synced');
        }}
        onUseCloudOnly={async () => {
          if (!conflictData) return;
          await replaceLocalWithCloudBackup(conflictData.userId, conflictData.cloud);
          await refreshPlaylists();
          setCloudUserId(conflictData.userId);
          setLastSyncedAt(conflictData.cloud.updated_at || new Date().toISOString());
          setConflictData(null);
          showToast('Replaced local data with cloud backup');
        }}
        onCancel={() => {
          signOutFromCloud().catch(() => {});
          setConflictData(null);
        }}
      />

      {/* Stylized Catppuccin Confirmation Dialog Modal */}
      {confirmDialog && (
        <Modal transparent animationType="fade" visible={!!confirmDialog} onRequestClose={() => setConfirmDialog(null)}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalIconRow}>
                <View style={[styles.modalIconWrap, confirmDialog.isDestructive ? styles.iconWrapRed : styles.iconWrapPeach]}>
                  {confirmDialog.isDestructive ? (
                    <AlertTriangle size={24} color={Colors.red} />
                  ) : (
                    <RotateCcw size={24} color={Colors.peach} />
                  )}
                </View>
                <TouchableOpacity
                  onPress={() => setConfirmDialog(null)}
                  style={styles.modalCloseBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <X size={18} color={Colors.textMuted} />
                </TouchableOpacity>
              </View>

              <Text style={styles.modalTitle}>{confirmDialog.title}</Text>
              <Text style={styles.modalDesc}>{confirmDialog.desc}</Text>

              <View style={styles.modalBtnRow}>
                <TouchableOpacity
                  onPress={() => setConfirmDialog(null)}
                  style={styles.modalCancelBtn}
                  activeOpacity={0.8}
                >
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleExecuteConfirm}
                  style={[
                    styles.modalConfirmBtn,
                    confirmDialog.isDestructive ? styles.confirmBtnRed : styles.confirmBtnPeach,
                  ]}
                  activeOpacity={0.8}
                >
                  <Text style={styles.modalConfirmText}>{confirmDialog.confirmLabel}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.canvas,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
  },
  backBtn: {
    padding: 6,
  },
  topBarTitle: {
    ...Typography.titleMedium,
    fontSize: 18,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 160,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  sectionTitle: {
    ...Typography.titleMedium,
    fontSize: 16,
  },
  settingCard: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  settingMainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  settingTextGroup: {
    flex: 1,
    marginRight: 16,
  },
  settingLabel: {
    ...Typography.titleMedium,
    fontSize: 15,
  },
  settingDesc: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 4,
    lineHeight: 18,
  },
  pillSelectorRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  selectorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.border,
    borderWidth: 1,
  },
  selectorPillActive: {
    borderColor: Colors.mauve,
    backgroundColor: 'rgba(203, 166, 247, 0.15)',
  },
  selectorPillText: {
    ...Typography.timestamp,
    fontSize: 13,
    color: Colors.textSecondary,
  },
  selectorPillTextActive: {
    color: Colors.mauve,
    fontWeight: '700',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 14,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  actionBtnDanger: {
    backgroundColor: 'rgba(243, 139, 168, 0.10)',
    borderColor: Colors.border,
  },
  actionBtnText: {
    color: Colors.peach,
    fontSize: 13,
    fontWeight: '600',
  },
  updateMetaText: {
    ...Typography.caption,
    color: Colors.textMuted,
    marginTop: 8,
    fontSize: 11,
  },
  updateStatusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.border,
    borderWidth: 1,
  },
  updateBannerSuccess: {
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
  },
  updateBannerError: {
    backgroundColor: 'rgba(243, 139, 168, 0.08)',
    borderColor: Colors.border,
  },
  updateStatusText: {
    ...Typography.caption,
    color: Colors.textPrimary,
    flex: 1,
    lineHeight: 16,
  },
  updateCheckBtn: {
    backgroundColor: 'rgba(203, 166, 247, 0.12)',
    borderColor: Colors.borderAccent,
  },
  updateRestartBtn: {
    backgroundColor: Colors.mauve,
    borderColor: Colors.mauve,
  },
  brandTitle: {
    ...Typography.titleLarge,
    fontSize: 22,
    color: Colors.mauve,
  },
  brandSubtitle: {
    ...Typography.caption,
    marginTop: 2,
    color: Colors.textSecondary,
  },
  brandPhilosophy: {
    ...Typography.body,
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 19,
    marginTop: 10,
  },
  creditCard: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    marginTop: 14,
  },
  creditHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  heartBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(243, 139, 168, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  creditHeading: {
    ...Typography.titleMedium,
    color: Colors.mauve,
    fontSize: 15,
  },
  creditText: {
    ...Typography.body,
    fontSize: 14,
    color: Colors.textPrimary,
    lineHeight: 20,
  },
  creditAuthor: {
    color: Colors.peach,
    fontWeight: '700',
  },
  creditTagline: {
    ...Typography.caption,
    color: Colors.textMuted,
    marginTop: 6,
    lineHeight: 16,
  },
  // Stylized Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1.5,
    borderRadius: 24,
    padding: 22,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 18,
    elevation: 10,
  },
  modalIconRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  iconWrapRed: {
    backgroundColor: 'rgba(243, 139, 168, 0.15)',
    borderColor: Colors.red,
  },
  iconWrapPeach: {
    backgroundColor: 'rgba(250, 179, 135, 0.15)',
    borderColor: Colors.peach,
  },
  modalCloseBtn: {
    padding: 6,
  },
  modalTitle: {
    ...Typography.titleLarge,
    fontSize: 18,
    color: Colors.textPrimary,
    marginBottom: 8,
  },
  modalDesc: {
    ...Typography.body,
    color: Colors.textSecondary,
    lineHeight: 20,
    marginBottom: 20,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 12,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.border,
    borderWidth: 1,
    alignItems: 'center',
  },
  modalCancelText: {
    color: Colors.textPrimary,
    fontWeight: '600',
    fontSize: 14,
  },
  modalConfirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    borderWidth: 1,
  },
  confirmBtnRed: {
    backgroundColor: Colors.red,
    borderColor: Colors.red,
  },
  confirmBtnPeach: {
    backgroundColor: Colors.peach,
    borderColor: Colors.peach,
  },
  modalConfirmText: {
    color: Colors.canvas,
    fontWeight: '700',
    fontSize: 14,
  },
});
