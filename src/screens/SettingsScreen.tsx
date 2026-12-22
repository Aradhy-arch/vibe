import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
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
  Snowflake,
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
import { useAppTheme } from '../hooks/useAppTheme';
import { clearAllDismissed } from '../services/audioService';
import {
  CloudBackupSnapshot,
  ensureValidCloudSession,
  inspectCloudSignInConflict,
  mergeLocalAndCloudBackups,
  pushLocalBackupToCloud,
  replaceLocalWithCloudBackup,
  signInWithGoogleCustomTab,
  signOutFromCloud,
  syncWithCloudSafely,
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
  const { colors, isChristmas } = useAppTheme();
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatusState>('idle');
  const [updateMessage, setUpdateMessage] = useState<string>('');
  const [cloudUserId, setCloudUserId] = useState<string | null>(null);
  const [cloudEmail, setCloudEmail] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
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
          try {
            const session = await ensureValidCloudSession();
            setCloudUserId(session.userId);
            setCloudEmail(session.email || null);
            setCloudError(null);
          } catch {
            const { data } = await supabase.auth.getSession();
            const user = data?.session?.user;
            if (user?.id) {
              setCloudUserId(user.id);
              setCloudEmail(user.email || null);
            } else {
              setCloudUserId(profile.googleUserId || null);
              if (profile.googleUserId) {
                setCloudError('Session expired — tap Sign in with Google again or Sync Now');
              }
            }
          }
        }
      } catch {}
    })();
  }, []);

  const handleCloudSignIn = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsCloudBusy(true);
    setCloudError(null);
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
      const msg = toFriendlyErrorMessage(e, 'Could not sign in');
      setCloudError(msg);
      showToast(msg);
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleSyncNow = async () => {
    if (!cloudUserId || isCloudBusy) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsCloudBusy(true);
    setCloudError(null);
    try {
      const result = await syncWithCloudSafely();
      await refreshPlaylists();
      setCloudUserId(result.userId);
      if (result.email !== undefined) setCloudEmail(result.email);
      setLastSyncedAt(result.syncedAt);
      showToast('Cloud Save synced');
    } catch (e: any) {
      const msg = toFriendlyErrorMessage(e, 'Cloud sync failed');
      setCloudError(msg);
      showToast(msg);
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
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await updateSettings('smartAudioMatch', val);
  };

  const handleChristmasThemeToggle = async (val: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await updateSettings('christmasTheme', val);
    showToast(val ? 'Christmas Theme enabled' : 'Standard Theme restored');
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
    <View style={[styles.container, { backgroundColor: colors.canvas }]}>
      {/* Top Bar */}
      <View
        style={[
          styles.topBar,
          {
            paddingTop: Math.max(insets.top, 12) + 6,
            borderBottomColor: colors.borderSubtle,
          },
        ]}
      >
        <TouchableOpacity
          onPress={onBack}
          style={styles.backBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <ArrowLeft size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.topBarTitle, { color: colors.textPrimary }]}>Settings</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: (insets.bottom > 0 ? insets.bottom : 8) + 40 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* APPEARANCE SECTION */}
        <View style={styles.sectionHeaderRow}>
          <Snowflake size={18} color={isChristmas ? colors.green : colors.mauve} />
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Appearance</Text>
        </View>

        <View
          style={[
            styles.settingCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.settingMainRow}>
            <View style={styles.settingTextGroup}>
              <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>
                Christmas Theme
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
                Winter-night pine & cranberry palette with gentle snowfall animation.
              </Text>
            </View>
            <Switch
              value={settings.christmasTheme}
              onValueChange={handleChristmasThemeToggle}
              trackColor={{ false: colors.surfacePill, true: colors.mauve }}
              thumbColor={settings.christmasTheme ? colors.peach : colors.textMuted}
            />
          </View>
        </View>

        {/* MUSIC & PLAYBACK SECTION */}
        <View style={[styles.sectionHeaderRow, { marginTop: 10 }]}>
          <Volume2 size={18} color={colors.mauve} />
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Music & Playback</Text>
        </View>

        {/* 1. Keep Playing When Closed Toggle */}
        <View
          style={[
            styles.settingCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.settingMainRow}>
            <View style={styles.settingTextGroup}>
              <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>
                Keep Playing When Closed
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
                Keeps audio playing seamlessly via the background MediaSession service even when vibe is closed from Recent Apps.
              </Text>
            </View>
            <Switch
              value={settings.keepPlayingOnClose}
              onValueChange={handleKeepPlayingToggle}
              trackColor={{ false: colors.surfacePill, true: colors.mauve }}
              thumbColor={settings.keepPlayingOnClose ? colors.canvas : colors.textMuted}
            />
          </View>
        </View>

        {/* 2. Seek Step Selector */}
        <View
          style={[
            styles.settingCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>Seek Step</Text>
          <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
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
                    { backgroundColor: colors.surfacePill, borderColor: colors.border },
                    isSelected && {
                      borderColor: colors.mauve,
                      backgroundColor: colors.mauveGlow,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.selectorPillText,
                      { color: colors.textSecondary },
                      isSelected && { color: colors.mauve, fontWeight: '700' },
                    ]}
                  >
                    ±{opt}s
                  </Text>
                  {isSelected && <Check size={14} color={colors.mauve} style={{ marginLeft: 4 }} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 3. Smart Audio Match */}
        <View
          style={[
            styles.settingCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.settingMainRow}>
            <View style={styles.settingTextGroup}>
              <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>
                Smart Audio Match
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
                Prioritizes pure official song audio tracks and studio recordings over music videos and live covers.
              </Text>
            </View>
            <Switch
              value={settings.smartAudioMatch}
              onValueChange={handleSmartAudioMatchToggle}
              trackColor={{ false: colors.surfacePill, true: colors.mauve }}
              thumbColor={settings.smartAudioMatch ? colors.canvas : colors.textMuted}
            />
          </View>
        </View>

        {/* STORAGE & CACHE SECTION */}
        <View style={[styles.sectionHeaderRow, { marginTop: 24 }]}>
          <Database size={18} color={colors.peach} />
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Storage & History
          </Text>
        </View>

        {/* 4. Clear Recently Played */}
        <View
          style={[
            styles.settingCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>
            Recently Played History
          </Text>
          <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
            Clear your local recent playback log and reset the Quick Resume horizontal strip.
          </Text>
          <TouchableOpacity
            onPress={promptClearRecents}
            style={[
              styles.actionBtn,
              {
                backgroundColor: isChristmas
                  ? 'rgba(224, 90, 90, 0.14)'
                  : 'rgba(243, 139, 168, 0.10)',
                borderColor: colors.border,
              },
            ]}
            activeOpacity={0.8}
          >
            <Trash2 size={16} color={colors.red} />
            <Text style={[styles.actionBtnText, { color: colors.red }]}>
              Clear Recently Played Songs
            </Text>
          </TouchableOpacity>
        </View>

        {/* 5. Clear Dismissed Recommendations */}
        <View
          style={[
            styles.settingCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>
            Recommendations History
          </Text>
          <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
            Clear your swipe-dismissed tracks database to bring all previously skipped songs back into rotation.
          </Text>
          <TouchableOpacity
            onPress={promptClearDismissed}
            style={[
              styles.actionBtn,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            ]}
            activeOpacity={0.8}
          >
            <RotateCcw size={16} color={colors.peach} />
            <Text style={[styles.actionBtnText, { color: colors.peach }]}>
              Reset Dismissed Recommendations
            </Text>
          </TouchableOpacity>
        </View>

        {/* APP UPDATES SECTION */}
        <View style={[styles.sectionHeaderRow, { marginTop: 24 }]}>
          <DownloadCloud size={18} color={colors.green} />
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>App Updates</Text>
        </View>

        <View
          style={[
            styles.settingCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>
            Over-the-Air Updates
          </Text>
          <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
            Check for crash fixes and UI improvements directly over EAS Update without reinstalling the APK.
          </Text>
          <Text style={[styles.updateMetaText, { color: colors.textMuted }]}>
            Channel: {currentChannel} • {currentUpdateLabel}
          </Text>

          {updateMessage.length > 0 && (
            <View
              style={[
                styles.updateStatusBanner,
                { backgroundColor: colors.surfacePill, borderColor: colors.border },
                updateStatus === 'error' && {
                  backgroundColor: isChristmas
                    ? 'rgba(224, 90, 90, 0.12)'
                    : 'rgba(243, 139, 168, 0.08)',
                },
                (updateStatus === 'ready' || updateStatus === 'upToDate') && {
                  backgroundColor: colors.surfaceElevated,
                },
              ]}
            >
              {updateStatus === 'upToDate' || updateStatus === 'ready' ? (
                <CheckCircle2 size={15} color={colors.green} />
              ) : updateStatus === 'error' ? (
                <AlertTriangle size={15} color={colors.red} />
              ) : (
                <RefreshCw size={15} color={colors.mauve} />
              )}
              <Text style={[styles.updateStatusText, { color: colors.textPrimary }]}>
                {updateMessage}
              </Text>
            </View>
          )}

          {updateStatus === 'ready' ? (
            <TouchableOpacity
              onPress={handleApplyUpdate}
              style={[
                styles.actionBtn,
                { backgroundColor: colors.mauve, borderColor: colors.mauve },
              ]}
              activeOpacity={0.8}
            >
              <RotateCcw size={16} color={colors.canvas} />
              <Text style={[styles.actionBtnText, { color: colors.canvas }]}>
                Restart & Apply Update
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={handleCheckForUpdates}
              disabled={updateStatus === 'checking' || updateStatus === 'downloading'}
              style={[
                styles.actionBtn,
                {
                  backgroundColor: colors.mauveGlow,
                  borderColor: colors.borderAccent,
                },
                (updateStatus === 'checking' || updateStatus === 'downloading') && { opacity: 0.7 },
              ]}
              activeOpacity={0.8}
            >
              {updateStatus === 'checking' || updateStatus === 'downloading' ? (
                <ActivityIndicator size="small" color={colors.mauve} />
              ) : (
                <RefreshCw size={16} color={colors.mauve} />
              )}
              <Text style={[styles.actionBtnText, { color: colors.mauve }]}>
                {updateStatus === 'checking'
                  ? 'Checking for Updates...'
                  : updateStatus === 'downloading'
                    ? 'Downloading Update...'
                    : 'Check for Updates'}
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              Linking.openURL('https://try-vibe.pages.dev').catch(() => {});
            }}
            style={styles.browserLinkWrap}
            activeOpacity={0.7}
          >
            <Text style={[styles.browserLinkHint, { color: colors.textSecondary }]}>
              APK downloads (no update required):{' '}
              <Text style={[styles.browserLinkUrl, { color: isChristmas ? colors.peach : colors.mauve }]}>
                https://try-vibe.pages.dev
              </Text>
            </Text>
          </TouchableOpacity>
        </View>

        {/* CLOUD SAVE SECTION */}
        <View style={[styles.sectionHeaderRow, { marginTop: 24 }]}>
          <Cloud size={18} color={colors.mauve} />
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Cloud Save</Text>
        </View>

        <View
          style={[
            styles.settingCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View>
            <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>
              {cloudUserId ? 'Connected to Google' : 'Offline Local Mode'}
            </Text>
            <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
              {cloudUserId
                ? `${cloudEmail ? `${cloudEmail} • ` : ''}${
                    lastSyncedAt
                      ? `Last synced ${new Date(lastSyncedAt).toLocaleString()}`
                      : 'Ready to sync (auto-syncs every 2 days)'
                  }`
                : 'Optional backup for playlists, likes & taste profile. Audio files stay local.'}
            </Text>
            {cloudError && (
              <Text style={[styles.settingDesc, { color: colors.red, marginTop: 6 }]}>
                {cloudError}
              </Text>
            )}
          </View>

          {cloudUserId ? (
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <TouchableOpacity
                onPress={handleSyncNow}
                disabled={isCloudBusy}
                style={[
                  styles.actionBtn,
                  {
                    backgroundColor: colors.mauveGlow,
                    borderColor: colors.borderAccent,
                    flex: 1,
                    marginTop: 0,
                  },
                ]}
                activeOpacity={0.8}
              >
                {isCloudBusy ? (
                  <ActivityIndicator size="small" color={colors.mauve} />
                ) : (
                  <RefreshCw size={15} color={colors.mauve} />
                )}
                <Text style={[styles.actionBtnText, { color: colors.mauve }]}>Sync Now</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleCloudSignOut}
                disabled={isCloudBusy}
                style={[
                  styles.actionBtn,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                    flex: 1,
                    marginTop: 0,
                  },
                ]}
                activeOpacity={0.8}
              >
                <LogOut size={15} color={colors.textSecondary} />
                <Text style={[styles.actionBtnText, { color: colors.textSecondary }]}>
                  Sign Out
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              onPress={handleCloudSignIn}
              disabled={isCloudBusy}
              style={[
                styles.actionBtn,
                { backgroundColor: colors.mauveGlow, borderColor: colors.borderAccent },
              ]}
              activeOpacity={0.8}
            >
              {isCloudBusy ? (
                <ActivityIndicator size="small" color={colors.mauve} />
              ) : (
                <Cloud size={16} color={colors.mauve} />
              )}
              <Text style={[styles.actionBtnText, { color: colors.mauve }]}>
                Sign in with Google
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* PHILOSOPHY & PURITY SECTION */}
        <View style={[styles.sectionHeaderRow, { marginTop: 24 }]}>
          <ShieldCheck size={18} color={colors.sapphire} />
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Purity & Identity
          </Text>
        </View>

        <View
          style={[
            styles.settingCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <VibeLogo size={28} santaHat={isChristmas} />
            <View>
              <Text
                style={[
                  styles.brandTitle,
                  { color: isChristmas ? colors.peach : colors.mauve },
                ]}
              >
                vibe
              </Text>
              <Text style={[styles.brandSubtitle, { color: colors.textSecondary }]}>
                Version 1.0.0
              </Text>
            </View>
          </View>
          <Text style={[styles.brandPhilosophy, { color: colors.textSecondary }]}>
            Built strictly by the people, for the people. Zero ads, optional Cloud Save, zero telemetry, and 100% offline-first.
          </Text>
        </View>

        {/* CREATOR & CREDITS CARD */}
        <View
          style={[
            styles.settingCard,
            styles.creditCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.creditHeaderRow}>
            <View
              style={[
                styles.heartBadge,
                {
                  backgroundColor: isChristmas
                    ? 'rgba(224, 90, 90, 0.18)'
                    : 'rgba(243, 139, 168, 0.2)',
                },
              ]}
            >
              <Heart size={16} color={colors.red} fill={colors.red} />
            </View>
            <Text
              style={[
                styles.creditHeading,
                { color: isChristmas ? colors.peach : colors.mauve },
              ]}
            >
              Creator Credits
            </Text>
          </View>
          <Text style={[styles.creditText, { color: colors.textPrimary }]}>
            Made with ❤️ by <Text style={[styles.creditAuthor, { color: colors.peach }]}>Aradhy</Text>
          </Text>
          <Text style={[styles.creditTagline, { color: colors.textMuted }]}>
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

      {/* Stylized Theme-Aware Confirmation Dialog Modal */}
      {confirmDialog && (
        <Modal transparent animationType="fade" visible={!!confirmDialog} onRequestClose={() => setConfirmDialog(null)}>
          <View style={styles.modalOverlay}>
            <View
              style={[
                styles.modalCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.modalIconRow}>
                <View
                  style={[
                    styles.modalIconWrap,
                    confirmDialog.isDestructive
                      ? {
                          backgroundColor: isChristmas
                            ? 'rgba(224, 90, 90, 0.16)'
                            : 'rgba(243, 139, 168, 0.15)',
                          borderColor: colors.red,
                        }
                      : {
                          backgroundColor: isChristmas
                            ? 'rgba(230, 192, 123, 0.16)'
                            : 'rgba(250, 179, 135, 0.15)',
                          borderColor: colors.peach,
                        },
                  ]}
                >
                  {confirmDialog.isDestructive ? (
                    <AlertTriangle size={24} color={colors.red} />
                  ) : (
                    <RotateCcw size={24} color={colors.peach} />
                  )}
                </View>
                <TouchableOpacity
                  onPress={() => setConfirmDialog(null)}
                  style={styles.modalCloseBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <X size={18} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                {confirmDialog.title}
              </Text>
              <Text style={[styles.modalDesc, { color: colors.textSecondary }]}>
                {confirmDialog.desc}
              </Text>

              <View style={styles.modalBtnRow}>
                <TouchableOpacity
                  onPress={() => setConfirmDialog(null)}
                  style={[
                    styles.modalCancelBtn,
                    { backgroundColor: colors.surfacePill, borderColor: colors.border },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modalCancelText, { color: colors.textPrimary }]}>
                    Cancel
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleExecuteConfirm}
                  style={[
                    styles.modalConfirmBtn,
                    confirmDialog.isDestructive
                      ? { backgroundColor: colors.red, borderColor: colors.red }
                      : { backgroundColor: colors.peach, borderColor: colors.peach },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modalConfirmText, { color: colors.canvas }]}>
                    {confirmDialog.confirmLabel}
                  </Text>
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
  browserLinkWrap: {
    marginTop: 12,
    alignItems: 'center',
    paddingVertical: 4,
  },
  browserLinkHint: {
    fontSize: 11.5,
    textAlign: 'center',
  },
  browserLinkUrl: {
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});
