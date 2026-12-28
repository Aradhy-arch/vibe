import {
  BackupDismissedTrack,
  BackupTasteEntry,
  LikedTrack,
  Playlist,
  RecentTrack,
  SeekStep,
  Track,
} from '../types';

const KEYS = {
  ONBOARDING_DONE: 'vibe_onboarding_done',
  PLAYLISTS: 'vibe_web_playlists',
  LIKED: 'vibe_web_liked_tracks',
  RECENTS: 'vibe_web_recent_tracks',
  QUEUE: 'vibe_web_queue',
  QUEUE_INDEX: 'vibe_web_queue_index',
  CURRENT_TRACK: 'vibe_web_current_track',
  VOLUME: 'vibe_web_volume',
  CHRISTMAS: 'vibe_web_christmas_theme',
  SEEK_STEP: 'vibe_web_seek_step',
  SMART_AUDIO_MATCH: 'vibe_web_smart_audio_match',
  DISPLAY_NAME: 'vibe_web_display_name',
  LAST_SYNCED_AT: 'vibe_web_last_synced_at',
  DISMISSED: 'vibe_web_dismissed_tracks',
  TASTE_PROFILE: 'vibe_web_taste_profile',
  ONBOARDING_PREFS: 'vibe_web_onboarding_prefs',
  CLOUD_CONFLICT_RESOLVED_PREFIX: 'vibe_web_cloud_conflict_resolved_',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function isOnboardingDone(): boolean {
  try {
    return localStorage.getItem(KEYS.ONBOARDING_DONE) === 'true';
  } catch {
    return true;
  }
}

export function markOnboardingDone(): void {
  try {
    localStorage.setItem(KEYS.ONBOARDING_DONE, 'true');
  } catch {}
}

export function loadPlaylists(): Playlist[] {
  return readJson<Playlist[]>(KEYS.PLAYLISTS, []);
}

export function savePlaylists(playlists: Playlist[]): void {
  writeJson(KEYS.PLAYLISTS, playlists);
}

export function loadLikedTracks(): LikedTrack[] {
  return readJson<LikedTrack[]>(KEYS.LIKED, []);
}

export function saveLikedTracks(tracks: LikedTrack[]): void {
  writeJson(KEYS.LIKED, tracks);
}

export function loadRecentTracks(): RecentTrack[] {
  return readJson<RecentTrack[]>(KEYS.RECENTS, []);
}

export function saveRecentTracks(tracks: RecentTrack[]): void {
  writeJson(KEYS.RECENTS, tracks.slice(0, 30));
}

export function clearStoredRecentTracks(): void {
  writeJson(KEYS.RECENTS, []);
}

export function loadQueueState(): { queue: Track[]; queueIndex: number; currentTrack: Track | null } {
  const queue = readJson<Track[]>(KEYS.QUEUE, []);
  const rawIdx = readJson<number>(KEYS.QUEUE_INDEX, -1);
  const currentTrack = readJson<Track | null>(KEYS.CURRENT_TRACK, null);
  const queueIndex =
    queue.length > 0 && rawIdx >= 0 && rawIdx < queue.length ? rawIdx : currentTrack ? 0 : -1;
  return { queue, queueIndex, currentTrack };
}

export function saveQueueState(queue: Track[], queueIndex: number, currentTrack: Track | null): void {
  writeJson(KEYS.QUEUE, queue);
  writeJson(KEYS.QUEUE_INDEX, queueIndex);
  writeJson(KEYS.CURRENT_TRACK, currentTrack);
}

export function loadVolume(): number {
  const raw = readJson<number>(KEYS.VOLUME, 0.85);
  return Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0.85;
}

export function saveVolume(volume: number): void {
  writeJson(KEYS.VOLUME, Math.min(1, Math.max(0, volume)));
}

export function loadChristmasTheme(): boolean {
  return readJson<boolean>(KEYS.CHRISTMAS, true);
}

export function saveChristmasTheme(enabled: boolean): void {
  writeJson(KEYS.CHRISTMAS, enabled);
}

export function loadSeekStep(): SeekStep {
  const val = readJson<number>(KEYS.SEEK_STEP, 5);
  return val === 10 || val === 15 ? val : 5;
}

export function saveSeekStep(step: SeekStep): void {
  writeJson(KEYS.SEEK_STEP, step);
}

export function loadSmartAudioMatch(): boolean {
  return readJson<boolean>(KEYS.SMART_AUDIO_MATCH, true);
}

export function saveSmartAudioMatch(enabled: boolean): void {
  writeJson(KEYS.SMART_AUDIO_MATCH, enabled);
}

export function loadDisplayName(): string {
  return localStorage.getItem(KEYS.DISPLAY_NAME) || '';
}

export function saveDisplayName(name: string): void {
  try {
    localStorage.setItem(KEYS.DISPLAY_NAME, name.trim());
  } catch {}
}

export function loadLastSyncedAt(): string | null {
  return localStorage.getItem(KEYS.LAST_SYNCED_AT);
}

export function saveLastSyncedAt(iso: string | null): void {
  try {
    if (iso) localStorage.setItem(KEYS.LAST_SYNCED_AT, iso);
    else localStorage.removeItem(KEYS.LAST_SYNCED_AT);
  } catch {}
}

export interface CloudConflictResolutionRecord {
  resolvedAt: number;
  cloudUpdatedAt: string | null;
}

export function getCloudConflictResolved(userId: string): CloudConflictResolutionRecord | null {
  try {
    const raw = localStorage.getItem(`${KEYS.CLOUD_CONFLICT_RESOLVED_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CloudConflictResolutionRecord;
    if (typeof parsed?.resolvedAt !== 'number') return null;
    return {
      resolvedAt: parsed.resolvedAt,
      cloudUpdatedAt: typeof parsed.cloudUpdatedAt === 'string' ? parsed.cloudUpdatedAt : null,
    };
  } catch {
    return null;
  }
}

export function markCloudConflictResolved(userId: string, cloudUpdatedAt?: string | null): void {
  try {
    const payload: CloudConflictResolutionRecord = {
      resolvedAt: Date.now(),
      cloudUpdatedAt: cloudUpdatedAt ?? null,
    };
    localStorage.setItem(`${KEYS.CLOUD_CONFLICT_RESOLVED_PREFIX}${userId}`, JSON.stringify(payload));
  } catch {}
}

export function clearCloudConflictResolved(userId: string): void {
  try {
    localStorage.removeItem(`${KEYS.CLOUD_CONFLICT_RESOLVED_PREFIX}${userId}`);
  } catch {}
}

export function loadDismissedTracks(): BackupDismissedTrack[] {
  return readJson<BackupDismissedTrack[]>(KEYS.DISMISSED, []);
}

export function dismissTrackLocally(videoId: string): void {
  const list = loadDismissedTracks().filter((d) => d.video_id !== videoId);
  list.unshift({ video_id: videoId, dismissed_at: Date.now() });
  writeJson(KEYS.DISMISSED, list);
}

export function undismissTrackLocally(videoId: string): void {
  const list = loadDismissedTracks().filter((d) => d.video_id !== videoId);
  writeJson(KEYS.DISMISSED, list);
}

export function clearDismissedTracksLocally(): void {
  writeJson(KEYS.DISMISSED, []);
}

export function loadTasteProfile(): Record<string, BackupTasteEntry> {
  return readJson<Record<string, BackupTasteEntry>>(KEYS.TASTE_PROFILE, {});
}

export function recordSwipePreferenceLocally(
  artist: string,
  genre: string | undefined,
  isPositive: boolean
): void {
  const profile = loadTasteProfile();
  const now = Date.now();
  if (artist) {
    const prev = profile[artist]?.score || 0;
    profile[artist] = {
      type: 'artist',
      score: prev + (isPositive ? 1.5 : -1.5),
      updated_at: now,
    };
  }
  if (genre) {
    const prev = profile[genre]?.score || 0;
    profile[genre] = {
      type: 'genre',
      score: prev + (isPositive ? 3.0 : -3.0),
      updated_at: now,
    };
  }
  writeJson(KEYS.TASTE_PROFILE, profile);
}

export function seedPreferenceWeightsLocally(artists: string[], genres: string[]): void {
  const profile = loadTasteProfile();
  const now = Date.now();
  for (const artist of artists) {
    const clean = artist.trim();
    if (!clean) continue;
    const prev = profile[clean]?.score || 0;
    profile[clean] = { type: 'artist', score: Math.max(prev, 3.0), updated_at: now };
  }
  for (const genre of genres) {
    const clean = genre.trim();
    if (!clean) continue;
    const prev = profile[clean]?.score || 0;
    profile[clean] = { type: 'genre', score: Math.max(prev, 3.0), updated_at: now };
  }
  writeJson(KEYS.TASTE_PROFILE, profile);
}

export function saveOnboardingPrefsLocally(prefs: {
  hasCompletedOnboarding: boolean;
  preferredLanguages: string[];
  preferredArtists: string[];
  preferredGenres: string[];
}): void {
  writeJson(KEYS.ONBOARDING_PREFS, prefs);
}

export function loadSyncExtras() {
  return {
    dismissedTracks: loadDismissedTracks(),
    tasteProfile: loadTasteProfile(),
    onboardingPrefs: readJson<{
      hasCompletedOnboarding: boolean;
      preferredLanguages: string[];
      preferredArtists: string[];
      preferredGenres: string[];
    }>(KEYS.ONBOARDING_PREFS, {
      hasCompletedOnboarding: isOnboardingDone(),
      preferredLanguages: [],
      preferredArtists: [],
      preferredGenres: [],
    }),
  };
}

export function saveSyncExtras(extras: {
  dismissedTracks: BackupDismissedTrack[];
  tasteProfile: Record<string, BackupTasteEntry>;
  onboardingPrefs: {
    hasCompletedOnboarding: boolean;
    preferredLanguages: string[];
    preferredArtists: string[];
    preferredGenres: string[];
  };
}): void {
  writeJson(KEYS.DISMISSED, extras.dismissedTracks);
  writeJson(KEYS.TASTE_PROFILE, extras.tasteProfile);
  writeJson(KEYS.ONBOARDING_PREFS, extras.onboardingPrefs);
  if (extras.onboardingPrefs?.hasCompletedOnboarding) {
    markOnboardingDone();
  }
}
