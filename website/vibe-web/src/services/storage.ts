import {
  BackupDismissedTrack,
  BackupTasteEntry,
  DOWNLOADS_PLAYLIST_ID,
  DownloadedTrack,
  LIKED_PLAYLIST_ID,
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
  DOWNLOADED: 'vibe_web_downloaded_tracks',
  PINNED_PLAYLISTS: 'vibe_web_pinned_playlists',
  RECENTS: 'vibe_web_recent_tracks',
  CACHED_RECS: 'vibe_web_cached_recommendations',
  QUEUE: 'vibe_web_queue',
  QUEUE_INDEX: 'vibe_web_queue_index',
  CURRENT_TRACK: 'vibe_web_current_track',
  VOLUME: 'vibe_web_volume',
  SEASONAL_THEME: 'vibe_web_new_year_2027_theme',
  SEEK_STEP: 'vibe_web_seek_step',
  SMART_AUDIO_MATCH: 'vibe_web_smart_audio_match',
  DISPLAY_NAME: 'vibe_web_display_name',
  LAST_SYNCED_AT: 'vibe_web_last_synced_at',
  DISMISSED: 'vibe_web_dismissed_tracks',
  TASTE_PROFILE: 'vibe_web_taste_profile',
  ONBOARDING_PREFS: 'vibe_web_onboarding_prefs',
  CLOUD_CONFLICT_RESOLVED_PREFIX: 'vibe_web_cloud_conflict_resolved_',
};

// In-memory cache prevents repeated JSON.parse overhead for large (98+ track) playlists
let playlistsCache: Playlist[] | null = null;
let likedCache: LikedTrack[] | null = null;
let downloadedCache: DownloadedTrack[] | null = null;
let recentsCache: RecentTrack[] | null = null;
let pinnedCache: string[] | null = null;

// Lightweight IndexedDB mirror for large playlists exceeding localStorage limits
const IDB_NAME = 'vibe_web_local_db';
const IDB_STORE = 'kv';

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(key: string, value: unknown): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openIdb();
  if (!db) return null;
  try {
    return await new Promise<T | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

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
  } catch {
    // Quota exceeded or private mode — IndexedDB mirror still handles large payloads
  }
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
  if (playlistsCache) return playlistsCache;
  const parsed = readJson<Playlist[]>(KEYS.PLAYLISTS, []);
  const clean = Array.isArray(parsed)
    ? parsed.filter((pl) => pl && pl.id !== LIKED_PLAYLIST_ID && pl.id !== DOWNLOADS_PLAYLIST_ID)
    : [];
  playlistsCache = clean;
  return clean;
}

export function savePlaylists(playlists: Playlist[]): void {
  const clean = playlists.filter(
    (pl) => pl && pl.id !== LIKED_PLAYLIST_ID && pl.id !== DOWNLOADS_PLAYLIST_ID
  );
  playlistsCache = clean;
  writeJson(KEYS.PLAYLISTS, clean);
  void idbPut(KEYS.PLAYLISTS, clean);
}

export function loadLikedTracks(): LikedTrack[] {
  if (likedCache) return likedCache;
  const parsed = readJson<LikedTrack[]>(KEYS.LIKED, []);
  likedCache = Array.isArray(parsed) ? parsed : [];
  return likedCache;
}

export function saveLikedTracks(tracks: LikedTrack[]): void {
  likedCache = tracks;
  writeJson(KEYS.LIKED, tracks);
  void idbPut(KEYS.LIKED, tracks);
}

export function loadDownloadedTracks(): DownloadedTrack[] {
  if (downloadedCache) return downloadedCache;
  const parsed = readJson<DownloadedTrack[]>(KEYS.DOWNLOADED, []);
  downloadedCache = Array.isArray(parsed) ? parsed : [];
  return downloadedCache;
}

export function saveDownloadedTracks(tracks: DownloadedTrack[]): void {
  downloadedCache = tracks;
  writeJson(KEYS.DOWNLOADED, tracks);
  void idbPut(KEYS.DOWNLOADED, tracks);
}

export function loadPinnedPlaylistIds(): string[] {
  if (pinnedCache) return pinnedCache;
  const parsed = readJson<string[]>(KEYS.PINNED_PLAYLISTS, []);
  const clean = Array.isArray(parsed)
    ? parsed.filter((id) => typeof id === 'string' && id !== LIKED_PLAYLIST_ID && id !== DOWNLOADS_PLAYLIST_ID)
    : [];
  pinnedCache = clean;
  return clean;
}

export function savePinnedPlaylistIds(ids: string[]): void {
  const clean = Array.from(
    new Set(ids.filter((id) => typeof id === 'string' && id !== LIKED_PLAYLIST_ID && id !== DOWNLOADS_PLAYLIST_ID))
  );
  pinnedCache = clean;
  writeJson(KEYS.PINNED_PLAYLISTS, clean);
}

export function loadRecentTracks(): RecentTrack[] {
  if (recentsCache) return recentsCache;
  const parsed = readJson<RecentTrack[]>(KEYS.RECENTS, []);
  recentsCache = Array.isArray(parsed) ? parsed : [];
  return recentsCache;
}

export function saveRecentTracks(tracks: RecentTrack[]): void {
  const next = tracks.slice(0, 30);
  recentsCache = next;
  writeJson(KEYS.RECENTS, next);
  void idbPut(KEYS.RECENTS, next);
}

export function clearStoredRecentTracks(): void {
  recentsCache = [];
  writeJson(KEYS.RECENTS, []);
  void idbPut(KEYS.RECENTS, []);
}

export function loadCachedRecommendations(): Track[] {
  const parsed = readJson<Track[]>(KEYS.CACHED_RECS, []);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveCachedRecommendations(tracks: Track[]): void {
  writeJson(KEYS.CACHED_RECS, tracks.slice(0, 30));
}

export async function restoreLargeCollectionsFromIdbIfEmpty(): Promise<{
  playlists: Playlist[] | null;
  likedTracks: LikedTrack[] | null;
  downloadedTracks: DownloadedTrack[] | null;
  recentTracks: RecentTrack[] | null;
}> {
  const out: {
    playlists: Playlist[] | null;
    likedTracks: LikedTrack[] | null;
    downloadedTracks: DownloadedTrack[] | null;
    recentTracks: RecentTrack[] | null;
  } = {
    playlists: null,
    likedTracks: null,
    downloadedTracks: null,
    recentTracks: null,
  };

  if (loadPlaylists().length === 0) {
    const idbPlaylists = await idbGet<Playlist[]>(KEYS.PLAYLISTS);
    if (Array.isArray(idbPlaylists) && idbPlaylists.length > 0) {
      playlistsCache = idbPlaylists;
      writeJson(KEYS.PLAYLISTS, idbPlaylists);
      out.playlists = idbPlaylists;
    }
  }
  if (loadLikedTracks().length === 0) {
    const idbLiked = await idbGet<LikedTrack[]>(KEYS.LIKED);
    if (Array.isArray(idbLiked) && idbLiked.length > 0) {
      likedCache = idbLiked;
      writeJson(KEYS.LIKED, idbLiked);
      out.likedTracks = idbLiked;
    }
  }
  if (loadDownloadedTracks().length === 0) {
    const idbDownloaded = await idbGet<DownloadedTrack[]>(KEYS.DOWNLOADED);
    if (Array.isArray(idbDownloaded) && idbDownloaded.length > 0) {
      downloadedCache = idbDownloaded;
      writeJson(KEYS.DOWNLOADED, idbDownloaded);
      out.downloadedTracks = idbDownloaded;
    }
  }
  if (loadRecentTracks().length === 0) {
    const idbRecents = await idbGet<RecentTrack[]>(KEYS.RECENTS);
    if (Array.isArray(idbRecents) && idbRecents.length > 0) {
      recentsCache = idbRecents;
      writeJson(KEYS.RECENTS, idbRecents);
      out.recentTracks = idbRecents;
    }
  }
  return out;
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

export function loadNewYearTheme(): boolean {
  return readJson<boolean>(KEYS.SEASONAL_THEME, true);
}

export function saveNewYearTheme(enabled: boolean): void {
  writeJson(KEYS.SEASONAL_THEME, enabled);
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
  try {
    return localStorage.getItem(KEYS.DISPLAY_NAME) || '';
  } catch {
    return '';
  }
}

export function saveDisplayName(name: string): void {
  try {
    localStorage.setItem(KEYS.DISPLAY_NAME, name.trim());
  } catch {}
}

export function loadLastSyncedAt(): string | null {
  try {
    return localStorage.getItem(KEYS.LAST_SYNCED_AT);
  } catch {
    return null;
  }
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
  writeJson(KEYS.ONBOARDING_PREFS, {
    hasCompletedOnboarding: Boolean(extras.onboardingPrefs?.hasCompletedOnboarding),
    preferredLanguages: extras.onboardingPrefs?.preferredLanguages || [],
    preferredArtists: extras.onboardingPrefs?.preferredArtists || [],
    preferredGenres: extras.onboardingPrefs?.preferredGenres || [],
  });
  if (extras.onboardingPrefs?.hasCompletedOnboarding) {
    markOnboardingDone();
  }
}
