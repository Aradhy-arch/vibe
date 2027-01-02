import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Heart, MoreVertical, Trash2 } from 'lucide-react';
import { Track } from '../types';
import { formatDuration } from '../utils/format';
import { SongArtwork } from './SongArtwork';

const ROW_HEIGHT = 64;
const ROW_GAP = 4;
const ITEM_STRIDE = ROW_HEIGHT + ROW_GAP;
const VIRTUALIZE_THRESHOLD = 45;
const OVERSCAN = 8;

interface MemoizedTrackRowProps {
  track: Track;
  index: number;
  isCurrent: boolean;
  isLiked: boolean;
  onPlay: (index: number) => void;
  onToggleLike: (track: Track) => void;
  onAction: (track: Track, index: number) => void;
  actionKind?: 'menu' | 'remove';
  actionAriaLabel?: string;
}

export const MemoizedTrackRow = React.memo<MemoizedTrackRowProps>(
  ({
    track,
    index,
    isCurrent,
    isLiked,
    onPlay,
    onToggleLike,
    onAction,
    actionKind = 'menu',
    actionAriaLabel,
  }) => {
    const durationLabel = formatDuration(track.durationSec);

    const handlePlay = useCallback(() => {
      onPlay(index);
    }, [index, onPlay]);

    const handleLike = useCallback(() => {
      onToggleLike(track);
    }, [onToggleLike, track]);

    const handleAction = useCallback(() => {
      onAction(track, index);
    }, [index, onAction, track]);

    return (
      <div className={`detail-track-row virtual-track-row ${isCurrent ? 'active' : ''}`}>
        <button type="button" className="detail-track-main" onClick={handlePlay}>
          <SongArtwork uri={track.artworkUrl} alt={track.title} size={46} radius={8} />
          <div className="min-w-0" style={{ flex: 1, textAlign: 'left' }}>
            <div className={`detail-track-title truncate ${isCurrent ? 'active' : ''}`}>
              {track.title}
            </div>
            <div className="detail-track-artist truncate">
              {track.artist} • {durationLabel}
            </div>
          </div>
        </button>

        <button
          type="button"
          className={`icon-btn track-like-btn ${isLiked ? 'active' : ''}`}
          onClick={handleLike}
          aria-label={isLiked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
        >
          <Heart
            size={17}
            className={isLiked ? 'liked-heart-icon' : ''}
            fill={isLiked ? 'currentColor' : 'none'}
          />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={handleAction}
          aria-label={actionAriaLabel || `More options for ${track.title}`}
        >
          {actionKind === 'remove' ? <Trash2 size={17} /> : <MoreVertical size={18} />}
        </button>
      </div>
    );
  }
);

interface VirtualizedTrackListProps {
  tracks: Track[];
  currentVideoId: string | null | undefined;
  isLiked: (videoId: string) => boolean;
  onPlay: (index: number) => void;
  onToggleLike: (track: Track) => void;
  onAction: (track: Track, index: number) => void;
  actionKind?: 'menu' | 'remove';
  actionAriaLabel?: string;
}

export const VirtualizedTrackList: React.FC<VirtualizedTrackListProps> = ({
  tracks,
  currentVideoId,
  isLiked,
  onPlay,
  onToggleLike,
  onAction,
  actionKind = 'menu',
  actionAriaLabel,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const shouldVirtualize = tracks.length > VIRTUALIZE_THRESHOLD;
  const [range, setRange] = useState<{ start: number; end: number }>({
    start: 0,
    end: Math.min(tracks.length - 1, 24),
  });

  useEffect(() => {
    if (!shouldVirtualize) return;
    const container = containerRef.current;
    if (!container) return;

    const scrollParent = container.closest('.main-scroll') as HTMLElement | null;
    let rafId = 0;

    const computeRange = () => {
      rafId = 0;
      const el = containerRef.current;
      if (!el) return;
      const parentTop = scrollParent ? scrollParent.getBoundingClientRect().top : 0;
      const viewportH = scrollParent ? scrollParent.clientHeight : window.innerHeight;
      const containerTopRelativeToViewport = el.getBoundingClientRect().top - parentTop;
      const visibleTop = Math.max(0, -containerTopRelativeToViewport);
      const visibleBottom = Math.max(0, viewportH - containerTopRelativeToViewport);

      const start = Math.max(0, Math.floor(visibleTop / ITEM_STRIDE) - OVERSCAN);
      const end = Math.min(
        tracks.length - 1,
        Math.ceil(visibleBottom / ITEM_STRIDE) + OVERSCAN
      );

      setRange((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };

    const scheduleCompute = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(computeRange);
    };

    computeRange();
    const target: HTMLElement | Window = scrollParent || window;
    target.addEventListener('scroll', scheduleCompute, { passive: true });
    window.addEventListener('resize', scheduleCompute, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      target.removeEventListener('scroll', scheduleCompute);
      window.removeEventListener('resize', scheduleCompute);
    };
  }, [shouldVirtualize, tracks.length]);

  const visibleSlice = useMemo(() => {
    if (!shouldVirtualize) {
      return { start: 0, items: tracks };
    }
    const safeStart = Math.max(0, Math.min(range.start, tracks.length - 1));
    const safeEnd = Math.max(safeStart, Math.min(range.end, tracks.length - 1));
    return {
      start: safeStart,
      items: tracks.slice(safeStart, safeEnd + 1),
    };
  }, [range.end, range.start, shouldVirtualize, tracks]);

  if (!shouldVirtualize) {
    return (
      <div className="detail-track-list">
        {tracks.map((track, idx) => (
          <MemoizedTrackRow
            key={`${track.videoId}_${idx}`}
            track={track}
            index={idx}
            isCurrent={currentVideoId === track.videoId}
            isLiked={isLiked(track.videoId)}
            onPlay={onPlay}
            onToggleLike={onToggleLike}
            onAction={onAction}
            actionKind={actionKind}
            actionAriaLabel={actionAriaLabel}
          />
        ))}
      </div>
    );
  }

  const totalHeight = Math.max(0, tracks.length * ITEM_STRIDE - ROW_GAP);

  return (
    <div
      ref={containerRef}
      className="virtual-list-shell"
      style={{ height: totalHeight, position: 'relative' }}
    >
      <div
        className="detail-track-list"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          transform: `translate3d(0, ${visibleSlice.start * ITEM_STRIDE}px, 0)`,
        }}
      >
        {visibleSlice.items.map((track, localIdx) => {
          const idx = visibleSlice.start + localIdx;
          return (
            <MemoizedTrackRow
              key={`${track.videoId}_${idx}`}
              track={track}
              index={idx}
              isCurrent={currentVideoId === track.videoId}
              isLiked={isLiked(track.videoId)}
              onPlay={onPlay}
              onToggleLike={onToggleLike}
              onAction={onAction}
              actionKind={actionKind}
              actionAriaLabel={actionAriaLabel}
            />
          );
        })}
      </div>
    </div>
  );
};
