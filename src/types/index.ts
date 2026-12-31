export interface Track {
  videoId: string;
  title: string;
  artist: string;
  artworkUrl: string;
  durationSec: number;
  streamUrl?: string | null;
  genre?: string;
  localUri?: string;
  moodValence?: number; // 0.0 (sad/melancholic) to 1.0 (happy/uplifting)
  isExploratory?: boolean; // True if this track is the 1-in-3 exploration card
  explanation?: string; // Natural language rationale explaining why this track was recommended
}

export interface DownloadedTrack {
  videoId: string;
  title: string;
  artist: string;
  artworkUrl: string;
  localUri: string;
  localArtworkUri?: string;
  localLyricsUri?: string;
  durationSec: number;
  downloadedAt: number;
}

export const LIKED_SONGS_PLAYLIST_ID = '__liked_songs__';
export const DOWNLOADS_PLAYLIST_ID = '__downloaded_songs__';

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
  newYearTheme: boolean;
  pinLikedToHome: boolean;
  pinDownloadsToHome: boolean;
  pinnedPlaylistIds: string[];
}

export interface PlaybackState {
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  currentTrack: Track | null;
  queueIndex: number;
  loopMode: boolean;
}

export interface AppProfile {
  hasCompletedOnboarding: boolean;
  displayName: string;
  preferredLanguages: string[];
  preferredArtists: string[];
  preferredGenres: string[];
  googleUserId: string | null;
  lastSyncedAt: string | null;
}
