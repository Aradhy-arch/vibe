import { Track } from '../types';

export function formatDuration(sec: number): string {
  const safe = Number.isFinite(sec) && sec > 0 ? sec : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function formatMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0:00';
  return formatDuration(ms / 1000);
}

export function formatTotalDuration(tracks: Track[]): string {
  const totalSec = tracks.reduce((sum, t) => sum + (Number.isFinite(t.durationSec) ? t.durationSec : 0), 0);
  if (totalSec <= 0) return '0 min';
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${Math.max(1, mins)} min`;
}

export function isMosaicUrl(url: string | null | undefined): boolean {
  return typeof url === 'string' && url.toLowerCase().includes('mosaic.scdn.co');
}

export function sanitizeTrackArtwork(url: string | null | undefined, videoId?: string): string {
  const clean = typeof url === 'string' ? url.trim() : '';
  if (clean && !isMosaicUrl(clean)) {
    return clean;
  }
  if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  }
  return '';
}

/**
 * Returns up to 4 deduplicated valid artwork URLs for a playlist cover.
 * Matches Android PlaylistDetailScreen heroArtworks behavior.
 */
export function getDeduplicatedHeroArtworks(tracks: Track[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const t of tracks) {
    const uri = typeof t.artworkUrl === 'string' ? t.artworkUrl.trim() : '';
    if (!uri || isMosaicUrl(uri) || seen.has(uri)) continue;
    seen.add(uri);
    result.push(uri);
    if (result.length >= 4) break;
  }
  return result;
}
