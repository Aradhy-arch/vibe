import React from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { ArrowLeft, Check, RotateCcw, ShieldCheck, Sparkles, Volume2 } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { usePlayer } from '../context/PlayerContext';
import { clearAllDismissed } from '../services/audioService';
import { Colors, Typography } from '../theme/catppuccin';
import { SeekStep } from '../types';

interface SettingsScreenProps {
  onBack: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ onBack }) => {
  const { settings, updateSettings, showToast } = usePlayer();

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

  const handleClearDismissed = async () => {
    Alert.alert(
      'Reset Dismissed Tracks',
      'This will reset your dismissed recommendation history so previously swiped-away songs can appear again in Crate Digging.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            await clearAllDismissed();
            showToast('Reset dismissed track history');
          },
        },
      ]
    );
  };

  const seekOptions: SeekStep[] = [5, 10, 15];

  return (
    <View style={styles.container}>
      {/* Top Bar */}
      <View style={styles.topBar}>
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
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* MUSIC SECTION */}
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
                When active, swiping vibe away from Android's Recent Apps or tapping "Clear All"
                keeps audio playing seamlessly via the background MediaSession service.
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

        {/* 4. Clear Dismissed Recommendations Action */}
        <View style={styles.settingCard}>
          <Text style={styles.settingLabel}>Recommendation History</Text>
          <Text style={styles.settingDesc}>
            Clear your swipe-dismissed tracks table to bring all previously dismissed songs back into rotation.
          </Text>
          <TouchableOpacity
            onPress={handleClearDismissed}
            style={styles.actionBtn}
            activeOpacity={0.8}
          >
            <RotateCcw size={16} color={Colors.peach} />
            <Text style={styles.actionBtnText}>Clear Dismissed Recommendations</Text>
          </TouchableOpacity>
        </View>

        {/* PHILOSOPHY & PURITY SECTION */}
        <View style={[styles.sectionHeaderRow, { marginTop: 24 }]}>
          <ShieldCheck size={18} color={Colors.sapphire} />
          <Text style={styles.sectionTitle}>Purity & Identity</Text>
        </View>

        <View style={styles.settingCard}>
          <Text style={styles.brandTitle}>vibe</Text>
          <Text style={styles.brandSubtitle}>Version 1.0.0 (Production Native)</Text>
          <Text style={styles.brandPhilosophy}>
            Built strictly by the people, for the people. Zero ads, zero accounts or sign-in, zero telemetry or data collection, and zero monetization.
          </Text>
        </View>
      </ScrollView>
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
    backgroundColor: 'rgba(250, 179, 135, 0.12)',
    borderColor: Colors.peach,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  actionBtnText: {
    color: Colors.peach,
    fontSize: 13,
    fontWeight: '600',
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
});
