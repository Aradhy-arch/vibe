import React, { useMemo } from 'react';
import {
  ArrowDownToLine,
  Cloud,
  Heart,
  Home,
  Library,
  ListMusic,
  Pin,
  Settings as SettingsIcon,
  Search,
  Sparkles,
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import {
  ActiveTab,
  DOWNLOADS_PLAYLIST_ID,
  LIKED_PLAYLIST_ID,
} from '../types';
import { getActiveEvent } from '../utils/eventCycler';
import { VibeLogo } from './VibeLogo';

export const Sidebar: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    playlists,
    pinnedPlaylistIds,
    likedTracks,
    downloadedTracks,
    selectedPlaylistId,
    openPlaylist,
    newYearTheme,
    toggleNewYearTheme,
    cloudUser,
    cloudSyncStatus,
    isSyncing,
    setSettingsOpen,
  } = usePlayer();

  const activeEvent = getActiveEvent();

  const orderedPlaylists = useMemo(() => {
    const pinnedSet = new Set(pinnedPlaylistIds);
    const userPls = playlists.filter(
      (pl) => pl.id !== LIKED_PLAYLIST_ID && pl.id !== DOWNLOADS_PLAYLIST_ID
    );
    const pinned = userPls.filter((pl) => pinnedSet.has(pl.id));
    const unpinned = userPls.filter((pl) => !pinnedSet.has(pl.id));
    return [...pinned, ...unpinned];
  }, [playlists, pinnedPlaylistIds]);

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Home', icon: <Home size={19} /> },
    { id: 'search', label: 'Search', icon: <Search size={19} /> },
    { id: 'library', label: 'Library', icon: <Library size={19} /> },
  ];

  const syncPillLabel = !cloudUser
    ? 'Local-first mode'
    : isSyncing || cloudSyncStatus === 'syncing'
      ? 'Syncing Cloud Save...'
      : cloudSyncStatus === 'error'
        ? 'Offline — saved locally'
        : 'Cloud Save synced';

  return (
    <aside className="sidebar" aria-label="Primary Navigation">
      <div className="sidebar-brand">
        <div className="brand-left" onClick={() => setActiveTab('home')} role="button" tabIndex={0}>
          <VibeLogo size={30} />
          <div className="brand-title-row">
            <span className="brand-title">vibe</span>
            {activeEvent.badgeLabel && (
              <span className="ny-year-pill">{activeEvent.badgeLabel}</span>
            )}
          </div>
        </div>

        {activeEvent.id !== 'default' && (
          <button
            type="button"
            className={`theme-chip ${newYearTheme ? 'active' : ''}`}
            onClick={toggleNewYearTheme}
            title={newYearTheme ? 'Switch to Classic Mocha' : `Enable ${activeEvent.themeLabel}`}
            aria-label="Toggle Seasonal Theme Effects"
          >
            <Sparkles size={15} />
          </button>
        )}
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

      <div className="sidebar-playlists custom-scrollbar">
        <button
          type="button"
          className={`sidebar-pl-item ${selectedPlaylistId === LIKED_PLAYLIST_ID ? 'active' : ''}`}
          onClick={() => openPlaylist(LIKED_PLAYLIST_ID)}
        >
          <Heart size={15} className="liked-heart-icon" fill="currentColor" />
          <span className="truncate">Liked Songs</span>
          <span className="pl-count">{likedTracks.length}</span>
        </button>

        <button
          type="button"
          className={`sidebar-pl-item ${selectedPlaylistId === DOWNLOADS_PLAYLIST_ID ? 'active' : ''}`}
          onClick={() => openPlaylist(DOWNLOADS_PLAYLIST_ID)}
        >
          <ArrowDownToLine size={15} className="sapphire-icon" />
          <span className="truncate">Downloads</span>
          <span className="pl-count">{downloadedTracks.length}</span>
        </button>

        {orderedPlaylists.map((pl) => {
          const isPinned = pinnedPlaylistIds.includes(pl.id);
          return (
            <button
              key={pl.id}
              type="button"
              className={`sidebar-pl-item ${selectedPlaylistId === pl.id ? 'active' : ''}`}
              onClick={() => openPlaylist(pl.id)}
            >
              <ListMusic size={15} />
              <span className="truncate">{pl.name}</span>
              {isPinned && <Pin size={12} className="accent-icon" style={{ flexShrink: 0 }} />}
              <span className="pl-count">{pl.tracks.length}</span>
            </button>
          );
        })}
      </div>

      <div className="sidebar-footer">
        <div
          className={`cloud-status-pill ${cloudUser && cloudSyncStatus === 'synced' && !isSyncing ? 'synced' : ''}`}
          title={syncPillLabel}
        >
          <Cloud size={13} className={isSyncing ? 'spin' : ''} />
          <span className="truncate">{syncPillLabel}</span>
        </div>

        <button
          type="button"
          className="sidebar-settings-btn"
          onClick={() => setSettingsOpen(true)}
        >
          <SettingsIcon size={15} />
          <span>Settings</span>
        </button>
      </div>
    </aside>
  );
};
