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
import { NavRestorePayload, PlayerProvider, usePlayer } from './context/PlayerContext';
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

interface VibeHistoryState extends NavRestorePayload {
  __vibeNav: true;
}

function serializeNavState(s: NavRestorePayload): string {
  const tab = s.playlistId ? 'library' : s.tab;
  return `${tab}|${s.playlistId || ''}|${Number(s.nowPlaying)}|${Number(s.settings)}|${Number(s.lyrics)}|${Number(s.queue)}`;
}

const AppShell: React.FC = () => {
  const {
    hasCompletedOnboarding,
    activeTab,
    selectedPlaylistId,
    restoreNavState,
    isNowPlayingOpen,
    isSettingsOpen,
    isLyricsOpen,
    isQueueOpen,
    playback,
  } = usePlayer();

  const isRestoringPopRef = useRef(false);
  const lastHistoryKeyRef = useRef<string>('');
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

  const restoreNavRef = useRef(restoreNavState);
  restoreNavRef.current = restoreNavState;

  useEffect(() => {
    const cleanUrl = window.location.pathname + window.location.search;
    const hasPendingOAuthHash =
      window.location.hash.includes('access_token=') ||
      window.location.hash.includes('refresh_token=');

    const normalizedTab: ActiveTab = selectedPlaylistId ? 'library' : activeTab;
    const currentState: VibeHistoryState = {
      __vibeNav: true,
      tab: normalizedTab,
      playlistId: selectedPlaylistId,
      nowPlaying: isNowPlayingOpen,
      settings: isSettingsOpen,
      lyrics: isLyricsOpen,
      queue: isQueueOpen,
    };
    const currentKey = serializeNavState(currentState);

    if (!hasCompletedOnboarding) {
      wasOnboardedRef.current = false;
      prevNavRef.current = currentState;
      lastHistoryKeyRef.current = currentKey;
      return;
    }

    if (!wasOnboardedRef.current || !initializedHistoryRef.current) {
      wasOnboardedRef.current = true;
      initializedHistoryRef.current = true;
      prevNavRef.current = currentState;
      lastHistoryKeyRef.current = currentKey;
      if (!hasPendingOAuthHash) {
        window.history.replaceState(currentState, '', cleanUrl);
      }
      return;
    }

    if (isRestoringPopRef.current) {
      isRestoringPopRef.current = false;
      prevNavRef.current = currentState;
      lastHistoryKeyRef.current = currentKey;
      return;
    }

    if (currentKey === lastHistoryKeyRef.current) {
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
    lastHistoryKeyRef.current = currentKey;

    const existingState = window.history.state as Partial<VibeHistoryState> | null;
    const existingKey =
      existingState && existingState.__vibeNav ? serializeNavState({
        tab: existingState.tab || 'home',
        playlistId: existingState.playlistId ?? null,
        nowPlaying: Boolean(existingState.nowPlaying),
        settings: Boolean(existingState.settings),
        lyrics: Boolean(existingState.lyrics),
        queue: Boolean(existingState.queue),
      }) : '';

    if ((viewChanged || overlayOpened) && existingKey !== currentKey) {
      window.history.pushState(currentState, '', cleanUrl);
    } else if (overlayClosed && existingKey !== currentKey) {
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
      const state = event.state as Partial<VibeHistoryState> | null;
      const nextState: VibeHistoryState =
        state && state.__vibeNav
          ? {
              __vibeNav: true,
              tab: state.playlistId ? 'library' : state.tab || 'home',
              playlistId: state.playlistId ?? null,
              nowPlaying: Boolean(state.nowPlaying),
              settings: Boolean(state.settings),
              lyrics: Boolean(state.lyrics),
              queue: Boolean(state.queue),
            }
          : {
              __vibeNav: true,
              tab: 'home',
              playlistId: null,
              nowPlaying: false,
              settings: false,
              lyrics: false,
              queue: false,
            };

      const targetKey = serializeNavState(nextState);
      if (targetKey === lastHistoryKeyRef.current) return;

      isRestoringPopRef.current = true;
      prevNavRef.current = nextState;
      lastHistoryKeyRef.current = targetKey;
      restoreNavRef.current(nextState);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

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
