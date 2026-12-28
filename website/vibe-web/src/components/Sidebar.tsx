import React from 'react';
import {
  Cloud,
  Heart,
  Home,
  Library,
  ListMusic,
  RefreshCw,
  Search,
  Settings,
  Snowflake,
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { ActiveTab } from '../types';
import { VibeLogo } from './VibeLogo';

export const Sidebar: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    playlists,
    likedTracks,
    selectedPlaylistId,
    openPlaylist,
    christmasTheme,
    toggleChristmasTheme,
    cloudUser,
    isSyncing,
    signInWithGoogle,
    triggerCloudSync,
    setSettingsOpen,
  } = usePlayer();

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Home', icon: <Home size={19} /> },
    { id: 'search', label: 'Search', icon: <Search size={19} /> },
    { id: 'library', label: 'Library', icon: <Library size={19} /> },
  ];

  return (
    <aside className="sidebar" aria-label="Primary Navigation">
      <div className="sidebar-brand">
        <div className="brand-left" onClick={() => setActiveTab('home')} role="button" tabIndex={0}>
          <VibeLogo size={30} santaHat={christmasTheme} />
          <div>
            <div className="brand-title">vibe</div>
            <div className="brand-sub">pure music</div>
          </div>
        </div>

        <button
          type="button"
          className={`theme-chip ${christmasTheme ? 'active' : ''}`}
          onClick={toggleChristmasTheme}
          title={christmasTheme ? 'Switch to Catppuccin Mocha' : 'Switch to Christmas Theme'}
          aria-label="Toggle Christmas Theme"
        >
          <Snowflake size={16} />
        </button>
      </div>

      <nav className="sidebar-nav">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-link ${activeTab === item.id && !selectedPlaylistId ? 'active' : ''}`}
            onClick={() => setActiveTab(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-section-header">
        <span>Collections</span>
      </div>

      <div className="sidebar-playlists">
        <button
          type="button"
          className={`sidebar-pl-item ${selectedPlaylistId === '__liked__' ? 'active' : ''}`}
          onClick={() => openPlaylist('__liked__')}
        >
          <Heart size={15} className="liked-heart-icon" fill="currentColor" />
          <span className="truncate">Liked Songs</span>
          <span className="pl-count">{likedTracks.length}</span>
        </button>

        {playlists.map((pl) => (
          <button
            key={pl.id}
            type="button"
            className={`sidebar-pl-item ${selectedPlaylistId === pl.id ? 'active' : ''}`}
            onClick={() => openPlaylist(pl.id)}
          >
            <ListMusic size={15} />
            <span className="truncate">{pl.name}</span>
            <span className="pl-count">{pl.tracks.length}</span>
          </button>
        ))}
      </div>

      <div className="sidebar-footer">
        {cloudUser ? (
          <div className="cloud-card">
            <div className="cloud-info">
              <Cloud size={15} className="accent-icon" />
              <span className="truncate">{cloudUser.email || 'Cloud Synced'}</span>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={() => void triggerCloudSync('merge')}
              disabled={isSyncing}
              title="Sync with Vibe Cloud"
              aria-label="Sync with Vibe Cloud"
            >
              <RefreshCw size={14} className={isSyncing ? 'spin' : ''} />
            </button>
          </div>
        ) : (
          <button type="button" className="btn-outline-cloud" onClick={() => void signInWithGoogle()}>
            <Cloud size={15} />
            <span>Sign in with Google</span>
          </button>
        )}

        <button type="button" className="sidebar-settings-btn" onClick={() => setSettingsOpen(true)}>
          <Settings size={15} />
          <span>Settings</span>
        </button>
      </div>
    </aside>
  );
};
