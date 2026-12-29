import React, { useEffect, useRef, useState } from 'react';
import { Heart, ListPlus, Music, Play, Trash2 } from 'lucide-react';
import { Track } from '../types';
import { formatDuration } from '../utils/format';

interface SwipeableRecommendCardProps {
  track: Track;
  isTopCard: boolean;
  swipeRightMode: 'queue' | 'like';
  onSwipeLeft: (track: Track) => void;
  onSwipeRight: (track: Track) => void;
  onTap: (track: Track) => void;
}

const SWIPE_THRESHOLD = 105;

export const SwipeableRecommendCard: React.FC<SwipeableRecommendCardProps> = ({
  track,
  isTopCard,
  swipeRightMode,
  onSwipeLeft,
  onSwipeRight,
  onTap,
}) => {
  const [dragX, setDragX] = useState(0);
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [flyDir, setFlyDir] = useState<'left' | 'right' | null>(null);
  const [imgError, setImgError] = useState(false);

  const startRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const movedRef = useRef(false);
  const triggeredRef = useRef(false);
  const flyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (flyTimerRef.current !== null) {
      window.clearTimeout(flyTimerRef.current);
      flyTimerRef.current = null;
    }
    setDragX(0);
    setDragY(0);
    setIsDragging(false);
    setFlyDir(null);
    setImgError(false);
    startRef.current = null;
    movedRef.current = false;
    triggeredRef.current = false;
    return () => {
      if (flyTimerRef.current !== null) {
        window.clearTimeout(flyTimerRef.current);
        flyTimerRef.current = null;
      }
    };
  }, [track.videoId]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isTopCard || triggeredRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    startRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    movedRef.current = false;
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isTopCard || !startRef.current || triggeredRef.current) return;
    const dx = e.clientX - startRef.current.x;
    const dy = (e.clientY - startRef.current.y) * 0.22;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
      movedRef.current = true;
    }
    setDragX(dx);
    setDragY(dy);
  };

  const finishDrag = () => {
    if (!isTopCard || !startRef.current || triggeredRef.current) return;
    startRef.current = null;
    setIsDragging(false);

    if (dragX < -SWIPE_THRESHOLD) {
      triggeredRef.current = true;
      setFlyDir('left');
      flyTimerRef.current = window.setTimeout(() => onSwipeLeft(track), 220);
      return;
    }

    if (dragX > SWIPE_THRESHOLD) {
      triggeredRef.current = true;
      setFlyDir('right');
      flyTimerRef.current = window.setTimeout(() => onSwipeRight(track), 220);
      return;
    }

    if (!movedRef.current) {
      setDragX(0);
      setDragY(0);
      onTap(track);
      return;
    }

    setDragX(0);
    setDragY(0);
  };

  const tx = flyDir === 'left' ? -460 : flyDir === 'right' ? 460 : dragX;
  const ty = flyDir ? dragY + 12 : dragY;
  const rot = Math.max(-14, Math.min(14, tx * 0.045));
  const rightAlpha = Math.max(0, Math.min(0.94, (tx - 20) / (SWIPE_THRESHOLD - 20)));
  const leftAlpha = Math.max(0, Math.min(0.94, (-tx - 20) / (SWIPE_THRESHOLD - 20)));

  return (
    <div
      className={`recommend-card ${isTopCard ? 'top-card' : ''} ${isDragging ? 'dragging' : ''}`}
      style={{
        transform: `translate3d(${tx}px, ${ty}px, 0) rotate(${rot}deg)`,
        transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      role="button"
      tabIndex={isTopCard ? 0 : -1}
      onKeyDown={(e) => {
        if (!isTopCard) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onTap(track);
        } else if (e.key === 'ArrowLeft') {
          onSwipeLeft(track);
        } else if (e.key === 'ArrowRight') {
          onSwipeRight(track);
        }
      }}
      aria-label={`${track.title} by ${track.artist}. Drag right to ${
        swipeRightMode === 'like' ? 'like' : 'queue'
      }, left to skip, or click to play.`}
    >
      {!imgError && track.artworkUrl ? (
        <img
          src={track.artworkUrl}
          alt={track.title}
          className="recommend-card-img"
          draggable={false}
          onError={() => setImgError(true)}
        />
      ) : (
        <div className="recommend-card-fallback">
          <Music size={58} className="accent-icon" />
        </div>
      )}

      <div className="recommend-card-gradient" />

      <div className="recommend-top-pills">
        <span className="genre-pill">
          {track.genre || (track.isExploratory ? 'Explore' : 'Picked for you')}
        </span>
        <span className="duration-pill">{formatDuration(track.durationSec)}</span>
      </div>

      <div className="recommend-overlay-meta">
        <div className="min-w-0" style={{ flex: 1 }}>
          <div className="recommend-title truncate">{track.title}</div>
          <div className="recommend-artist truncate">{track.artist}</div>
        </div>
        <span className="recommend-play-circle">
          <Play size={18} fill="currentColor" style={{ marginLeft: 2 }} />
        </span>
      </div>

      {rightAlpha > 0.02 && (
        <div className="swipe-overlay swipe-overlay-right" style={{ opacity: rightAlpha }}>
          <div className="swipe-overlay-pill right">
            {swipeRightMode === 'like' ? (
              <Heart size={18} fill="currentColor" />
            ) : (
              <ListPlus size={18} />
            )}
            <span>{swipeRightMode === 'like' ? 'I LIKE THIS' : 'ADD TO QUEUE'}</span>
          </div>
        </div>
      )}

      {leftAlpha > 0.02 && (
        <div className="swipe-overlay swipe-overlay-left" style={{ opacity: leftAlpha }}>
          <div className="swipe-overlay-pill left">
            <Trash2 size={18} />
            <span>SKIP</span>
          </div>
        </div>
      )}
    </div>
  );
};
