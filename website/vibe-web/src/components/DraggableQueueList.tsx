import React, { useRef, useState } from 'react';
import { ChevronDown, ChevronUp, GripVertical, X } from 'lucide-react';
import { Track } from '../types';
import { formatDuration } from '../utils/format';
import { SongArtwork } from './SongArtwork';

interface DraggableQueueListProps {
  tracks: Track[];
  baseQueueIndex: number;
  activeQueueIndex?: number;
  compact?: boolean;
  onPlayTrack: (track: Track, actualIndex: number) => void;
  onReorder: (fromActualIndex: number, toActualIndex: number) => void;
  onRemove: (actualIndex: number) => void;
}

export const DraggableQueueList: React.FC<DraggableQueueListProps> = ({
  tracks,
  baseQueueIndex,
  activeQueueIndex = -1,
  compact = false,
  onPlayTrack,
  onReorder,
  onRemove,
}) => {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const pointerStateRef = useRef<{
    active: boolean;
    fromIdx: number;
    currentHoverIdx: number;
    pointerId: number;
  } | null>(null);

  const findTargetIndexFromY = (clientY: number, fallbackIdx: number): number => {
    for (let i = 0; i < tracks.length; i += 1) {
      const el = rowRefs.current[i];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (clientY >= rect.top && clientY <= rect.bottom) {
        return i;
      }
      if (i === 0 && clientY < rect.top) return 0;
      if (i === tracks.length - 1 && clientY > rect.bottom) return tracks.length - 1;
    }
    return fallbackIdx;
  };

  const handleGripPointerDown = (e: React.PointerEvent<HTMLButtonElement>, idx: number) => {
    if (tracks.length <= 1) return;
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    pointerStateRef.current = {
      active: true,
      fromIdx: idx,
      currentHoverIdx: idx,
      pointerId: e.pointerId,
    };
    setDragIndex(idx);
    setHoverIndex(idx);
  };

  const handleGripPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = pointerStateRef.current;
    if (!st || !st.active || st.pointerId !== e.pointerId) return;
    const nextHover = findTargetIndexFromY(e.clientY, st.currentHoverIdx);
    if (nextHover !== st.currentHoverIdx) {
      st.currentHoverIdx = nextHover;
      setHoverIndex(nextHover);
    }
  };

  const finishPointerDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = pointerStateRef.current;
    if (!st || !st.active || st.pointerId !== e.pointerId) return;
    pointerStateRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    if (st.fromIdx !== st.currentHoverIdx) {
      onReorder(baseQueueIndex + st.fromIdx, baseQueueIndex + st.currentHoverIdx);
    }
    setDragIndex(null);
    setHoverIndex(null);
  };

  return (
    <div className={compact ? 'queue-list' : 'up-next-list'}>
      {tracks.map((track, idx) => {
        const actualIdx = baseQueueIndex + idx;
        const isCurrent = actualIdx === activeQueueIndex;
        const isDragging = dragIndex === idx;
        const isDropTarget = hoverIndex === idx && dragIndex !== null && dragIndex !== idx;

        return (
          <div
            key={`${track.videoId}_${idx}`}
            ref={(el) => {
              rowRefs.current[idx] = el;
            }}
            draggable={!isCurrent && tracks.length > 1}
            onDragStart={(e) => {
              if (isCurrent) {
                e.preventDefault();
                return;
              }
              setDragIndex(idx);
              setHoverIndex(idx);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', String(idx));
            }}
            onDragOver={(e) => {
              if (dragIndex === null) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (hoverIndex !== idx) setHoverIndex(idx);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragIndex !== null && dragIndex !== idx) {
                onReorder(baseQueueIndex + dragIndex, baseQueueIndex + idx);
              }
              setDragIndex(null);
              setHoverIndex(null);
            }}
            onDragEnd={() => {
              setDragIndex(null);
              setHoverIndex(null);
            }}
            className={`${compact ? 'queue-row' : 'up-next-row'} ${isCurrent ? 'active' : ''} ${
              isDragging ? 'is-dragging' : ''
            } ${isDropTarget ? 'is-drop-target' : ''}`}
          >
            {!isCurrent && tracks.length > 1 && (
              <button
                type="button"
                className="drag-grip-btn"
                onPointerDown={(e) => handleGripPointerDown(e, idx)}
                onPointerMove={handleGripPointerMove}
                onPointerUp={finishPointerDrag}
                onPointerCancel={finishPointerDrag}
                title="Drag to reorder"
                aria-label={`Drag to reorder ${track.title}`}
              >
                <GripVertical size={16} />
              </button>
            )}

            <button
              type="button"
              className={compact ? 'queue-row-main' : 'up-next-main'}
              onClick={() => onPlayTrack(track, actualIdx)}
            >
              <SongArtwork
                uri={track.artworkUrl}
                alt={track.title}
                size={compact ? 40 : 46}
                radius={compact ? 6 : 8}
              />
              <div className="min-w-0" style={{ flex: 1, textAlign: 'left' }}>
                <div
                  className={`${compact ? '' : 'up-next-title'} truncate ${
                    isCurrent ? 'accent-text' : ''
                  }`}
                >
                  {track.title}
                </div>
                <div className={`${compact ? 'text-sub' : 'up-next-artist'} truncate`}>
                  {compact ? `${track.artist} • ${formatDuration(track.durationSec)}` : track.artist}
                </div>
              </div>
            </button>

            <div className="up-next-actions">
              {!compact && idx > 0 && (
                <button
                  type="button"
                  className="reorder-btn"
                  onClick={() => onReorder(actualIdx, actualIdx - 1)}
                  aria-label="Move up"
                >
                  <ChevronUp size={16} />
                </button>
              )}
              {!compact && idx < tracks.length - 1 && (
                <button
                  type="button"
                  className="reorder-btn"
                  onClick={() => onReorder(actualIdx, actualIdx + 1)}
                  aria-label="Move down"
                >
                  <ChevronDown size={16} />
                </button>
              )}
              {!isCurrent && (
                <button
                  type="button"
                  className="reorder-btn"
                  onClick={() => onRemove(actualIdx)}
                  aria-label="Remove from queue"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
