import React from 'react';
import { ArrowDownToLine, Heart } from 'lucide-react';

interface CollectionBadgeProps {
  size?: number;
  radius?: number;
  iconSize?: number;
}

export const LikedSongsBadge: React.FC<CollectionBadgeProps> = React.memo(
  ({ size = 54, radius = 12, iconSize }) => {
    const resolvedIconSize = iconSize ?? Math.max(18, Math.round(size * 0.42));
    return (
      <div
        className="collection-badge collection-badge-liked"
        style={{ width: size, height: size, borderRadius: radius }}
        aria-hidden="true"
      >
        <Heart size={resolvedIconSize} color="#FFFFFF" fill="#FFFFFF" />
      </div>
    );
  }
);

export const DownloadsBadge: React.FC<CollectionBadgeProps> = React.memo(
  ({ size = 54, radius = 12, iconSize }) => {
    const resolvedIconSize = iconSize ?? Math.max(18, Math.round(size * 0.42));
    return (
      <div
        className="collection-badge collection-badge-downloads"
        style={{ width: size, height: size, borderRadius: radius }}
        aria-hidden="true"
      >
        <ArrowDownToLine size={resolvedIconSize} color="#FFFFFF" strokeWidth={2.4} />
      </div>
    );
  }
);
