import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Edit2,
  Link2,
  ListMusic,
  Loader2,
  MoreVertical,
  Pin,
  Play,
  Shuffle,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DownloadsBadge, LikedSongsBadge } from '../components/CollectionBadges';
import { PlaylistCollage } from '../components/PlaylistCollage';
import { TrackMenuModal } from '../components/TrackMenuModal';
import { VirtualizedTrackList } from '../components/VirtualizedTrackList';
import { usePlayer } from '../context/PlayerContext';
import {
  exportPlaylistAsVibeJson,
  importPlaylistFromUrl,
  readVibeFile,
} from '../services/vibePlaylistService';
import {
  DOWNLOADS_PLAYLIST_ID,
  LIKED_PLAYLIST_ID,
  Track,
} from '../types';
import { toFriendlyErrorMessage } from '../utils/errorMessages';
import { formatTotalDuration } from '../utils/format';

export const PlaylistDetailView: React.FC = () => {
  const {
    selectedPlaylistId,
    openPlaylist,
    playlists,
    likedTracks,
    downloadedTracks,
    playback,
    playTrack,
    renamePlaylist,
    deletePlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    reorderPlaylistTracks,
    isLiked,
    toggleLike,
    removeDownload,
    isPlaylistPinned,
    togglePinPlaylist,
    showToast,
  } = usePlayer();

  const isLikedView = selectedPlaylistId === LIKED_PLAYLIST_ID;
  const isDownloadsView = selectedPlaylistId === DOWNLOADS_PLAYLIST_ID;
  const isSpecialCollection = isLikedView || isDownloadsView;
  const playlist = !isSpecialCollection
    ? playlists.find((p) => p.id === selectedPlaylistId) || null
    : null;

  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(playlist?.name || '');
  const [menuTarget, setMenuTarget] = useState<{ track: Track; index: number } | null>(null);
  const [isPlaylistMenuOpen, setIsPlaylistMenuOpen] = useState(false);
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [importLink, setImportLink] = useState('');
  const [isImportingLink, setIsImportingLink] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const playlistMenuRef = useRef<HTMLDivElement | null>(null);

  const tracks: Track[] = isLikedView
    ? likedTracks
    : isDownloadsView
      ? downloadedTracks
      : playlist?.tracks || [];
  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;

  useEffect(() => {
    setIsEditingTitle(false);
    setIsPlaylistMenuOpen(false);
  }, [selectedPlaylistId]);

  useEffect(() => {
    if (!isPlaylistMenuOpen) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (
        playlistMenuRef.current &&
        !playlistMenuRef.current.contains(event.target as Node)
      ) {
        setIsPlaylistMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsPlaylistMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isPlaylistMenuOpen]);

  const handlePlayAtIndex = useCallback(
    (index: number) => {
      const list = tracksRef.current;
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

  const handleOpenTrackMenu = useCallback((track: Track, index: number) => {
    setMenuTarget({ track, index });
  }, []);

  if (!isSpecialCollection && !playlist) {
    return (
      <div className="vibe-page-body">
        <button type="button" className="btn-secondary btn-sm" onClick={() => openPlaylist(null)}>
          <ArrowLeft size={16} />
          <span>Back to Library</span>
        </button>
        <div className="vibe-empty-card">Playlist not found.</div>
      </div>
    );
  }

  const displayTitle = isLikedView
    ? 'Liked Songs'
    : isDownloadsView
      ? 'Downloads'
      : playlist!.name;
  const isPinned = !isSpecialCollection && playlist ? isPlaylistPinned(playlist.id) : false;

  const handlePlayAll = () => {
    if (tracks.length === 0) return;
    void playTrack(tracks[0], tracks, 0);
  };

  const handleShuffle = () => {
    if (tracks.length === 0) return;
    const shuffled = [...tracks].sort(() => Math.random() - 0.5);
    void playTrack(shuffled[0], shuffled, 0);
  };

  const handleSaveRename = () => {
    if (playlist && titleDraft.trim()) {
      renamePlaylist(playlist.id, titleDraft.trim());
    }
    setIsEditingTitle(false);
  };

  const handleImportIntoPlaylist = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !playlist) return;

    try {
      const parsed = await readVibeFile(file);
      let added = 0;
      for (const t of parsed.tracks) {
        if (addTrackToPlaylist(playlist.id, t)) added++;
      }
      showToast(added > 0 ? `Imported ${added} tracks` : 'All tracks already in playlist');
    } catch (err) {
      showToast(toFriendlyErrorMessage(err, 'Import failed'));
    }
  };

  const handleAppendFromLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playlist || !importLink.trim() || isImportingLink) return;
    setIsImportingLink(true);
    try {
      const parsed = await importPlaylistFromUrl(importLink.trim());
      let added = 0;
      for (const t of parsed.tracks) {
        if (addTrackToPlaylist(playlist.id, t)) added++;
      }
      setImportLink('');
      setIsLinkModalOpen(false);
      showToast(
        added > 0
          ? `Added ${added} tracks to "${playlist.name}"`
          : `All tracks are already in "${playlist.name}"`
      );
    } catch (err) {
      showToast(toFriendlyErrorMessage(err, 'Could not import playlist from this link'));
    } finally {
      setIsImportingLink(false);
    }
  };

  return (
    <div className="vibe-page">
      <header className="detail-hero-gradient">
        <div className="detail-top-bar" style={{ justifyContent: 'space-between' }}>
          <button
            type="button"
            className="icon-circle"
            onClick={() => openPlaylist(null)}
            aria-label="Back to Library"
          >
            <ArrowLeft size={20} />
          </button>

          {!isSpecialCollection && playlist && (
            <button
              type="button"
              className={`pin-pill-btn ${isPinned ? 'active' : ''}`}
              onClick={() => togglePinPlaylist(playlist.id)}
              aria-label={isPinned ? 'Unpin playlist from Home' : 'Pin playlist to Home'}
            >
              <Pin size={14} fill={isPinned ? 'currentColor' : 'none'} />
              <span>{isPinned ? 'Pinned to Home' : 'Pin to Home'}</span>
            </button>
          )}
        </div>

        {/* Hero Cover Mosaic */}
        <div className="detail-hero-layout">
          <div className="detail-cover-wrap">
            {isLikedView ? (
              <LikedSongsBadge size={184} radius={16} iconSize={64} />
            ) : isDownloadsView ? (
              <DownloadsBadge size={184} radius={16} iconSize={64} />
            ) : (
              <PlaylistCollage tracks={tracks} size={184} radius={16} />
            )}
          </div>

          <div className="detail-info-row">
            <div className="min-w-0" style={{ flex: 1 }}>
              {!isSpecialCollection && isEditingTitle ? (
                <input
                  type="text"
                  className="vibe-input detail-title-input"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={handleSaveRename}
                  onKeyDown={(e) => e.key === 'Enter' && handleSaveRename()}
                  autoFocus
                />
              ) : (
                <div className="detail-title-row">
                  <h1 className="detail-title">{displayTitle}</h1>
                  {!isSpecialCollection && playlist && (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => {
                        setTitleDraft(playlist.name);
                        setIsEditingTitle(true);
                      }}
                      aria-label="Rename playlist"
                    >
                      <Edit2 size={15} />
                    </button>
                  )}
                </div>
              )}

              <div className="detail-subtitle">
                {tracks.length} {tracks.length === 1 ? 'song' : 'songs'} •{' '}
                {isLikedView
                  ? 'Synced collection'
                  : isDownloadsView
                    ? 'Offline saved collection'
                    : 'Custom playlist'}{' '}
                • {formatTotalDuration(tracks)}
              </div>
            </div>

            <div className="detail-controls">
              <button
                type="button"
                className="icon-circle"
                disabled={tracks.length === 0}
                onClick={handleShuffle}
                aria-label="Shuffle"
              >
                <Shuffle size={19} />
              </button>

              <button
                type="button"
                className="hero-play-circle"
                disabled={tracks.length === 0}
                onClick={handlePlayAll}
                aria-label="Play all"
              >
                <Play size={22} fill="currentColor" style={{ marginLeft: 2 }} />
              </button>

              <div className="detail-more-wrap" ref={playlistMenuRef}>
                <button
                  type="button"
                  className="icon-circle"
                  onClick={() => setIsPlaylistMenuOpen((prev) => !prev)}
                  aria-label="Playlist actions"
                  aria-haspopup="menu"
                  aria-expanded={isPlaylistMenuOpen}
                >
                  <MoreVertical size={19} />
                </button>

                {isPlaylistMenuOpen && (
                  <div className="detail-dropdown-menu" role="menu">
                    <button
                      type="button"
                      className="detail-dropdown-item"
                      role="menuitem"
                      onClick={() => {
                        setIsPlaylistMenuOpen(false);
                        exportPlaylistAsVibeJson({ name: displayTitle, tracks });
                        showToast(`Exported "${displayTitle}.vibe"`);
                      }}
                    >
                      <Download size={15} />
                      <span>Export .vibe</span>
                    </button>

                    {!isSpecialCollection && playlist && (
                      <>
                        <button
                          type="button"
                          className="detail-dropdown-item"
                          role="menuitem"
                          onClick={() => {
                            setIsPlaylistMenuOpen(false);
                            togglePinPlaylist(playlist.id);
                          }}
                        >
                          <Pin size={15} />
                          <span>{isPinned ? 'Unpin from Home' : 'Pin to Home'}</span>
                        </button>

                        <button
                          type="button"
                          className="detail-dropdown-item"
                          role="menuitem"
                          onClick={() => {
                            setIsPlaylistMenuOpen(false);
                            importInputRef.current?.click();
                          }}
                        >
                          <Upload size={15} />
                          <span>Import .vibe</span>
                        </button>

                        <button
                          type="button"
                          className="detail-dropdown-item"
                          role="menuitem"
                          onClick={() => {
                            setIsPlaylistMenuOpen(false);
                            setIsLinkModalOpen(true);
                          }}
                        >
                          <Link2 size={15} />
                          <span>Import Link</span>
                        </button>

                        <div className="detail-dropdown-divider" />

                        <button
                          type="button"
                          className="detail-dropdown-item danger"
                          role="menuitem"
                          onClick={() => {
                            setIsPlaylistMenuOpen(false);
                            deletePlaylist(playlist.id);
                            openPlaylist(null);
                          }}
                        >
                          <Trash2 size={15} />
                          <span>Delete Playlist</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className="vibe-page-body">
        {tracks.length === 0 ? (
          <div className="vibe-empty-card">
            <ListMusic size={44} className="muted-icon" />
            <div className="vibe-empty-title">
              {isDownloadsView
                ? 'No downloaded songs yet.'
                : isLikedView
                  ? 'No liked songs yet.'
                  : 'This playlist has no songs yet.'}
            </div>
            <div className="vibe-empty-text">
              {isDownloadsView
                ? 'Save songs from the track menu to keep them in Downloads.'
                : isLikedView
                  ? 'Tap the heart on any track to add it to Liked Songs.'
                  : 'Search for tracks, import a Spotify link, or load a .vibe file above.'}
            </div>
          </div>
        ) : (
          <VirtualizedTrackList
            tracks={tracks}
            currentVideoId={playback.currentTrack?.videoId}
            isLiked={isLiked}
            onPlay={handlePlayAtIndex}
            onToggleLike={handleToggleTrackLike}
            onAction={handleOpenTrackMenu}
          />
        )}
      </div>

      {!isSpecialCollection && playlist && (
        <input
          ref={importInputRef}
          type="file"
          accept=".vibe,.json,application/json"
          style={{ display: 'none' }}
          onChange={(e) => void handleImportIntoPlaylist(e)}
        />
      )}

      {/* Append from Link Modal */}
      {isLinkModalOpen && (
        <div
          className="modal-backdrop"
          onClick={() => !isImportingLink && setIsLinkModalOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Import from Link</h3>
              <button
                type="button"
                className="icon-btn"
                disabled={isImportingLink}
                onClick={() => setIsLinkModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={(e) => void handleAppendFromLink(e)} className="settings-form">
              <input
                type="text"
                className="vibe-input"
                placeholder="Paste Spotify playlist or album link..."
                value={importLink}
                onChange={(e) => setImportLink(e.target.value)}
                disabled={isImportingLink}
                autoFocus
              />
              <button
                type="submit"
                className="btn-primary"
                disabled={!importLink.trim() || isImportingLink}
              >
                {isImportingLink ? <Loader2 size={16} className="spin" /> : <Link2 size={16} />}
                <span>{isImportingLink ? 'Fetching Tracks...' : 'Append Tracks'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      <TrackMenuModal
        track={menuTarget?.track || null}
        onClose={() => setMenuTarget(null)}
        onMoveUp={
          !isSpecialCollection && playlist && menuTarget && menuTarget.index > 0
            ? () => reorderPlaylistTracks(playlist.id, menuTarget.index, menuTarget.index - 1)
            : undefined
        }
        onMoveDown={
          !isSpecialCollection && playlist && menuTarget && menuTarget.index < tracks.length - 1
            ? () => reorderPlaylistTracks(playlist.id, menuTarget.index, menuTarget.index + 1)
            : undefined
        }
        onRemoveFromPlaylist={
          menuTarget
            ? () => {
                if (isLikedView) toggleLike(menuTarget.track);
                else if (isDownloadsView) removeDownload(menuTarget.track.videoId);
                else if (playlist) removeTrackFromPlaylist(playlist.id, menuTarget.track.videoId);
              }
            : undefined
        }
      />
    </div>
  );
};
