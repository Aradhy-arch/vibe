import React from 'react';
import {
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Download } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useAppTheme } from '../hooks/useAppTheme';
import { ApkUpdateInfo } from '../services/apkUpdateService';
import { VibeLogo } from './VibeLogo';

interface ApkUpdateModalProps {
  visible: boolean;
  updateInfo: ApkUpdateInfo | null;
  onDismiss: () => void;
  onCopyLink?: (url: string) => void;
}

export const ApkUpdateModal: React.FC<ApkUpdateModalProps> = ({
  visible,
  updateInfo,
  onDismiss,
  onCopyLink,
}) => {
  const { colors, isChristmas } = useAppTheme();

  if (!visible || !updateInfo) return null;

  const cardBg = isChristmas ? '#141A18' : '#1E1E2E';
  const innerBg = isChristmas ? '#1C2522' : '#24273A';
  const borderCol = isChristmas ? '#2A3631' : '#313244';
  const accentCol = isChristmas ? '#E05A5A' : '#CBA6F7';
  const pillCol = isChristmas ? '#E6C07B' : '#CBA6F7';

  const handleDownload = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    Linking.openURL(updateInfo.apkUrl).catch(() => {
      onCopyLink?.(updateInfo.apkUrl);
    });
  };

  const handleOpenWebsite = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    Linking.openURL(updateInfo.apkUrl || 'https://try-vibe.pages.dev').catch(() => {
      onCopyLink?.(updateInfo.apkUrl || 'https://try-vibe.pages.dev');
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!updateInfo.forceUpdate) onDismiss();
      }}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!updateInfo.forceUpdate) onDismiss();
          }}
        />
        <View
          style={[
            styles.card,
            { backgroundColor: cardBg, borderColor: borderCol },
          ]}
        >
          <View style={styles.headerRow}>
            <View style={[styles.logoWrap, { backgroundColor: innerBg, borderColor: borderCol }]}>
              <VibeLogo size={20} santaHat={isChristmas} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>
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

          <TouchableOpacity
            onPress={handleDownload}
            style={[styles.ctaBtn, { backgroundColor: accentCol }]}
            activeOpacity={0.85}
          >
            <Download size={17} color="#11111B" strokeWidth={2.5} />
            <Text style={styles.ctaText}>Download New APK</Text>
          </TouchableOpacity>

          {!updateInfo.forceUpdate && (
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
            <Text style={[styles.urlHint, { color: colors.textSecondary }]}>
              Download in browser:{' '}
              <Text style={[styles.urlLinkText, { color: pillCol }]}>
                {updateInfo.apkUrl}
              </Text>
            </Text>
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
  urlHint: {
    fontSize: 11.5,
    textAlign: 'center',
  },
  urlLinkText: {
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});
