import React, { useEffect, useRef, useState } from 'react';
import {
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CheckCircle2, Download, ExternalLink, PackageCheck, ShieldAlert, X } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import * as VibeAudio from '../../modules/vibe-audio';
import { useAppTheme } from '../hooks/useAppTheme';
import { useResponsive } from '../hooks/useResponsive';
import {
  ApkDownloadProgress,
  ApkUpdateInfo,
  cleanupCachedApks,
  createApkDownloadTask,
} from '../services/apkUpdateService';
import { VibeLogo } from './VibeLogo';

interface ApkUpdateModalProps {
  visible: boolean;
  updateInfo: ApkUpdateInfo | null;
  onDismiss: () => void;
  onCopyLink?: (url: string) => void;
}

type InstallStage = 'idle' | 'downloading' | 'ready' | 'permission_needed' | 'error';

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ApkUpdateModal: React.FC<ApkUpdateModalProps> = ({
  visible,
  updateInfo,
  onDismiss,
  onCopyLink,
}) => {
  const { colors } = useAppTheme();
  const { s, fs } = useResponsive();
  const [stage, setStage] = useState<InstallStage>('idle');
  const [progressState, setProgressState] = useState<ApkDownloadProgress>({
    writtenBytes: 0,
    totalBytes: 0,
    progress: 0,
  });
  const [downloadedUri, setDownloadedUri] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const downloadTaskRef = useRef<ReturnType<typeof createApkDownloadTask> | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (!visible) {
      cancelledRef.current = true;
      const activeTask = downloadTaskRef.current;
      downloadTaskRef.current = null;
      if (activeTask) {
        activeTask.cancel().catch(() => {});
      } else {
        cleanupCachedApks().catch(() => {});
      }
      setStage('idle');
      setProgressState({ writtenBytes: 0, totalBytes: 0, progress: 0 });
      setDownloadedUri(null);
      setErrorMsg(null);
    }
  }, [visible]);

  if (!visible || !updateInfo) return null;

  const cardBg = colors.surface;
  const innerBg = colors.surfaceElevated;
  const borderCol = colors.border;
  const accentCol = colors.mauve;
  const pillCol = colors.mauve;
  const successCol = colors.green;

  const canInstallInApp = updateInfo.hasDirectApk && VibeAudio.hasNativeApkInstaller();

  const triggerNativeInstall = async (localUri: string) => {
    const res = await VibeAudio.installApk(localUri);
    if (res === 'launched') {
      setStage('ready');
    } else if (res === 'permission_required') {
      setStage('permission_needed');
    } else if (res === 'unsupported') {
      Linking.openURL(updateInfo.apkUrl).catch(() => {});
    } else {
      setErrorMsg('Could not open Android package installer. Use the browser link below.');
      setStage('error');
    }
  };

  const handlePrimaryAction = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    if (stage === 'ready' || stage === 'permission_needed') {
      if (downloadedUri) {
        await triggerNativeInstall(downloadedUri);
        return;
      }
    }

    if (!canInstallInApp) {
      Linking.openURL(updateInfo.apkUrl).catch(() => {
        onCopyLink?.(updateInfo.apkUrl);
      });
      return;
    }

    cancelledRef.current = false;
    setErrorMsg(null);
    setProgressState({
      writtenBytes: 0,
      totalBytes: updateInfo.apkSizeBytes || 0,
      progress: 0,
    });
    setStage('downloading');

    const task = createApkDownloadTask(
      updateInfo.apkUrl,
      updateInfo.apkSizeBytes,
      (prog) => setProgressState(prog),
      updateInfo.latestVersion
    );
    downloadTaskRef.current = task;

    try {
      const localUri = await task.start();
      downloadTaskRef.current = null;
      if (cancelledRef.current) return;
      setDownloadedUri(localUri);
      setStage('ready');
      await triggerNativeInstall(localUri);
    } catch (e: any) {
      downloadTaskRef.current = null;
      if (cancelledRef.current) return;
      setErrorMsg(e?.message || 'Download interrupted. Try opening in browser.');
      setStage('error');
    }
  };

  const handleCancelDownload = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    cancelledRef.current = true;
    await downloadTaskRef.current?.cancel().catch(() => {});
    downloadTaskRef.current = null;
    setStage('idle');
    setProgressState({ writtenBytes: 0, totalBytes: 0, progress: 0 });
  };

  const handleOpenWebsite = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const targetUrl = updateInfo.apkUrl || updateInfo.releaseUrl || 'https://try-vibe.pages.dev';
    Linking.openURL(targetUrl).catch(() => {
      onCopyLink?.(targetUrl);
    });
  };

  const pct = Math.round(progressState.progress * 100);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (stage === 'downloading') {
          handleCancelDownload();
        } else if (!updateInfo.forceUpdate) {
          onDismiss();
        }
      }}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!updateInfo.forceUpdate && stage !== 'downloading') onDismiss();
          }}
        />
        <View
          style={[
            styles.card,
            { backgroundColor: cardBg, borderColor: borderCol, padding: s(18), borderRadius: s(20) },
          ]}
        >
          <View style={styles.headerRow}>
            <View style={[styles.logoWrap, { backgroundColor: innerBg, borderColor: borderCol }]}>
              <VibeLogo size={s(20)} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.textPrimary, fontSize: fs(17) }]}>
                Update Available
              </Text>
              <View style={styles.pillRow}>
                <View
                  style={[
                    styles.versionPill,
                    {
                      backgroundColor: innerBg,
                      borderColor: borderCol,
                    },
                  ]}
                >
                  <Text style={[styles.versionText, { color: pillCol }]}>
                    v{updateInfo.currentVersion} → v{updateInfo.latestVersion}
                  </Text>
                </View>
                {!updateInfo.forceUpdate && (
                  <Text style={[styles.optionalHint, { color: colors.textMuted }]}>
                    Optional • No update required
                  </Text>
                )}
              </View>
            </View>
          </View>

          <View
            style={[
              styles.changelogBox,
              { backgroundColor: innerBg, borderColor: borderCol },
            ]}
          >
            {updateInfo.changelogBullets.map((line, i) => (
              <Text
                key={i}
                style={[styles.bulletText, { color: colors.textSecondary }]}
                numberOfLines={2}
              >
                • {line}
              </Text>
            ))}
          </View>

          {stage === 'downloading' ? (
            <View
              style={[
                styles.progressCard,
                { backgroundColor: innerBg, borderColor: borderCol },
              ]}
            >
              <View style={styles.progressTopRow}>
                <Text style={[styles.progressLabel, { color: colors.textPrimary }]}>
                  Downloading v{updateInfo.latestVersion}...
                </Text>
                <Text style={[styles.progressPct, { color: pillCol }]}>{pct}%</Text>
              </View>

              <View
                style={[
                  styles.progressTrack,
                  { backgroundColor: colors.canvasAlt },
                ]}
              >
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.max(4, pct)}%`,
                      backgroundColor: pillCol,
                    },
                  ]}
                />
              </View>

              <View style={styles.progressBottomRow}>
                <Text style={[styles.progressBytes, { color: colors.textSecondary }]}>
                  {progressState.totalBytes > 0
                    ? `${formatMb(progressState.writtenBytes)} / ${formatMb(progressState.totalBytes)}`
                    : formatMb(progressState.writtenBytes)}
                </Text>
                <TouchableOpacity
                  onPress={handleCancelDownload}
                  style={styles.cancelDownloadBtn}
                  activeOpacity={0.75}
                >
                  <X size={13} color={colors.textMuted} />
                  <Text style={[styles.cancelDownloadText, { color: colors.textMuted }]}>
                    Cancel
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <>
              {stage === 'ready' && (
                <View
                  style={[
                    styles.statusPill,
                    { backgroundColor: innerBg, borderColor: successCol },
                  ]}
                >
                  <PackageCheck size={16} color={successCol} />
                  <Text style={[styles.statusText, { color: colors.textPrimary }]}>
                    APK downloaded — tap below to install update
                  </Text>
                </View>
              )}

              {stage === 'permission_needed' && (
                <View
                  style={[
                    styles.statusPill,
                    { backgroundColor: innerBg, borderColor: pillCol },
                  ]}
                >
                  <ShieldAlert size={16} color={pillCol} />
                  <Text style={[styles.statusText, { color: colors.textPrimary }]}>
                    Allow "Install unknown apps" for vibe, then tap Install Now.
                  </Text>
                </View>
              )}

              {stage === 'error' && errorMsg && (
                <View
                  style={[
                    styles.statusPill,
                    { backgroundColor: innerBg, borderColor: accentCol },
                  ]}
                >
                  <Text style={[styles.statusText, { color: accentCol }]}>{errorMsg}</Text>
                </View>
              )}

              <TouchableOpacity
                onPress={handlePrimaryAction}
                style={[
                  styles.ctaBtn,
                  { backgroundColor: stage === 'ready' ? successCol : accentCol },
                ]}
                activeOpacity={0.85}
              >
                {stage === 'ready' || stage === 'permission_needed' ? (
                  <CheckCircle2 size={17} color="#11111B" strokeWidth={2.5} />
                ) : (
                  <Download size={17} color="#11111B" strokeWidth={2.5} />
                )}
                <Text style={styles.ctaText}>
                  {stage === 'ready' || stage === 'permission_needed'
                    ? 'Install Now'
                    : canInstallInApp
                      ? 'Download & Install'
                      : 'Download New APK'}
                </Text>
              </TouchableOpacity>
            </>
          )}

          {!updateInfo.forceUpdate && stage !== 'downloading' && (
            <TouchableOpacity
              onPress={onDismiss}
              style={styles.laterBtn}
              activeOpacity={0.75}
            >
              <Text style={[styles.laterText, { color: colors.textMuted }]}>
                Later
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            onPress={handleOpenWebsite}
            activeOpacity={0.7}
            style={styles.urlWrap}
          >
            <View style={styles.urlRow}>
              <ExternalLink size={11} color={pillCol} />
              <Text style={[styles.urlHint, { color: colors.textSecondary }]}>
                GitHub / browser download:{' '}
                <Text style={[styles.urlLinkText, { color: pillCol }]}>
                  {updateInfo.apkUrl}
                </Text>
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 22,
    borderWidth: 1,
    padding: 22,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  logoWrap: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  versionPill: {
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  optionalHint: {
    fontSize: 11,
    fontWeight: '500',
  },
  versionText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  changelogBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 13,
    gap: 6,
    marginBottom: 16,
  },
  bulletText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  progressCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  progressTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  progressPct: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  progressBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressBytes: {
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
  cancelDownloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  cancelDownloadText: {
    fontSize: 12,
    fontWeight: '600',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  statusText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 14,
  },
  ctaText: {
    color: '#11111B',
    fontSize: 14.5,
    fontWeight: '800',
  },
  laterBtn: {
    alignItems: 'center',
    paddingVertical: 10,
    marginTop: 4,
  },
  laterText: {
    fontSize: 13,
    fontWeight: '600',
  },
  urlWrap: {
    alignItems: 'center',
    marginTop: 6,
    paddingVertical: 4,
  },
  urlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  urlHint: {
    fontSize: 11.5,
    textAlign: 'center',
  },
  urlLinkText: {
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});
