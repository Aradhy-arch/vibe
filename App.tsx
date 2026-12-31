import React, { useEffect, useRef, useState } from 'react';
import {
  AppState,
  BackHandler,
  Modal,
  PermissionsAndroid,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  DownloadCloud,
  Home as HomeIcon,
  Library as LibraryIcon,
  RotateCcw,
  Search as SearchIcon,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import * as Linking from 'expo-linking';
import * as VibeAudio from './modules/vibe-audio';

import { ApkUpdateModal } from './src/components/ApkUpdateModal';
import { NewYearOverlay } from './src/components/NewYearOverlay';
import { CloudConflictModal } from './src/components/CloudConflictModal';
import { MiniPlayerPill } from './src/components/MiniPlayerPill';
import { NowPlayingSheet } from './src/components/NowPlayingSheet';
import { Toast } from './src/components/Toast';
import { PlayerProvider, usePlayer } from './src/context/PlayerContext';
import { getAppProfile, updateAppProfile } from './src/db/database';
import { useAppTheme } from './src/hooks/useAppTheme';
import { useResponsive } from './src/hooks/useResponsive';
import { HomeScreen } from './src/screens/HomeScreen';
import { LibraryScreen } from './src/screens/LibraryScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { PlaylistDetailScreen } from './src/screens/PlaylistDetailScreen';
import { SearchScreen } from './src/screens/SearchScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import {
  ApkUpdateInfo,
  checkForApkUpdate,
  dismissApkVersion,
} from './src/services/apkUpdateService';
import {
  CloudBackupSnapshot,
  inspectCloudSignInConflict,
  mergeLocalAndCloudBackups,
  pushLocalBackupToCloud,
  replaceLocalWithCloudBackup,
  runAutoCloudSyncIfDue,
  signInWithGoogleCustomTab,
  signOutFromCloud,
} from './src/services/cloudSyncService';
import {
  checkForSilentOtaUpdateIfDue,
  reloadAppliedOtaUpdate,
} from './src/services/otaUpdateService';
import { supabase } from './src/services/supabaseClient';
import {
  importResolvedVibePayload,
  importVibeFromIncomingUri,
} from './src/services/vibePlaylistService';
import { Colors } from './src/theme/catppuccin';
import {
  DOWNLOADS_PLAYLIST_ID,
  LIKED_SONGS_PLAYLIST_ID,
  Playlist,
} from './src/types';
import { toFriendlyErrorMessage } from './src/utils/errorMessages';

export type PrimaryTab = 'home' | 'search' | 'library';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class VibeErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: toFriendlyErrorMessage(
        error,
        'Something hiccuped while loading this view.'
      ),
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.warn('Vibe UI caught error:', error, info?.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.errorContainer}>
          <View style={styles.errorCard}>
            <View style={styles.errorIconWrap}>
              <AlertTriangle size={28} color={Colors.peach} />
            </View>
            <Text style={styles.errorTitle}>Something hiccuped</Text>
            <Text style={styles.errorBody} numberOfLines={3}>
              {this.state.errorMessage || 'A screen encountered an unexpected hiccup.'}
            </Text>
            <TouchableOpacity
              onPress={() => this.setState({ hasError: false, errorMessage: '' })}
              style={styles.recoverBtn}
              activeOpacity={0.8}
            >
              <RotateCcw size={16} color={Colors.canvas} />
              <Text style={styles.recoverBtnText}>Reload View</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }
    return this.props.children;
  }
}

const AppToast: React.FC = () => {
  const { activeToast, hideToast } = usePlayer();
  if (!activeToast) return null;
  return (
    <Toast
      message={activeToast.message}
      actionLabel={activeToast.actionLabel}
      onAction={activeToast.onAction}
      onDismiss={hideToast}
    />
  );
};

const MainNavigator: React.FC = () => {
  const {
    isNowPlayingExpanded,
    setIsNowPlayingExpanded,
    showToast,
    refreshPlaylists,
  } = usePlayer();
  const [activeTab, setActiveTab] = useState<PrimaryTab>('home');
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [apkUpdateInfo, setApkUpdateInfo] = useState<ApkUpdateInfo | null>(null);
  const [isOtaReadyModalOpen, setIsOtaReadyModalOpen] = useState<boolean>(false);
  const [selectedPlaylist, setSelectedPlaylist] = useState<Playlist | null>(null);
  const [isCheckingOnboarding, setIsCheckingOnboarding] = useState<boolean>(true);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean>(true);
  const [onboardingConflict, setOnboardingConflict] = useState<{
    userId: string;
    local: CloudBackupSnapshot;
    cloud: CloudBackupSnapshot;
  } | null>(null);
  const lastBackPressRef = useRef<number>(0);

  const insets = useSafeAreaInsets();
  const bottomInset = insets.bottom > 0 ? insets.bottom : 8;
  const { colors, isNewYear } = useAppTheme();
  const { s, fs } = useResponsive();

  useEffect(() => {
    getAppProfile()
      .then((profile) => {
        setHasCompletedOnboarding(profile.hasCompletedOnboarding);
      })
      .catch(() => {
        setHasCompletedOnboarding(true);
      })
      .finally(() => {
        setIsCheckingOnboarding(false);
      });
  }, []);

  // Keep Supabase token refresh alive on foreground and run background auto-checks
  useEffect(() => {
    const triggerAutoSync = () => {
      runAutoCloudSyncIfDue()
        .then((didSync) => {
          if (didSync) {
            refreshPlaylists().catch(() => {});
          }
        })
        .catch(() => {});
    };

    const triggerSilentOtaCheck = () => {
      checkForSilentOtaUpdateIfDue()
        .then((ready) => {
          if (ready) {
            setIsOtaReadyModalOpen(true);
          }
        })
        .catch(() => {});
    };

    if (supabase) {
      supabase.auth.startAutoRefresh();
    }
    const launchTimer = setTimeout(() => {
      triggerAutoSync();
      triggerSilentOtaCheck();
    }, 1500);

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        if (supabase) supabase.auth.startAutoRefresh();
        triggerAutoSync();
        triggerSilentOtaCheck();
        checkForApkUpdate()
          .then((info) => {
            if (info) setApkUpdateInfo(info);
          })
          .catch(() => {});
      } else {
        if (supabase) supabase.auth.stopAutoRefresh();
      }
    });

    const apkTimer = setTimeout(() => {
      checkForApkUpdate()
        .then((info) => {
          if (info) setApkUpdateInfo(info);
        })
        .catch(() => {});
    }, 2500);

    return () => {
      clearTimeout(launchTimer);
      clearTimeout(apkTimer);
      sub.remove();
      if (supabase) {
        supabase.auth.stopAutoRefresh();
      }
    };
  }, [refreshPlaylists]);

  // Handle cold & warm incoming .vibe files from WhatsApp / Files / Share Sheet
  const lastHandledIncomingRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  useEffect(() => {
    const isDuplicateIncoming = (key: string): boolean => {
      if (!key) return false;
      const now = Date.now();
      if (lastHandledIncomingRef.current.key === key && now - lastHandledIncomingRef.current.at < 3500) {
        return true;
      }
      lastHandledIncomingRef.current = { key, at: now };
      return false;
    };

    const applyImportedResult = async (
      res: { playlist: Playlist; addedCount: number } | null | undefined,
      wasExplicitShareOrFile?: boolean
    ) => {
      if (!res) {
        if (wasExplicitShareOrFile) {
          showToast('This file is not a valid .vibe playlist');
        }
        return;
      }
      await refreshPlaylists();
      setActiveTab('library');
      setSelectedPlaylist(res.playlist);
      showToast(`Imported "${res.playlist.name}" (${res.addedCount} tracks)`);
    };

    const handleIncomingUrl = async (url: string | null | undefined) => {
      if (!url) return;
      const lower = url.toLowerCase();
      if (!lower.startsWith('content://') && !lower.startsWith('file://')) return;
      if (isDuplicateIncoming(url)) return;
      try {
        const res = await importVibeFromIncomingUri(url);
        await applyImportedResult(res, true);
      } catch (e) {
        console.warn('Incoming .vibe import failed', e);
      }
    };

    Linking.getInitialURL().then(handleIncomingUrl).catch(() => {});
    VibeAudio.consumePendingShareIntent()
      .then(async (payload) => {
        if (!payload) return;
        const key = payload.uri || payload.fileName || 'pending';
        if (isDuplicateIncoming(key)) return;
        const res = await importResolvedVibePayload(payload);
        await applyImportedResult(res, true);
      })
      .catch(() => {});

    const urlSub = Linking.addEventListener('url', (event) => {
      handleIncomingUrl(event.url);
    });
    const shareSub = VibeAudio.addIncomingShareListener(async (payload) => {
      const key = payload.uri || payload.fileName || 'share';
      if (isDuplicateIncoming(key)) return;
      try {
        const res = await importResolvedVibePayload(payload);
        await applyImportedResult(res, true);
      } catch (e) {
        console.warn('Incoming share .vibe import failed', e);
      }
    });
    return () => {
      urlSub.remove();
      shareSub.remove();
    };
  }, [refreshPlaylists, showToast]);

  const handleOnboardingGoogleSignIn = async () => {
    try {
      const { userId } = await signInWithGoogleCustomTab();
      const resolution = await inspectCloudSignInConflict(userId);
      if (resolution.status === 'restore_cloud') {
        await replaceLocalWithCloudBackup(userId, resolution.cloud);
        await refreshPlaylists();
        setHasCompletedOnboarding(true);
        showToast('Cloud backup restored');
      } else if (resolution.status === 'upload_local' || resolution.status === 'empty') {
        await updateAppProfile({ hasCompletedOnboarding: true });
        await pushLocalBackupToCloud(userId);
        setHasCompletedOnboarding(true);
        showToast('Signed in & backed up to Cloud Save');
      } else if (resolution.status === 'conflict') {
        setOnboardingConflict({ userId, local: resolution.local, cloud: resolution.cloud });
      }
    } catch (e: any) {
      showToast(toFriendlyErrorMessage(e, 'Sign-in cancelled'));
    }
  };

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isNowPlayingExpanded) {
        setIsNowPlayingExpanded(false);
        return true;
      }
      if (isSettingsOpen) {
        setIsSettingsOpen(false);
        return true;
      }
      if (selectedPlaylist) {
        setSelectedPlaylist(null);
        return true;
      }
      if (activeTab !== 'home') {
        setActiveTab('home');
        return true;
      }

      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        BackHandler.exitApp();
        return true;
      }
      lastBackPressRef.current = now;
      showToast('Press back again to exit');
      return true;
    });

    return () => sub.remove();
  }, [
    activeTab,
    isNowPlayingExpanded,
    isSettingsOpen,
    selectedPlaylist,
    setIsNowPlayingExpanded,
    showToast,
  ]);

  useEffect(() => {
    if (Platform.OS === 'android' && Platform.Version >= 33) {
      const timer = setTimeout(() => {
        PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
          .then((granted) => {
            if (!granted) {
              return PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
            }
          })
          .catch(() => {});
      }, 600);
      return () => clearTimeout(timer);
    }
  }, []);

  const handleTabSwitch = (tab: PrimaryTab) => {
    setSelectedPlaylist(null);
    if (activeTab !== tab) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setActiveTab(tab);
    }
  };

  if (isCheckingOnboarding) {
    return <View style={styles.container} />;
  }

  if (!hasCompletedOnboarding) {
    return (
      <View style={styles.container}>
        <StatusBar style="light" />
        <OnboardingScreen
          onComplete={() => setHasCompletedOnboarding(true)}
          onGoogleSignIn={handleOnboardingGoogleSignIn}
        />
        <CloudConflictModal
          visible={!!onboardingConflict}
          localSnapshot={onboardingConflict?.local || null}
          cloudSnapshot={onboardingConflict?.cloud || null}
          onMerge={async (chosenName) => {
            if (!onboardingConflict) return;
            await mergeLocalAndCloudBackups(
              onboardingConflict.userId,
              onboardingConflict.local,
              onboardingConflict.cloud,
              chosenName
            );
            await refreshPlaylists();
            setOnboardingConflict(null);
            setHasCompletedOnboarding(true);
            showToast('Profiles merged & synced');
          }}
          onUseCloudOnly={async () => {
            if (!onboardingConflict) return;
            await replaceLocalWithCloudBackup(onboardingConflict.userId, onboardingConflict.cloud);
            await refreshPlaylists();
            setOnboardingConflict(null);
            setHasCompletedOnboarding(true);
            showToast('Cloud backup restored');
          }}
          onCancel={() => {
            signOutFromCloud().catch(() => {});
            setOnboardingConflict(null);
          }}
        />
        <AppToast />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.canvas }]}>
      <StatusBar style="light" />

      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.contentView}>
          {selectedPlaylist ? (
            <PlaylistDetailScreen
              playlist={selectedPlaylist}
              onBack={() => setSelectedPlaylist(null)}
            />
          ) : activeTab === 'home' ? (
            <HomeScreen
              onOpenSettings={() => setIsSettingsOpen(true)}
              onOpenSearch={() => handleTabSwitch('search')}
              onOpenLikedSongs={() =>
                setSelectedPlaylist({
                  id: LIKED_SONGS_PLAYLIST_ID,
                  name: 'Liked Songs',
                  createdAt: 0,
                })
              }
              onOpenDownloads={() =>
                setSelectedPlaylist({
                  id: DOWNLOADS_PLAYLIST_ID,
                  name: 'Downloads',
                  createdAt: 0,
                })
              }
            />
          ) : activeTab === 'search' ? (
            <SearchScreen />
          ) : (
            <LibraryScreen
              onOpenPlaylist={(pl) => setSelectedPlaylist(pl)}
              onOpenSettings={() => setIsSettingsOpen(true)}
            />
          )}
        </View>
      </SafeAreaView>

      {/* Atmospheric Bottom Gradient Backdrop */}
      <LinearGradient
        colors={['rgba(17, 17, 27, 0)', 'rgba(17, 17, 27, 0.92)', colors.canvas]}
        style={[styles.bottomFadeGradient, { height: bottomInset + 96 }]}
        pointerEvents="none"
      />

      {/* Lightweight New Year 2027 Bokeh & Sparkle Overlay */}
      <NewYearOverlay />

      {/* Persistent Docked Mini-Player */}
      <MiniPlayerPill />

      {/* Sleek Compact 3-Tab Bottom Navigation Bar */}
      <View
        style={[
          styles.bottomBar,
          {
            paddingBottom: Math.max(bottomInset - 2, 4),
            backgroundColor: colors.surfaceGlass,
            borderTopColor: colors.borderSubtle,
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => handleTabSwitch('home')}
          style={[
            styles.tabItem,
            { marginHorizontal: s(10) },
            activeTab === 'home' &&
              !selectedPlaylist && {
                backgroundColor: isNewYear ? 'rgba(203, 166, 247, 0.16)' : 'rgba(203, 166, 247, 0.14)',
              },
          ]}
          activeOpacity={0.75}
        >
          <View style={styles.tabIconWrap}>
            <HomeIcon
              size={s(19)}
              color={
                activeTab === 'home' && !selectedPlaylist ? colors.mauve : colors.textSecondary
              }
              strokeWidth={activeTab === 'home' && !selectedPlaylist ? 2.4 : 1.9}
            />
          </View>
          <Text
            style={[
              styles.tabLabel,
              { color: colors.textSecondary, fontSize: fs(10.5) },
              activeTab === 'home' &&
                !selectedPlaylist && {
                  color: colors.mauve,
                  fontWeight: '700',
                },
            ]}
          >
            Home
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => handleTabSwitch('search')}
          style={[
            styles.tabItem,
            { marginHorizontal: s(10) },
            activeTab === 'search' &&
              !selectedPlaylist && {
                backgroundColor: isNewYear ? 'rgba(203, 166, 247, 0.16)' : 'rgba(203, 166, 247, 0.14)',
              },
          ]}
          activeOpacity={0.75}
        >
          <View style={styles.tabIconWrap}>
            <SearchIcon
              size={s(19)}
              color={
                activeTab === 'search' && !selectedPlaylist ? colors.mauve : colors.textSecondary
              }
              strokeWidth={activeTab === 'search' && !selectedPlaylist ? 2.4 : 1.9}
            />
          </View>
          <Text
            style={[
              styles.tabLabel,
              { color: colors.textSecondary, fontSize: fs(10.5) },
              activeTab === 'search' &&
                !selectedPlaylist && {
                  color: colors.mauve,
                  fontWeight: '700',
                },
            ]}
          >
            Search
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => handleTabSwitch('library')}
          style={[
            styles.tabItem,
            { marginHorizontal: s(10) },
            (activeTab === 'library' || !!selectedPlaylist) && {
              backgroundColor: isNewYear ? 'rgba(203, 166, 247, 0.16)' : 'rgba(203, 166, 247, 0.14)',
            },
          ]}
          activeOpacity={0.75}
        >
          <View style={styles.tabIconWrap}>
            <LibraryIcon
              size={s(19)}
              color={
                activeTab === 'library' || !!selectedPlaylist ? colors.mauve : colors.textSecondary
              }
              strokeWidth={activeTab === 'library' || !!selectedPlaylist ? 2.4 : 1.9}
            />
          </View>
          <Text
            style={[
              styles.tabLabel,
              { color: colors.textSecondary, fontSize: fs(10.5) },
              (activeTab === 'library' || !!selectedPlaylist) && {
                color: colors.mauve,
                fontWeight: '700',
              },
            ]}
          >
            Library
          </Text>
        </TouchableOpacity>
      </View>

      {/* Expandable Now Playing Fullscreen Sheet */}
      <NowPlayingSheet />

      {/* Settings In-Tree Overlay (avoids nested Modals & keeps Toast visible) */}
      {isSettingsOpen && (
        <View style={[styles.settingsOverlay, { backgroundColor: colors.canvas }]}>
          <SettingsScreen onBack={() => setIsSettingsOpen(false)} />
        </View>
      )}

      {/* Tactile Toast (rendered last so it floats above sheets & overlays) */}
      <AppToast />

      {/* OTA-Safe New APK Available Modal */}
      <ApkUpdateModal
        visible={!!apkUpdateInfo}
        updateInfo={apkUpdateInfo}
        onDismiss={() => {
          if (apkUpdateInfo?.latestVersion) {
            dismissApkVersion(`v${apkUpdateInfo.latestVersion}`).catch(() => {});
          }
          setApkUpdateInfo(null);
        }}
        onCopyLink={(url) => {
          Linking.openURL(url).catch(() => {
            showToast(`Update link: ${url}`);
          });
        }}
      />

      {/* Silent Background EAS OTA Update Ready Modal */}
      <Modal
        visible={isOtaReadyModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsOtaReadyModalOpen(false)}
      >
        <TouchableWithoutFeedback onPress={() => setIsOtaReadyModalOpen(false)}>
          <View style={styles.otaModalOverlay}>
            <TouchableWithoutFeedback>
              <View
                style={[
                  styles.otaModalCard,
                  { backgroundColor: colors.surface, borderColor: colors.borderAccent, padding: s(20), borderRadius: s(20) },
                ]}
              >
                <View style={styles.otaIconWrap}>
                  <DownloadCloud size={s(24)} color={colors.mauve} />
                </View>
                <Text style={[styles.otaTitle, { color: colors.textPrimary, fontSize: fs(17.5) }]}>
                  Update Ready
                </Text>
                <Text style={[styles.otaDesc, { color: colors.textSecondary, fontSize: fs(13.5) }]}>
                  A new Vibe update has been downloaded. Restart now to apply the latest improvements.
                </Text>
                <View style={styles.otaBtnRow}>
                  <TouchableOpacity
                    onPress={() => setIsOtaReadyModalOpen(false)}
                    style={[styles.otaLaterBtn, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.otaLaterText, { color: colors.textPrimary, fontSize: fs(13.5) }]}>
                      Later
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                      reloadAppliedOtaUpdate().catch(() => {
                        setIsOtaReadyModalOpen(false);
                        showToast('Could not restart automatically');
                      });
                    }}
                    style={[styles.otaApplyBtn, { backgroundColor: colors.mauve }]}
                    activeOpacity={0.85}
                  >
                    <Text style={[styles.otaApplyText, { color: colors.canvas, fontSize: fs(13.5) }]}>
                      Restart & Apply
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </View>
  );
};

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: Colors.canvas }}>
      <SafeAreaProvider>
        <VibeErrorBoundary>
          <PlayerProvider>
            <MainNavigator />
          </PlayerProvider>
        </VibeErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    backgroundColor: Colors.canvas,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorCard: {
    width: '100%',
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
  },
  errorIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(250, 179, 135, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  errorTitle: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  errorBody: {
    color: Colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 20,
  },
  recoverBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.mauve,
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: 22,
  },
  recoverBtnText: {
    color: Colors.canvas,
    fontSize: 14,
    fontWeight: '700',
  },
  container: {
    flex: 1,
    backgroundColor: Colors.canvas,
  },
  settingsOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 1800,
    backgroundColor: Colors.canvas,
  },
  safeArea: {
    flex: 1,
  },
  contentView: {
    flex: 1,
  },
  bottomFadeGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 850,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 900,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingTop: 4,
    backgroundColor: Colors.surfaceGlass,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 3,
    marginHorizontal: 10,
    borderRadius: 14,
    overflow: 'hidden',
  },
  tabItemActive: {
    backgroundColor: 'rgba(203, 166, 247, 0.14)',
  },
  tabIconWrap: {
    paddingHorizontal: 10,
    paddingVertical: 0,
    borderRadius: 12,
  },
  tabLabel: {
    color: Colors.textSecondary,
    fontSize: 10.5,
    fontWeight: '500',
    marginTop: 1,
  },
  tabLabelActive: {
    color: Colors.mauve,
    fontWeight: '700',
  },
  otaModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  otaModalCard: {
    width: '100%',
    maxWidth: 380,
    borderWidth: 1,
    alignItems: 'center',
  },
  otaIconWrap: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(203, 166, 247, 0.14)',
    borderColor: Colors.borderAccent,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  otaTitle: {
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center',
  },
  otaDesc: {
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  otaBtnRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
  },
  otaLaterBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otaLaterText: {
    fontWeight: '600',
  },
  otaApplyBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otaApplyText: {
    fontWeight: '800',
  },
});
