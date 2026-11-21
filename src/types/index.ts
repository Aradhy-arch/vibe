export interface Track {
  videoId: string;
  title: string;
  artist: string;
  artworkUrl: string;
  durationSec: number;
  streamUrl?: string | null;
}

export interface Playlist {
  id: string;
  name: string;
  createdAt: number;
  trackCount?: number;
  totalDurationSec?: number;
  artworkPreviews?: string[];
}

export interface PlaylistTrack {
  id: string;
  playlistId: string;
  videoId: string;
  title: string;
  artist: string;
  artworkUrl: string;
  durationSec: number;
  position: number;
}

export interface RecentTrack {
  videoId: string;
  title: string;
  artist: string;
  artworkUrl: string;
  durationSec: number;
  playedAt: number;
}

export interface DismissedTrack {
  videoId: string;
  dismissedAt: number;
}

export interface StreamCacheItem {
  videoId: string;
  streamUrl: string;
  expiresAt: number;
}

export type SeekStep = 5 | 10 | 15;

export interface AppSettings {
  keepPlayingOnClose: boolean;
  seekStep: SeekStep;
  smartAudioMatch: boolean;
  loopEnabled: boolean;
}

export interface PlaybackState {
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  currentTrack: Track | null;
  queueIndex: number;
  loopMode: boolean;
}
