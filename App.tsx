import React, { useEffect, useState } from 'react';
import {
  Modal,
  PermissionsAndroid,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertTriangle, Home as HomeIcon, Library as LibraryIcon, RotateCcw } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';

import { MiniPlayerPill } from './src/components/MiniPlayerPill';
import { NowPlayingSheet } from './src/components/NowPlayingSheet';
import { Toast } from './src/components/Toast';
import { TopSearchBar } from './src/components/TopSearchBar';
import { PlayerProvider, usePlayer } from './src/context/PlayerContext';
import { HomeScreen } from './src/screens/HomeScreen';
import { LibraryScreen } from './src/screens/LibraryScreen';
import { PlaylistDetailScreen } from './src/screens/PlaylistDetailScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { Colors } from './src/theme/catppuccin';
import { Playlist } from './src/types';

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
    const message =
      error instanceof Error ? error.message : 'An unexpected rendering error occurred.';
    return { hasError: true, errorMessage: message };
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
            <Text style={styles.errorBody} numberOfLines={4}>
              {this.state.errorMessage || 'A screen encountered an unexpected error.'}
            </Text>
            <TouchableOpacity
              onPress={() => this.setState({ hasError: false, errorMessage: '' })}
              style={styles.recoverBtn}
              activeOpacity={0.8}
            >
              <RotateCcw size={16} color={Colors.canvas} />
              <Text style={styles.recoverBtnText}>Recover App</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }
    return this.props.children;
  }
}

type PrimaryTab = 'home' | 'library';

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
  const [activeTab, setActiveTab] = useState<PrimaryTab>('home');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [selectedPlaylist, setSelectedPlaylist] = useState<Playlist | null>(null);

  const insets = useSafeAreaInsets();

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
        {/* Shared Top Bar: Pill Search strictly "Search..." + Gear Settings Icon */}
        <TopSearchBar
          onSearchChange={setSearchQuery}
          onOpenSettings={() => setIsSettingsOpen(true)}
          isSearching={searchQuery.length > 0}
        />

        {/* Primary View (Home or Library) */}
        <View style={styles.contentView}>
          {activeTab === 'home' ? (
            <HomeScreen searchQuery={searchQuery} />
          ) : (
            <LibraryScreen onOpenPlaylist={(pl) => setSelectedPlaylist(pl)} />
          )}
        </View>
      </SafeAreaView>

      {/* Floating Bottom Navigation Switcher */}
      {searchQuery.length === 0 && (
        <View style={[styles.bottomSwitcherContainer, { bottom: insets.bottom > 0 ? insets.bottom : 8 }]}>
          <View style={styles.bottomSwitcherPill}>
            <TouchableOpacity
              onPress={() => handleTabSwitch('home')}
              style={[
                styles.tabButton,
                activeTab === 'home' && styles.tabButtonActive,
              ]}
              activeOpacity={0.8}
            >
              <HomeIcon
                size={18}
                color={activeTab === 'home' ? Colors.mauve : Colors.textMuted}
              />
              <Text
                style={[
                  styles.tabLabel,
                  activeTab === 'home' && styles.tabLabelActive,
                ]}
              >
                Home
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => handleTabSwitch('library')}
              style={[
                styles.tabButton,
                activeTab === 'library' && styles.tabButtonActive,
              ]}
              activeOpacity={0.8}
            >
              <LibraryIcon
                size={18}
                color={activeTab === 'library' ? Colors.mauve : Colors.textMuted}
              />
              <Text
                style={[
                  styles.tabLabel,
                  activeTab === 'library' && styles.tabLabelActive,
                ]}
              >
                Library
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Persistent Mini-Player Pill */}
      <MiniPlayerPill />

      {/* Expandable Now Playing Bottom Sheet */}
      <NowPlayingSheet />

      {/* Tactile Mauve/Peach Toast */}
      <AppToast />

      {/* Settings Modal */}
      <Modal
        visible={isSettingsOpen}
        animationType="slide"
        onRequestClose={() => setIsSettingsOpen(false)}
      >
        <SettingsScreen onBack={() => setIsSettingsOpen(false)} />
      </Modal>

      {/* Playlist Detail Screen Modal */}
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
    borderRadius: 20,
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
  bottomSwitcherContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 900,
  },
  bottomSwitcherPill: {
    flexDirection: 'row',
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 30,
    padding: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 8,
  },
  tabButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 24,
  },
  tabButtonActive: {
    backgroundColor: 'rgba(203, 166, 247, 0.15)',
  },
  tabLabel: {
    color: Colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  tabLabelActive: {
    color: Colors.mauve,
    fontWeight: '700',
  },
});
