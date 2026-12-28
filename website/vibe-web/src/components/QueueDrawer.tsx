import React from 'react';
import { ListOrdered, Trash2, X } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { formatDuration } from '../utils/format';
import { SongArtwork } from './SongArtwork';

export const QueueDrawer: React.FC = () => {
  const { isQueueOpen, setQueueOpen, playback, playTrack, removeFromQueue, clearQueue } =
    usePlayer();
  const { queue, queueIndex } = playback;

  if (!isQueueOpen) return null;

  return (
    <aside className="side-drawer" aria-label="Up Next Queue">
      <div className="drawer-header">
        <div className="drawer-title-group">
          <ListOrdered size={18} className="accent-icon" />
          <h3>Up Next ({queue.length})</h3>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {queue.length > 1 && (
            <button type="button" className="text-btn" onClick={clearQueue}>
              Clear
            </button>
          )}
          <button type="button" className="icon-btn" onClick={() => setQueueOpen(false)} aria-label="Close queue">
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="drawer-body">
        {queue.length === 0 ? (
          <div className="empty-state-box">Queue is empty. Use ... → Add to Queue on any song.</div>
        ) : (
          <div className="queue-list">
            {queue.map((track, idx) => {
              const isCurrent = idx === queueIndex;
              return (
                <div key={`${track.videoId}_${idx}`} className={`queue-row ${isCurrent ? 'active' : ''}`}>
                  <button
                    type="button"
                    className="queue-row-main"
                    onClick={() => void playTrack(track, queue, idx)}
                  >
                    <SongArtwork uri={track.artworkUrl} alt={track.title} size={40} radius={6} />
                    <div className="min-w-0" style={{ flex: 1, textAlign: 'left' }}>
                      <div className={`truncate ${isCurrent ? 'accent-text' : ''}`}>{track.title}</div>
                      <div className="truncate text-sub">
                        {track.artist} • {formatDuration(track.durationSec)}
                      </div>
                    </div>
                  </button>
                  {!isCurrent && (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => removeFromQueue(idx)}
                      aria-label="Remove from queue"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
};
