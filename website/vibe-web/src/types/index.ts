export interface Track {
  videoId: string;
  title: string;
  artist: string;
  artworkUrl: string;
  durationSec: number;
  streamUrl?: string | null;
  genre?: string;
  moodValence?: number;
  isExploratory?: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  createdAt: number;
  tracks: Track[];
}

export interface LikedTrack extends Track {
  likedAt: number;
}

export interface DownloadedTrack extends Track {
  downloadedAt: number;
  cachedAudio?: boolean;
}

export interface RecentTrack extends Track {
  playedAt: number;
}

export const LIKED_PLAYLIST_ID = '__liked__';
export const DOWNLOADS_PLAYLIST_ID = '__downloads__';

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

export interface BackupPlaylistItem {
  name: string;
  created_at: number;
  tracks: Track[];
}

export interface BackupLikedTrack extends Track {
  liked_at: number;
}

export interface BackupDismissedTrack {
  video_id: string;
  dismissed_at: number;
}

export interface BackupTasteEntry {
  type: string;
  score: number;
  updated_at: number;
}

export interface CloudBackupSnapshot {
  user_id?: string;
  display_name: string;
  playlists: BackupPlaylistItem[];
  liked_tracks: BackupLikedTrack[];
  dismissed_tracks: BackupDismissedTrack[];
  onboarding_prefs: {
    hasCompletedOnboarding: boolean;
    preferredLanguages: string[];
    preferredArtists: string[];
    preferredGenres: string[];
    homeRecentHistory?: RecentTrack[];
    pinnedPlaylistNames?: string[];
  };
  taste_profile: Record<string, BackupTasteEntry>;
  updated_at?: string;
}

export type ActiveTab = 'home' | 'search' | 'library';
export type SeekStep = 5 | 10 | 15;
export type SleepTimerMode = 'off' | 'countdown' | 'end_of_track';

export interface ToastData {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export interface PlaybackProgressState {
  positionMs: number;
  durationMs: number;
}

export interface PlaybackState {
  isPlaying: boolean;
  isLoading: boolean;
  currentTrack: Track | null;
  queue: Track[];
  queueIndex: number;
  volume: number;
  loopMode: boolean;
  errorMessage: string | null;
}
