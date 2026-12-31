import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  FadeInRight,
  FadeOutLeft,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Check, Rocket, Search } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import * as VibeAudio from '../../modules/vibe-audio';
import { VibeLogo } from '../components/VibeLogo';
import { seedPreferenceWeights, updateAppProfile } from '../db/database';
import { useResponsive } from '../hooks/useResponsive';
import { Colors, Typography } from '../theme/catppuccin';

interface OnboardingScreenProps {
  onComplete: () => void;
  onGoogleSignIn?: () => Promise<void>;
}

const LANGUAGES = [
  'English',
  'Hindi',
  'Japanese',
  'Punjabi',
  'Korean',
  'Spanish',
  'Instrumental',
  'Lo-Fi',
];

const ARTISTS_BY_LANGUAGE: Record<string, string[]> = {
  English: ['The Weeknd', 'Arctic Monkeys', 'Tame Impala', 'Frank Ocean', 'Billie Eilish', 'Daft Punk', 'Fred again..', 'Radiohead'],
  Hindi: ['Arijit Singh', 'Pritam', 'A.R. Rahman', 'Anuv Jain', 'Prateek Kuhad', 'Ritviz', 'Amit Trivedi', 'Shreya Ghoshal'],
  Japanese: ['Fujii Kaze', 'YOASOBI', 'Nujabes', 'Eve', 'Kenshi Yonezu', 'Lamp', 'Ado', 'Tatsuro Yamashita'],
  Punjabi: ['Diljit Dosanjh', 'AP Dhillon', 'Karan Aujla', 'Sidhu Moose Wala', 'Shubh', 'Talwiinder'],
  Korean: ['BTS', 'NewJeans', 'IU', 'DEAN', 'wave to earth', 'SEVENTEEN', 'BLACKPINK'],
  Spanish: ['Bad Bunny', 'Rosalía', 'Feid', 'Peso Pluma', 'Karol G', 'Rauw Alejandro'],
  Instrumental: ['Ludovico Einaudi', 'Nils Frahm', 'Ólafur Arnalds', 'Khruangbin', 'Polyphia', 'Hermanos Gutiérrez'],
  'Lo-Fi': ['J Dilla', 'Lofi Girl', 'potsu', 'Idealism', 'eevee', 'Kupla'],
};

const GENRES = [
  'Indie Pop',
  'Lo-Fi & Chill',
  'Hip-Hop & Rap',
  'Electronic',
  'R&B & Soul',
  'Rock & Alt',
  'Synthwave',
  'Jazz & Acoustic',
  'J-Pop & City Pop',
  'Desi & Bollywood',
];

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({
  onComplete,
  onGoogleSignIn,
}) => {
  const { s, fs, isCompact } = useResponsive();
  const artistTileWidth = isCompact ? '48%' : '31%';
  const [step, setStep] = useState<number>(1);
  const [displayName, setDisplayName] = useState<string>('');
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>([]);
  const [selectedArtists, setSelectedArtists] = useState<string[]>([]);
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [artistQuery, setArtistQuery] = useState<string>('');
  const [searchedArtists, setSearchedArtists] = useState<string[]>([]);
  const [isSearchingArtists, setIsSearchingArtists] = useState<boolean>(false);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [isFinishing, setIsFinishing] = useState<boolean>(false);

  // Screen 5 rocket launch animation (~600ms)
  const rocketY = useSharedValue(28);
  const rocketScale = useSharedValue(0.8);
  const rocketOpacity = useSharedValue(0);

  useEffect(() => {
    if (step === 5) {
      rocketY.value = 28;
      rocketScale.value = 0.8;
      rocketOpacity.value = 0;
      rocketOpacity.value = withTiming(1, { duration: 180 });
      rocketScale.value = withSpring(1, { damping: 12, stiffness: 180 });
      rocketY.value = withSequence(
        withTiming(-10, { duration: 360 }),
        withDelay(40, withSpring(0, { damping: 14, stiffness: 160 }))
      );
    }
  }, [step, rocketOpacity, rocketScale, rocketY]);

  const rocketAnimatedStyle = useAnimatedStyle(() => ({
    opacity: rocketOpacity.value,
    transform: [{ translateY: rocketY.value }, { scale: rocketScale.value }],
  }));

  // Debounced live artist search via NewPipeService (guarded for Expo Go)
  useEffect(() => {
    const q = artistQuery.trim();
    if (q.length < 2) {
      setSearchedArtists([]);
      setIsSearchingArtists(false);
      return;
    }

    let cancelled = false;
    setIsSearchingArtists(true);
    const timer = setTimeout(async () => {
      try {
        const results = await VibeAudio.searchTracks(`${q} artist`, false);
        if (cancelled) return;
        const unique = new Set<string>();
        for (const r of results) {
          const a = (r.artist || '').trim();
          if (a && a.toLowerCase() !== 'unknown artist') {
            unique.add(a);
          }
          if (unique.size >= 8) break;
        }
        setSearchedArtists(Array.from(unique));
      } catch {
        if (!cancelled) setSearchedArtists([]);
      } finally {
        if (!cancelled) setIsSearchingArtists(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [artistQuery]);

  const suggestedArtists = useMemo(() => {
    const langs = selectedLanguages.length > 0 ? selectedLanguages : ['English', 'Hindi', 'Japanese'];
    const pool = new Set<string>(selectedArtists);
    for (const lang of langs) {
      for (const artist of ARTISTS_BY_LANGUAGE[lang] || []) {
        pool.add(artist);
      }
    }
    return Array.from(pool);
  }, [selectedLanguages, selectedArtists]);

  const displayedArtists = artistQuery.trim().length >= 2 && searchedArtists.length > 0
    ? searchedArtists
    : suggestedArtists;

  const toggleItem = (list: string[], setList: React.Dispatch<React.SetStateAction<string[]>>, item: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setList((prev) => (prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]));
  };

  const goToStep = (nextStep: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setStep(nextStep);
  };

  const persistAndFinish = async () => {
    if (isFinishing) return;
    setIsFinishing(true);
    try {
      await updateAppProfile({
        hasCompletedOnboarding: true,
        displayName: displayName.trim(),
        preferredLanguages: selectedLanguages,
        preferredArtists: selectedArtists,
        preferredGenres: selectedGenres,
      });
      await seedPreferenceWeights(selectedArtists, selectedGenres);
    } catch (e) {
      console.warn('Failed to save onboarding profile', e);
    } finally {
      setIsFinishing(false);
      onComplete();
    }
  };

  const handleGooglePress = async () => {
    if (!onGoogleSignIn || isSigningIn) return;
    setIsSigningIn(true);
    try {
      await updateAppProfile({
        displayName: displayName.trim(),
        preferredLanguages: selectedLanguages,
        preferredArtists: selectedArtists,
        preferredGenres: selectedGenres,
      });
      await seedPreferenceWeights(selectedArtists, selectedGenres);
      await onGoogleSignIn();
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { paddingHorizontal: s(20) }]}>
      {/* Progress Dots */}
      <View style={styles.progressRow}>
        {[1, 2, 3, 4, 5].map((dot) => (
          <View
            key={dot}
            style={[
              styles.progressDot,
              dot === step && styles.progressDotActive,
              dot < step && styles.progressDotDone,
            ]}
          />
        ))}
      </View>

      {/* Step Content (150ms crisp transitions) */}
      <View style={styles.body}>
        {step === 1 && (
          <Animated.View
            key="step-1"
            entering={FadeInRight.duration(150)}
            exiting={FadeOutLeft.duration(150)}
            style={styles.stepPane}
          >
            <View style={styles.topContent}>
              <View style={styles.badge}>
                <VibeLogo size={15} />
                <Text style={styles.badgeText}>WELCOME TO VIBE</Text>
              </View>
              <Text style={styles.headline}>What should we call you?</Text>
              <Text style={styles.subtext}>
                Your music stays 100% on your device. No account needed.
              </Text>

              <TextInput
                style={styles.nameInput}
                placeholder="First name (optional)"
                placeholderTextColor={Colors.textMuted}
                value={displayName}
                onChangeText={setDisplayName}
                autoFocus
                returnKeyType="done"
                onSubmitEditing={() => goToStep(2)}
              />
            </View>

            <View style={styles.footer}>
              <TouchableOpacity
                onPress={() => goToStep(2)}
                style={styles.primaryBtn}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryBtnText}>Continue</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setDisplayName('');
                  goToStep(2);
                }}
                style={styles.skipBtn}
              >
                <Text style={styles.skipText}>Skip</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        )}

        {step === 2 && (
          <Animated.View
            key="step-2"
            entering={FadeInRight.duration(150)}
            exiting={FadeOutLeft.duration(150)}
            style={styles.stepPane}
          >
            <View style={styles.topContent}>
              <Text style={styles.headline}>Pick your languages</Text>
              <Text style={styles.subtext}>
                Shapes your initial artist picks and recommendations.
              </Text>

              <View style={styles.chipGrid}>
                {LANGUAGES.map((lang) => {
                  const selected = selectedLanguages.includes(lang);
                  return (
                    <TouchableOpacity
                      key={lang}
                      onPress={() => toggleItem(selectedLanguages, setSelectedLanguages, lang)}
                      style={[styles.chip, selected && styles.chipSelected]}
                      activeOpacity={0.8}
                    >
                      {selected && <Check size={14} color={Colors.canvas} />}
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                        {lang}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.footer}>
              <TouchableOpacity
                onPress={() => goToStep(3)}
                style={styles.primaryBtn}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryBtnText}>Continue</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => goToStep(3)} style={styles.skipBtn}>
                <Text style={styles.skipText}>Skip</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        )}

        {step === 3 && (
          <Animated.View
            key="step-3"
            entering={FadeInRight.duration(150)}
            exiting={FadeOutLeft.duration(150)}
            style={styles.stepPane}
          >
            <View style={styles.topContent}>
              <Text style={styles.headline}>Pick a few artists</Text>
              <Text style={styles.subtext}>
                Tap artists you enjoy to tune your local crate.
              </Text>

              <View style={styles.searchBox}>
                <Search size={16} color={Colors.textMuted} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search any artist..."
                  placeholderTextColor={Colors.textMuted}
                  value={artistQuery}
                  onChangeText={setArtistQuery}
                />
                {isSearchingArtists && <ActivityIndicator size="small" color={Colors.mauve} />}
              </View>

              <ScrollView
                style={styles.artistScroll}
                contentContainerStyle={styles.artistGrid}
                showsVerticalScrollIndicator={false}
              >
                {displayedArtists.map((artist) => {
                  const selected = selectedArtists.includes(artist);
                  const initial = artist.charAt(0).toUpperCase();
                  return (
                    <TouchableOpacity
                      key={artist}
                      onPress={() => toggleItem(selectedArtists, setSelectedArtists, artist)}
                      style={[styles.artistTile, { width: artistTileWidth }, selected && styles.artistTileSelected]}
                      activeOpacity={0.8}
                    >
                      <View style={[styles.artistAvatar, selected && styles.artistAvatarSelected]}>
                        <Text style={[styles.artistInitial, selected && { color: Colors.canvas }]}>
                          {initial}
                        </Text>
                      </View>
                      <Text
                        style={[styles.artistName, selected && { color: Colors.mauve }]}
                        numberOfLines={2}
                      >
                        {artist}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            <View style={styles.footer}>
              <TouchableOpacity
                onPress={() => goToStep(4)}
                style={styles.primaryBtn}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryBtnText}>
                  Continue{selectedArtists.length > 0 ? ` (${selectedArtists.length})` : ''}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => goToStep(4)} style={styles.skipBtn}>
                <Text style={styles.skipText}>Skip</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        )}

        {step === 4 && (
          <Animated.View
            key="step-4"
            entering={FadeInRight.duration(150)}
            exiting={FadeOutLeft.duration(150)}
            style={styles.stepPane}
          >
            <View style={styles.topContent}>
              <Text style={styles.headline}>Music styles you gravitate to</Text>
              <Text style={styles.subtext}>
                Optional — helps Vibe seed your discovery deck.
              </Text>

              <View style={styles.chipGrid}>
                {GENRES.map((genre) => {
                  const selected = selectedGenres.includes(genre);
                  return (
                    <TouchableOpacity
                      key={genre}
                      onPress={() => toggleItem(selectedGenres, setSelectedGenres, genre)}
                      style={[styles.chip, selected && styles.chipSelected]}
                      activeOpacity={0.8}
                    >
                      {selected && <Check size={14} color={Colors.canvas} />}
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                        {genre}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.footer}>
              <TouchableOpacity
                onPress={() => goToStep(5)}
                style={styles.primaryBtn}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryBtnText}>Continue</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => goToStep(5)} style={styles.skipBtn}>
                <Text style={styles.skipText}>Skip if you think good music is good music</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        )}

        {step === 5 && (
          <Animated.View
            key="step-5"
            entering={FadeInRight.duration(150)}
            style={styles.stepPane}
          >
            <View style={styles.centerDoneContent}>
              <Animated.View style={[styles.rocketCircle, rocketAnimatedStyle]}>
                <Rocket size={40} color={Colors.mauve} />
              </Animated.View>
              <Text style={[styles.doneHeadline, { fontSize: fs(28) }]}>You're All Set</Text>
              <Text style={[styles.doneSubtext, { fontSize: fs(14.5) }]}>
                {displayName.trim()
                  ? `Welcome, ${displayName.trim()}. Your offline-first music library is ready.`
                  : 'Your offline-first music library is ready.'}
              </Text>
            </View>

            <View style={styles.footer}>
              <TouchableOpacity
                onPress={persistAndFinish}
                style={styles.letsGoBtn}
                disabled={isFinishing}
                activeOpacity={0.85}
              >
                {isFinishing ? (
                  <ActivityIndicator size="small" color={Colors.canvas} />
                ) : (
                  <Text style={styles.letsGoText}>Let's Go</Text>
                )}
              </TouchableOpacity>

              <View style={styles.cloudFooter}>
                <TouchableOpacity
                  onPress={handleGooglePress}
                  disabled={isSigningIn || !onGoogleSignIn}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}
                >
                  {isSigningIn ? (
                    <ActivityIndicator size="small" color={Colors.mauve} />
                  ) : (
                    <Text style={styles.googleLinkText}>
                      Sign in with Google to enable cloud sync
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </Animated.View>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.canvas,
    paddingHorizontal: 22,
  },
  progressRow: {
    flexDirection: 'row',
    gap: 6,
    paddingTop: 12,
    paddingBottom: 18,
  },
  progressDot: {
    flex: 1,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: Colors.surfacePill,
  },
  progressDotActive: {
    backgroundColor: Colors.mauve,
  },
  progressDotDone: {
    backgroundColor: 'rgba(203, 166, 247, 0.45)',
  },
  body: {
    flex: 1,
  },
  stepPane: {
    flex: 1,
    justifyContent: 'space-between',
  },
  topContent: {
    flex: 1,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 11,
    marginBottom: 16,
  },
  badgeText: {
    color: Colors.mauve,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  headline: {
    ...Typography.heroTitle,
    fontSize: 28,
    marginBottom: 8,
  },
  subtext: {
    ...Typography.body,
    color: Colors.textSecondary,
    lineHeight: 20,
    marginBottom: 22,
  },
  nameInput: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '500',
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  chipSelected: {
    backgroundColor: Colors.mauve,
    borderColor: Colors.mauve,
  },
  chipText: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  chipTextSelected: {
    color: Colors.canvas,
    fontWeight: '700',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  searchInput: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: 14.5,
  },
  artistScroll: {
    flex: 1,
  },
  artistGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingBottom: 16,
  },
  artistTile: {
    width: '31%',
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 8,
  },
  artistTileSelected: {
    borderColor: Colors.mauve,
    backgroundColor: 'rgba(203, 166, 247, 0.12)',
  },
  artistAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.surfaceElevated,
    justifyContent: 'center',
    alignItems: 'center',
  },
  artistAvatarSelected: {
    backgroundColor: Colors.mauve,
  },
  artistInitial: {
    color: Colors.textPrimary,
    fontSize: 17,
    fontWeight: '800',
  },
  artistName: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  centerDoneContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  rocketCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 22,
  },
  doneHeadline: {
    ...Typography.heroTitle,
    fontSize: 30,
    textAlign: 'center',
    marginBottom: 10,
  },
  doneSubtext: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 21,
  },
  footer: {
    paddingTop: 12,
    paddingBottom: 14,
    gap: 10,
  },
  primaryBtn: {
    backgroundColor: Colors.mauve,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: Colors.canvas,
    fontSize: 15.5,
    fontWeight: '800',
  },
  letsGoBtn: {
    backgroundColor: Colors.mauve,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
  },
  letsGoText: {
    color: Colors.canvas,
    fontSize: 16.5,
    fontWeight: '800',
  },
  skipBtn: {
    paddingVertical: 8,
    alignItems: 'center',
  },
  skipText: {
    color: Colors.textMuted,
    fontSize: 13.5,
    fontWeight: '500',
  },
  cloudFooter: {
    alignItems: 'center',
    marginTop: 8,
    paddingVertical: 4,
  },
  googleLinkText: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
    textDecorationLine: 'underline',
    textAlign: 'center',
  },
});
