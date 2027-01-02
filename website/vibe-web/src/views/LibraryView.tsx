import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  FileDown,
  FolderPlus,
  Heart,
  Link2,
  Loader2,
  Pin,
  Play,
  Plus,
  Settings as SettingsIcon,
  Shuffle,
  X,
} from 'lucide-react';
import { DownloadsBadge, LikedSongsBadge } from '../components/CollectionBadges';
import { PlaylistCollage } from '../components/PlaylistCollage';
import { TrackMenuModal } from '../components/TrackMenuModal';
import { VirtualizedTrackList } from '../components/VirtualizedTrackList';
import { usePlayer } from '../context/PlayerContext';
import { importPlaylistFromUrl, readVibeFile } from '../services/vibePlaylistService';
import {
  DOWNLOADS_PLAYLIST_ID,
  LIKED_PLAYLIST_ID,
  Track,
} from '../types';
import { toFriendlyErrorMessage } from '../utils/errorMessages';
import { formatTotalDuration } from '../utils/format';

type LibraryTab = 'playlists' | 'downloaded' | 'liked';

export const LibraryView: React.FC = () => {
  const {
    playlists,
    pinnedPlaylistIds,
    likedTracks,
    downloadedTracks,
    playback,
    openPlaylist,
    createPlaylist,
    playTrack,
    isLiked,
    toggleLike,
    removeDownload,
    setSettingsOpen,
    showToast,
  } = usePlayer();

  const [activeTab, setActiveTab] = useState<LibraryTab>('playlists');
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [importLink, setImportLink] = useState('');
  const [isImportingLink, setIsImportingLink] = useState(false);
  const [menuTrack, setMenuTrack] = useState<Track | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const likedTracksRef = useRef(likedTracks);
  likedTracksRef.current = likedTracks;
  const downloadedTracksRef = useRef(downloadedTracks);
  downloadedTracksRef.current = downloadedTracks;

  const userPlaylists = useMemo(
    () =>
      playlists.filter(
        (pl) => pl.id !== LIKED_PLAYLIST_ID && pl.id !== DOWNLOADS_PLAYLIST_ID
      ),
    [playlists]
  );

  const pinnedIdSet = useMemo(() => new Set(pinnedPlaylistIds), [pinnedPlaylistIds]);

  const orderedPlaylists = useMemo(() => {
    const pinned = userPlaylists.filter((pl) => pinnedIdSet.has(pl.id));
    const unpinned = userPlaylists.filter((pl) => !pinnedIdSet.has(pl.id));
    return [...pinned, ...unpinned];
  }, [userPlaylists, pinnedIdSet]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    const pl = createPlaylist(clean);
    setNewName('');
    setIsCreating(false);
    showToast(`Created "${pl.name}"`);
  };

  const handleImportVibeFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsImportOpen(false);
    try {
      const parsed = await readVibeFile(file);
      if (parsed.tracks.length === 0) {
        showToast('No tracks found in .vibe file');
        return;
      }
      const pl = createPlaylist(parsed.title || 'Imported Playlist', parsed.tracks);
      showToast(`Imported "${pl.name}" (${parsed.tracks.length} tracks)`);
      openPlaylist(pl.id);
    } catch (err) {
      showToast(toFriendlyErrorMessage(err, 'Could not import .vibe file'));
    }
  };

  const handleImportFromLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importLink.trim() || isImportingLink) return;
    setIsImportingLink(true);
    try {
      const parsed = await importPlaylistFromUrl(importLink.trim());
      const pl = createPlaylist(parsed.title || 'Imported Playlist', parsed.tracks);
      setImportLink('');
      setIsImportOpen(false);
      showToast(`Imported "${pl.name}" (${parsed.tracks.length} tracks)`);
      openPlaylist(pl.id);
    } catch (err) {
      showToast(toFriendlyErrorMessage(err, 'Could not import playlist from this link'));
    } finally {
      setIsImportingLink(false);
    }
  };

  const handlePlayLikedAt = useCallback(
    (index: number) => {
      const list = likedTracksRef.current;
      if (!list[index]) return;
      void playTrack(list[index], list, index);
    },
    [playTrack]
  );

  const handlePlayDownloadedAt = useCallback(
    (index: number) => {
      const list = downloadedTracksRef.current;
      if (!list[index]) return;
      void playTrack(list[index], list, index);
    },
    [playTrack]
  );

  const handleToggleTrackLike = useCallback(
    (track: Track) => {
      toggleLike(track);
    },
    [toggleLike]
  );

  const handleOpenMenu = useCallback((track: Track) => {
    setMenuTrack(track);
  }, []);

  const handleRemoveDownload = useCallback(
    (track: Track) => {
      removeDownload(track.videoId);
    },
    [removeDownload]
  );

  const currentVideoId = playback.currentTrack?.videoId;

  return (
    <div className="vibe-page">
      <header className="library-top-gradient">
        <div className="home-header-row">
          <h1 className="vibe-hero-title">Your Library</h1>
          <div className="home-header-actions">
            <button
              type="button"
              className="library-pill-btn"
              onClick={() => setIsImportOpen(true)}
            >
              <FileDown size={15} />
              <span>Import</span>
            </button>

            <button
              type="button"
              className="icon-circle"
              onClick={() => setIsCreating((v) => !v)}
              aria-label="Create new playlist"
            >
              <Plus size={19} />
            </button>

            <button
              type="button"
              className="icon-circle library-mobile-settings"
              onClick={() => setSettingsOpen(true)}
              aria-label="Settings"
            >
              <SettingsIcon size={18} />
            </button>
          </div>
        </div>

        <div className="library-tab-bar" role="tablist" aria-label="Library filters">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'playlists'}
            className={`library-tab-btn ${activeTab === 'playlists' ? 'active' : ''}`}
            onClick={() => setActiveTab('playlists')}
          >
            Playlists ({userPlaylists.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'downloaded'}
            className={`library-tab-btn ${activeTab === 'downloaded' ? 'active' : ''}`}
            onClick={() => setActiveTab('downloaded')}
          >
            Downloaded ({downloadedTracks.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'liked'}
            className={`library-tab-btn ${activeTab === 'liked' ? 'active' : ''}`}
            onClick={() => setActiveTab('liked')}
          >
            Liked ({likedTracks.length})
          </button>
        </div>
      </header>

      <div className="vibe-page-body">
        {isCreating && (
          <form onSubmit={handleCreate} className="create-playlist-bar">
            <input
              type="text"
              className="vibe-input"
              placeholder="Playlist name..."
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              autoFocus
            />
            <button type="submit" className="btn-primary btn-sm">
              Create
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setIsCreating(false)}
            >
              Cancel
            </button>
          </form>
        )}

        {activeTab === 'playlists' ? (
          orderedPlaylists.length === 0 ? (
            <div className="vibe-empty-card">
              <FolderPlus size={44} className="muted-icon" />
              <div className="vibe-empty-title">No Playlists Yet</div>
              <div className="vibe-empty-text">
                Create a playlist, import a Spotify link, or load a .vibe JSON file.
              </div>
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => setIsCreating(true)}
              >
                Create Playlist
              </button>
            </div>
          ) : (
            <div className="library-playlists-wrap">
              <div className="library-section-label">Your Playlists</div>
              <div className="library-playlist-grid">
                {orderedPlaylists.map((pl) => {
                  const isPinned = pinnedIdSet.has(pl.id);
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      className={`library-pl-card ${isPinned ? 'pinned' : ''}`}
                      onClick={() => openPlaylist(pl.id)}
                    >
                      <div className="library-pl-cover">
                        <PlaylistCollage tracks={pl.tracks} size={180} radius={10} />
                        {isPinned && (
                          <span className="library-pin-badge" title="Pinned to Home">
                            <Pin size={12} fill="currentColor" />
                          </span>
                        )}
                      </div>
                      <div className="library-pl-name truncate">{pl.name}</div>
                      <div className="library-pl-meta">
                        {pl.tracks.length} {pl.tracks.length === 1 ? 'song' : 'songs'} •{' '}
                        {formatTotalDuration(pl.tracks)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )
        ) : activeTab === 'downloaded' ? (
          downloadedTracks.length === 0 ? (
            <div className="vibe-empty-card">
              <ArrowDownToLine size={44} className="muted-icon" />
              <div className="vibe-empty-title">No Downloaded Songs Yet</div>
              <div className="vibe-empty-text">
                Use the track menu on any song to save it to your Downloads collection.
              </div>
            </div>
          ) : (
            <div className="liked-tab-wrap">
              <div className="liked-hero-banner">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <DownloadsBadge size={44} radius={10} iconSize={20} />
                  <div>
                    <div className="liked-hero-title">Downloads</div>
                    <div className="liked-hero-sub">
                      {downloadedTracks.length}{' '}
                      {downloadedTracks.length === 1 ? 'track' : 'tracks'} saved
                    </div>
                  </div>
                </div>
                <div className="liked-hero-actions">
                  <button
                    type="button"
                    className="icon-circle"
                    onClick={() => {
                      const shuffled = [...downloadedTracks].sort(() => Math.random() - 0.5);
                      void playTrack(shuffled[0], shuffled, 0);
                    }}
                    aria-label="Shuffle downloads"
                  >
                    <Shuffle size={17} />
                  </button>
                  <button
                    type="button"
                    className="hero-play-circle"
                    onClick={() => void playTrack(downloadedTracks[0], downloadedTracks, 0)}
                    aria-label="Play downloads"
                  >
                    <Play size={19} fill="currentColor" style={{ marginLeft: 2 }} />
                  </button>
                </div>
              </div>

              <VirtualizedTrackList
                tracks={downloadedTracks}
                currentVideoId={currentVideoId}
                isLiked={isLiked}
                onPlay={handlePlayDownloadedAt}
                onToggleLike={handleToggleTrackLike}
                onAction={handleRemoveDownload}
                actionKind="remove"
                actionAriaLabel="Remove from Downloads"
              />
            </div>
          )
        ) : likedTracks.length === 0 ? (
          <div className="vibe-empty-card">
            <Heart size={44} className="muted-icon" />
            <div className="vibe-empty-title">No Liked Songs Yet</div>
            <div className="vibe-empty-text">
              Tap the heart icon on any track to save it to your liked collection.
            </div>
          </div>
        ) : (
          <div className="liked-tab-wrap">
            <div className="liked-hero-banner">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <LikedSongsBadge size={44} radius={10} iconSize={20} />
                <div>
                  <div className="liked-hero-title">Liked Songs</div>
                  <div className="liked-hero-sub">
                    {likedTracks.length} {likedTracks.length === 1 ? 'track' : 'tracks'} synced
                  </div>
                </div>
              </div>
              <div className="liked-hero-actions">
                <button
                  type="button"
                  className="icon-circle"
                  onClick={() => {
                    const shuffled = [...likedTracks].sort(() => Math.random() - 0.5);
                    void playTrack(shuffled[0], shuffled, 0);
                  }}
                  aria-label="Shuffle liked songs"
                >
                  <Shuffle size={17} />
                </button>
                <button
                  type="button"
                  className="hero-play-circle"
                  onClick={() => void playTrack(likedTracks[0], likedTracks, 0)}
                  aria-label="Play liked songs"
                >
                  <Play size={19} fill="currentColor" style={{ marginLeft: 2 }} />
                </button>
              </div>
            </div>

            <VirtualizedTrackList
              tracks={likedTracks}
              currentVideoId={currentVideoId}
              isLiked={isLiked}
              onPlay={handlePlayLikedAt}
              onToggleLike={handleToggleTrackLike}
              onAction={handleOpenMenu}
            />
          </div>
        )}
      </div>

      {/* Import Playlist Modal */}
      {isImportOpen && (
        <div
          className="modal-backdrop"
          onClick={() => !isImportingLink && setIsImportOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Import Playlist</h3>
              <button
                type="button"
                className="icon-btn"
                disabled={isImportingLink}
                onClick={() => setIsImportOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={(e) => void handleImportFromLink(e)} className="settings-form">
              <div className="settings-section">
                <label className="settings-label">From Spotify / Public Link</label>
                <input
                  type="text"
                  className="vibe-input"
                  placeholder="https://open.spotify.com/playlist/..."
                  value={importLink}
                  onChange={(e) => setImportLink(e.target.value)}
                  disabled={isImportingLink}
                  autoFocus
                />
              </div>

              <button
                type="submit"
                className="btn-primary"
                disabled={!importLink.trim() || isImportingLink}
              >
                {isImportingLink ? <Loader2 size={16} className="spin" /> : <Link2 size={16} />}
                <span>{isImportingLink ? 'Importing Tracks...' : 'Import from Link'}</span>
              </button>
            </form>

            <div className="import-divider">
              <span />
              <span>OR</span>
              <span />
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".vibe,.json,application/json"
              style={{ display: 'none' }}
              onChange={(e) => void handleImportVibeFile(e)}
            />
            <button
              type="button"
              className="btn-secondary"
              disabled={isImportingLink}
              onClick={() => fileInputRef.current?.click()}
            >
              <FileDown size={16} className="accent-icon" />
              <span>Choose .vibe File</span>
            </button>
          </div>
        </div>
      )}

      <TrackMenuModal track={menuTrack} onClose={() => setMenuTrack(null)} />
    </div>
  );
};
