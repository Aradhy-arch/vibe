import React, { useEffect, useRef } from 'react';
import { ChristmasSnowOverlay } from './components/ChristmasSnowOverlay';
import { CloudConflictModal } from './components/CloudConflictModal';
import { InstallPromptBanner } from './components/InstallPromptBanner';
import { LyricsDrawer } from './components/LyricsDrawer';
import { MobileBottomNav } from './components/MobileNav';
import { NowPlayingSheet } from './components/NowPlayingSheet';
import { OnboardingScreen } from './components/OnboardingScreen';
import { PlayerBar } from './components/PlayerBar';
import { QueueDrawer } from './components/QueueDrawer';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { PlayerProvider, usePlayer } from './context/PlayerContext';
import { ActiveTab } from './types';
import { HomeView } from './views/HomeView';
import { LibraryView } from './views/LibraryView';
import { PlaylistDetailView } from './views/PlaylistDetailView';
import { SearchView } from './views/SearchView';

const AppToast: React.FC = () => {
  const { toastData, hideToast } = usePlayer();
  if (!toastData) return null;
  return (
    <div className="toast-pill" role="status" aria-live="polite">
      <span>{toastData.message}</span>
      {toastData.actionLabel && toastData.onAction && (
        <button
          type="button"
          className="toast-action-btn"
          onClick={() => {
            toastData.onAction?.();
            hideToast();
          }}
        >
          {toastData.actionLabel}
        </button>
      )}
    </div>
  );
};

interface VibeHistoryState {
  __vibeNav: true;
  tab: ActiveTab;
  playlistId: string | null;
  nowPlaying: boolean;
  settings: boolean;
  lyrics: boolean;
  queue: boolean;
}

const AppShell: React.FC = () => {
  const {
    hasCompletedOnboarding,
    activeTab,
    setActiveTab,
    selectedPlaylistId,
    openPlaylist,
    isNowPlayingOpen,
    setNowPlayingOpen,
    isSettingsOpen,
    setSettingsOpen,
    isLyricsOpen,
    setLyricsOpen,
    isQueueOpen,
    setQueueOpen,
    playback,
  } = usePlayer();

  const isPoppingRef = useRef(false);
  const wasOnboardedRef = useRef(hasCompletedOnboarding);
  const initializedHistoryRef = useRef(false);
  const prevNavRef = useRef<VibeHistoryState>({
    __vibeNav: true,
    tab: activeTab,
    playlistId: selectedPlaylistId,
    nowPlaying: isNowPlayingOpen,
    settings: isSettingsOpen,
    lyrics: isLyricsOpen,
    queue: isQueueOpen,
  });

  useEffect(() => {
    const cleanUrl = window.location.pathname + window.location.search;
    const hasPendingOAuthHash =
      window.location.hash.includes('access_token=') ||
      window.location.hash.includes('refresh_token=');

    const currentState: VibeHistoryState = {
      __vibeNav: true,
      tab: activeTab,
      playlistId: selectedPlaylistId,
      nowPlaying: isNowPlayingOpen,
      settings: isSettingsOpen,
      lyrics: isLyricsOpen,
      queue: isQueueOpen,
    };

    if (!hasCompletedOnboarding) {
      wasOnboardedRef.current = false;
      prevNavRef.current = currentState;
      return;
    }

    // Just finished onboarding/sign-in restore, or initial onboarded boot: replace entry (never leave onboarding/OAuth in back stack)
    if (!wasOnboardedRef.current || !initializedHistoryRef.current) {
      wasOnboardedRef.current = true;
      initializedHistoryRef.current = true;
      prevNavRef.current = currentState;
      if (!hasPendingOAuthHash) {
        window.history.replaceState(currentState, '', cleanUrl);
      }
      return;
    }

    if (isPoppingRef.current) {
      isPoppingRef.current = false;
      prevNavRef.current = currentState;
      return;
    }

    const prev = prevNavRef.current;
    const viewChanged =
      prev.tab !== currentState.tab || prev.playlistId !== currentState.playlistId;
    const overlayOpened =
      (!prev.nowPlaying && currentState.nowPlaying) ||
      (!prev.settings && currentState.settings) ||
      (!prev.lyrics && currentState.lyrics) ||
      (!prev.queue && currentState.queue);
    const overlayClosed =
      (prev.nowPlaying && !currentState.nowPlaying) ||
      (prev.settings && !currentState.settings) ||
      (prev.lyrics && !currentState.lyrics) ||
      (prev.queue && !currentState.queue);

    prevNavRef.current = currentState;

    if (viewChanged || overlayOpened) {
      window.history.pushState(currentState, '', cleanUrl);
    } else if (overlayClosed) {
      window.history.replaceState(currentState, '', cleanUrl);
    }
  }, [
    hasCompletedOnboarding,
    activeTab,
    selectedPlaylistId,
    isNowPlayingOpen,
    isSettingsOpen,
    isLyricsOpen,
    isQueueOpen,
  ]);

  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (!wasOnboardedRef.current) return;
      isPoppingRef.current = true;
      const state = event.state as Partial<VibeHistoryState> | null;
      if (state && state.__vibeNav) {
        if (state.playlistId) {
          openPlaylist(state.playlistId);
        } else {
          openPlaylist(null);
          setActiveTab(state.tab || 'home');
        }
        setNowPlayingOpen(Boolean(state.nowPlaying));
        setSettingsOpen(Boolean(state.settings));
        setLyricsOpen(Boolean(state.lyrics));
        setQueueOpen(Boolean(state.queue));
      } else {
        openPlaylist(null);
        setActiveTab('home');
        setNowPlayingOpen(false);
        setSettingsOpen(false);
        setLyricsOpen(false);
        setQueueOpen(false);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [
    openPlaylist,
    setActiveTab,
    setNowPlayingOpen,
    setSettingsOpen,
    setLyricsOpen,
    setQueueOpen,
  ]);

  if (!hasCompletedOnboarding) {
    return (
      <div className="app-shell">
        <ChristmasSnowOverlay />
        <OnboardingScreen />
        <CloudConflictModal />
        <AppToast />
      </div>
    );
  }

  const renderContent = () => {
    if (activeTab === 'library' && selectedPlaylistId) {
      return <PlaylistDetailView />;
    }
    if (activeTab === 'search') return <SearchView />;
    if (activeTab === 'library') return <LibraryView />;
    return <HomeView />;
  };

  return (
    <div className={`app-shell ${playback.currentTrack ? 'has-mini-player' : ''}`}>
      <ChristmasSnowOverlay />
      <div className="app-workspace">
        <Sidebar />
        <main className="main-area">
          <div className="main-scroll custom-scrollbar">{renderContent()}</div>
        </main>
        <LyricsDrawer />
        <QueueDrawer />
      </div>

      <PlayerBar />
      <MobileBottomNav />
      <NowPlayingSheet />
      <InstallPromptBanner />
      <SettingsModal />
      <CloudConflictModal />
      <AppToast />
    </div>
  );
};

export const App: React.FC = () => (
  <PlayerProvider>
    <AppShell />
  </PlayerProvider>
);

export default App;
