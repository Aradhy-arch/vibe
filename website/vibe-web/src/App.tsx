import React from 'react';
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

const AppShell: React.FC = () => {
  const { hasCompletedOnboarding, activeTab, selectedPlaylistId, playback } = usePlayer();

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
