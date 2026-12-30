import React from 'react';
import {
  Heart,
  Home,
  Library,
  ListMusic,
  Search,
  Sparkles,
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
    newYearTheme,
    toggleNewYearTheme,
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
          <VibeLogo size={30} />
          <div>
            <div className="brand-title-row">
              <span className="brand-title">vibe</span>
              {newYearTheme && <span className="ny-year-pill">2027</span>}
            </div>
            <div className="brand-sub">{newYearTheme ? 'midnight 2027' : 'pure music'}</div>
          </div>
        </div>

        <button
          type="button"
          className={`theme-chip ${newYearTheme ? 'active' : ''}`}
          onClick={toggleNewYearTheme}
          title={newYearTheme ? 'Switch to Classic Mocha' : 'Enable New Year 2027 Theme'}
          aria-label="Toggle New Year 2027 Theme"
        >
          <Sparkles size={15} />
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

      <div className="sidebar-playlists custom-scrollbar">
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
    </aside>
  );
};
