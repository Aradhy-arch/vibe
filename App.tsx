import React, { useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Modal,
  PermissionsAndroid,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  Home as HomeIcon,
  Library as LibraryIcon,
  RotateCcw,
  Search as SearchIcon,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';

import { MiniPlayerPill } from './src/components/MiniPlayerPill';
import { NowPlayingSheet } from './src/components/NowPlayingSheet';
import { Toast } from './src/components/Toast';
import { PlayerProvider, usePlayer } from './src/context/PlayerContext';
import { HomeScreen } from './src/screens/HomeScreen';
import { LibraryScreen } from './src/screens/LibraryScreen';
import { PlaylistDetailScreen } from './src/screens/PlaylistDetailScreen';
import { SearchScreen } from './src/screens/SearchScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { Colors } from './src/theme/catppuccin';
import { Playlist } from './src/types';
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
  } = usePlayer();
  const [activeTab, setActiveTab] = useState<PrimaryTab>('home');
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [selectedPlaylist, setSelectedPlaylist] = useState<Playlist | null>(null);
  const lastBackPressRef = useRef<number>(0);

  const insets = useSafeAreaInsets();
  const bottomInset = insets.bottom > 0 ? insets.bottom : 8;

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
    if (activeTab !== tab) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setActiveTab(tab);
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.contentView}>
          {activeTab === 'home' ? (
            <HomeScreen
              onOpenSettings={() => setIsSettingsOpen(true)}
              onOpenSearch={() => handleTabSwitch('search')}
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
        colors={['rgba(17, 17, 27, 0)', 'rgba(17, 17, 27, 0.92)', Colors.canvas]}
        style={[styles.bottomFadeGradient, { height: bottomInset + 110 }]}
        pointerEvents="none"
      />

      {/* Persistent Docked Mini-Player */}
      <MiniPlayerPill />

      {/* Spotify-Style Sleek 3-Tab Bottom Navigation Bar */}
      <View style={[styles.bottomBar, { paddingBottom: bottomInset }]}>
        <TouchableOpacity
          onPress={() => handleTabSwitch('home')}
          style={styles.tabItem}
          activeOpacity={0.75}
        >
          <View style={[styles.tabIconWrap, activeTab === 'home' && styles.tabIconWrapActive]}>
            <HomeIcon
              size={21}
              color={activeTab === 'home' ? Colors.mauve : Colors.textSecondary}
              strokeWidth={activeTab === 'home' ? 2.4 : 1.9}
            />
          </View>
          <Text style={[styles.tabLabel, activeTab === 'home' && styles.tabLabelActive]}>
            Home
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => handleTabSwitch('search')}
          style={styles.tabItem}
          activeOpacity={0.75}
        >
          <View style={[styles.tabIconWrap, activeTab === 'search' && styles.tabIconWrapActive]}>
            <SearchIcon
              size={21}
              color={activeTab === 'search' ? Colors.mauve : Colors.textSecondary}
              strokeWidth={activeTab === 'search' ? 2.4 : 1.9}
            />
          </View>
          <Text style={[styles.tabLabel, activeTab === 'search' && styles.tabLabelActive]}>
            Search
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => handleTabSwitch('library')}
          style={styles.tabItem}
          activeOpacity={0.75}
        >
          <View style={[styles.tabIconWrap, activeTab === 'library' && styles.tabIconWrapActive]}>
            <LibraryIcon
              size={21}
              color={activeTab === 'library' ? Colors.mauve : Colors.textSecondary}
              strokeWidth={activeTab === 'library' ? 2.4 : 1.9}
            />
          </View>
          <Text style={[styles.tabLabel, activeTab === 'library' && styles.tabLabelActive]}>
            Library
          </Text>
        </TouchableOpacity>
      </View>

      {/* Expandable Now Playing Fullscreen Sheet */}
      <NowPlayingSheet />

      {/* Tactile Toast */}
      <AppToast />

      {/* Settings Modal */}
      <Modal
        visible={isSettingsOpen}
        animationType="slide"
        onRequestClose={() => setIsSettingsOpen(false)}
      >
        <SettingsScreen onBack={() => setIsSettingsOpen(false)} />
      </Modal>

      {/* Playlist Detail Modal */}
      {selectedPlaylist && (
        <Modal
          visible={!!selectedPlaylist}
          animationType="slide"
          onRequestClose={() => setSelectedPlaylist(null)}
        >
          <PlaylistDetailScreen
            playlist={selectedPlaylist}
            onBack={() => setSelectedPlaylist(null)}
          />
        </Modal>
      )}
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
    paddingTop: 8,
    backgroundColor: Colors.surfaceGlass,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  tabIconWrap: {
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderRadius: 16,
  },
  tabIconWrapActive: {
    backgroundColor: 'rgba(203, 166, 247, 0.14)',
  },
  tabLabel: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '500',
    marginTop: 2,
  },
  tabLabelActive: {
    color: Colors.mauve,
    fontWeight: '700',
  },
});
