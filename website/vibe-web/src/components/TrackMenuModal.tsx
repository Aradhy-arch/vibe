import React, { useState } from 'react';
import {
  ArrowDownToLine,
  Check,
  ChevronDown,
  ChevronUp,
  Heart,
  ListPlus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { Track } from '../types';
import { SongArtwork } from './SongArtwork';

interface TrackMenuModalProps {
  track: Track | null;
  onClose: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onRemoveFromPlaylist?: () => void;
}

export const TrackMenuModal: React.FC<TrackMenuModalProps> = ({
  track,
  onClose,
  onMoveUp,
  onMoveDown,
  onRemoveFromPlaylist,
}) => {
  const {
    playlists,
    addToQueue,
    isLiked,
    toggleLike,
    isDownloaded,
    downloadTrack,
    removeDownload,
    addTrackToPlaylist,
    createPlaylist,
    showToast,
  } = usePlayer();
  const [showPlaylistPicker, setShowPlaylistPicker] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  if (!track) return null;
  const liked = isLiked(track.videoId);
  const downloaded = isDownloaded(track.videoId);

  const handleAddToPlaylist = (playlistId: string, playlistName: string) => {
    const added = addTrackToPlaylist(playlistId, track);
    showToast(added ? `Added to "${playlistName}"` : `Already in "${playlistName}"`);
    setShowPlaylistPicker(false);
    onClose();
  };

  const handleCreateAndAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newPlaylistName.trim();
    if (!clean) return;
    const pl = createPlaylist(clean, [track]);
    showToast(`Created "${pl.name}" & added track`);
    setNewPlaylistName('');
    setShowPlaylistPicker(false);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-card track-menu-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="track-menu-summary">
            <SongArtwork uri={track.artworkUrl} alt={track.title} size={44} radius={8} />
            <div className="min-w-0">
              <div className="track-menu-title truncate">{track.title}</div>
              <div className="track-menu-artist truncate">{track.artist}</div>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        {!showPlaylistPicker ? (
          <div className="menu-actions">
            <button
              type="button"
              className="menu-action-row"
              onClick={() => {
                addToQueue(track);
                onClose();
              }}
            >
              <ListPlus size={18} className="accent-icon" />
              <span>Add to Up Next</span>
            </button>

            <button
              type="button"
              className="menu-action-row"
              onClick={() => setShowPlaylistPicker(true)}
            >
              <Plus size={18} className="accent-icon" />
              <span>Add to Playlist</span>
            </button>

            <button
              type="button"
              className="menu-action-row"
              onClick={() => {
                toggleLike(track);
                onClose();
              }}
            >
              <Heart
                size={18}
                className={liked ? 'primary-fill-icon' : 'accent-icon'}
                fill={liked ? 'currentColor' : 'none'}
              />
              <span>{liked ? 'Remove from Liked Songs' : 'Like Song'}</span>
            </button>

            <button
              type="button"
              className="menu-action-row"
              onClick={() => {
                if (downloaded) removeDownload(track.videoId);
                else downloadTrack(track);
                onClose();
              }}
            >
              <ArrowDownToLine size={18} className="sapphire-icon" />
              <span>{downloaded ? 'Remove from Downloads' : 'Save to Downloads'}</span>
            </button>

            {onMoveUp && (
              <button
                type="button"
                className="menu-action-row"
                onClick={() => {
                  onMoveUp();
                  onClose();
                }}
              >
                <ChevronUp size={18} />
                <span>Move Up</span>
              </button>
            )}

            {onMoveDown && (
              <button
                type="button"
                className="menu-action-row"
                onClick={() => {
                  onMoveDown();
                  onClose();
                }}
              >
                <ChevronDown size={18} />
                <span>Move Down</span>
              </button>
            )}

            {onRemoveFromPlaylist && (
              <button
                type="button"
                className="menu-action-row danger-row"
                onClick={() => {
                  onRemoveFromPlaylist();
                  onClose();
                }}
              >
                <Trash2 size={18} />
                <span>Remove from Playlist</span>
              </button>
            )}
          </div>
        ) : (
          <div className="playlist-picker">
            <div className="picker-subheader">
              <span>Choose playlist</span>
              <button
                type="button"
                className="text-btn"
                onClick={() => setShowPlaylistPicker(false)}
              >
                Back
              </button>
            </div>
            <form onSubmit={handleCreateAndAdd} className="inline-create-form">
              <input
                type="text"
                className="vibe-input"
                placeholder="New playlist name..."
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
              />
              <button type="submit" className="btn-primary btn-sm">
                Create
              </button>
            </form>
            <div className="picker-list">
              {playlists.length === 0 ? (
                <div className="muted-hint">No playlists yet — create one above.</div>
              ) : (
                playlists.map((pl) => {
                  const already = pl.tracks.some((t) => t.videoId === track.videoId);
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      className="menu-action-row"
                      onClick={() => handleAddToPlaylist(pl.id, pl.name)}
                    >
                      <span className="truncate" style={{ flex: 1, textAlign: 'left' }}>
                        {pl.name} ({pl.tracks.length})
                      </span>
                      {already && <Check size={16} className="accent-icon" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
