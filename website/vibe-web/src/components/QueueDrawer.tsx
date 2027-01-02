import React from 'react';
import { ListOrdered, X } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { DraggableQueueList } from './DraggableQueueList';

export const QueueDrawer: React.FC = () => {
  const {
    isQueueOpen,
    setQueueOpen,
    playback,
    playTrack,
    removeFromQueue,
    reorderQueue,
    clearQueue,
  } = usePlayer();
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
          <button
            type="button"
            className="icon-btn"
            onClick={() => setQueueOpen(false)}
            aria-label="Close queue"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="drawer-body">
        {queue.length === 0 ? (
          <div className="empty-state-box">Queue is empty. Use ... → Add to Queue on any song.</div>
        ) : (
          <DraggableQueueList
            tracks={queue}
            baseQueueIndex={0}
            activeQueueIndex={queueIndex}
            compact
            onPlayTrack={(track, idx) => void playTrack(track, queue, idx)}
            onReorder={reorderQueue}
            onRemove={removeFromQueue}
          />
        )}
      </div>
    </aside>
  );
};
