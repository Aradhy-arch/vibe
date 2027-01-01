import * as SQLite from 'expo-sqlite';
import { AppProfile, AppSettings, DismissedTrack, DownloadedTrack, Playlist, PlaylistTrack, RecentTrack, SeekStep, Track } from '../types';

let dbInstance: SQLite.SQLiteDatabase | null = null;
let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

// In-memory local-first caches backed by SQLite
let playlistsMemoryCache: Playlist[] | null = null;
const playlistTracksMemoryCache = new Map<string, PlaylistTrack[]>();

export function getCachedPlaylistsSync(): Playlist[] | null {
  return playlistsMemoryCache;
}

export function getCachedTracksForPlaylistSync(playlistId: string): PlaylistTrack[] | null {
  return playlistTracksMemoryCache.get(playlistId) ?? null;
}

export function invalidatePlaylistCache(playlistId?: string): void {
  playlistsMemoryCache = null;
  if (playlistId) {
    playlistTracksMemoryCache.delete(playlistId);
  } else {
    playlistTracksMemoryCache.clear();
  }
}

export async function preloadPlaylistTracksCache(): Promise<void> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: string;
    playlist_id: string;
    video_id: string;
    title: string;
    artist: string;
    artwork_url: string;
    duration_sec: number;
    position: number;
  }>(
    'SELECT id, playlist_id, video_id, title, artist, artwork_url, duration_sec, position FROM playlist_tracks ORDER BY playlist_id, position ASC'
  );

  const grouped = new Map<string, PlaylistTrack[]>();
  for (const r of rows) {
    let list = grouped.get(r.playlist_id);
    if (!list) {
      list = [];
      grouped.set(r.playlist_id, list);
    }
    list.push({
      id: r.id,
      playlistId: r.playlist_id,
      videoId: r.video_id,
      title: r.title,
      artist: r.artist,
      artworkUrl: r.artwork_url,
      durationSec: r.duration_sec,
      position: r.position,
    });
  }

  playlistTracksMemoryCache.clear();
  grouped.forEach((tracks, pid) => {
    playlistTracksMemoryCache.set(pid, tracks);
  });
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  if (!dbPromise) {
    dbPromise = (async () => {
      try {
        const db = await SQLite.openDatabaseAsync('vibe.db');
        await initDatabase(db);
        dbInstance = db;
        return db;
      } catch (err) {
        dbPromise = null;
        throw err;
      }
    })();
  }
  return dbPromise;
}

export async function initDatabase(db?: SQLite.SQLiteDatabase): Promise<void> {
  const database = db || (await getDatabase());

  await database.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS playlists (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS playlist_tracks (
      id TEXT PRIMARY KEY,
      playlist_id TEXT NOT NULL,
      video_id TEXT NOT NULL,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      artwork_url TEXT,
      duration_sec INTEGER NOT NULL,
      position INTEGER NOT NULL,
      FOREIGN KEY (playlist_id) REFERENCES playlists (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS recent_tracks (
      video_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      artwork_url TEXT,
      duration_sec INTEGER NOT NULL,
      played_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dismissed_tracks (
      video_id TEXT PRIMARY KEY,
      dismissed_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stream_cache (
      video_id TEXT PRIMARY KEY,
      stream_url TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS downloaded_tracks (
      video_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      artwork_url TEXT,
      local_uri TEXT NOT NULL,
      local_artwork_uri TEXT,
      local_lyrics_uri TEXT,
      duration_sec INTEGER NOT NULL,
      downloaded_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS preference_weights (
      key TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      score REAL NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS liked_tracks (
      video_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      artwork_url TEXT,
      genre TEXT,
      duration_sec INTEGER NOT NULL,
      liked_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      has_completed_onboarding INTEGER NOT NULL DEFAULT 0,
      display_name TEXT DEFAULT '',
      preferred_languages TEXT DEFAULT '[]',
      preferred_artists TEXT DEFAULT '[]',
      preferred_genres TEXT DEFAULT '[]',
      google_user_id TEXT,
      last_synced_at TEXT
    );
    INSERT OR IGNORE INTO app_profile (id, has_completed_onboarding) VALUES (1, 0);
  `);

  // Safely add local_lyrics_uri column to existing downloaded_tracks tables
  try {
    await database.execAsync('ALTER TABLE downloaded_tracks ADD COLUMN local_lyrics_uri TEXT;');
  } catch {
    // Column already exists
  }

  // Safely deduplicate existing playlist_tracks before enforcing unique (playlist_id, video_id)
  try {
    await database.execAsync(`
      DELETE FROM playlist_tracks
      WHERE rowid NOT IN (
        SELECT MIN(rowid) FROM playlist_tracks GROUP BY playlist_id, video_id
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_playlist_tracks_unique
      ON playlist_tracks (playlist_id, video_id);
    `);
  } catch (e) {
    console.warn('Playlist unique index migration warning', e);
  }

  // Initialize default settings if absent
  const existingSettings = await database.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM settings'
  );
  const settingsMap = new Map(existingSettings.map((s) => [s.key, s.value]));

  const defaults: Record<string, string> = {
    keep_playing_on_close: 'false',
    seek_step: '5',
    smart_audio_match: 'true',
    loop_enabled: 'false',
    new_year_2027_theme: 'true',
  };

  for (const [key, val] of Object.entries(defaults)) {
    await database.runAsync('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', [key, val]);
  }

  // One-time migration: default Keep Playing When Closed to OFF for existing installs
  if (!settingsMap.has('migrated_keep_playing_off_v1')) {
    await database.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [
      'keep_playing_on_close',
      'false',
    ]);
    await database.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [
      'migrated_keep_playing_off_v1',
      'true',
    ]);
  }

  // Purge any stale 404 mock URLs from earlier test sessions
  await database.runAsync(
    "DELETE FROM recent_tracks WHERE artwork_url LIKE '%OZRYzH0Q0zA%' OR artwork_url LIKE '%24UMGIM89620%'"
  );

  // Repair legacy mosaic.scdn.co playlist collages mistakenly saved as per-track artwork
  try {
    await database.execAsync(`
      UPDATE playlist_tracks
      SET artwork_url = CASE
        WHEN length(video_id) = 11 AND video_id NOT LIKE 'sp_%'
          THEN 'https://i.ytimg.com/vi/' || video_id || '/hqdefault.jpg'
        ELSE ''
      END
      WHERE artwork_url LIKE '%mosaic.scdn.co%';

      UPDATE recent_tracks
      SET artwork_url = CASE
        WHEN length(video_id) = 11 AND video_id NOT LIKE 'sp_%'
          THEN 'https://i.ytimg.com/vi/' || video_id || '/hqdefault.jpg'
        ELSE ''
      END
      WHERE artwork_url LIKE '%mosaic.scdn.co%';

      UPDATE liked_tracks
      SET artwork_url = CASE
        WHEN length(video_id) = 11 AND video_id NOT LIKE 'sp_%'
          THEN 'https://i.ytimg.com/vi/' || video_id || '/hqdefault.jpg'
        ELSE ''
      END
      WHERE artwork_url LIKE '%mosaic.scdn.co%';

      UPDATE downloaded_tracks
      SET artwork_url = CASE
        WHEN length(video_id) = 11 AND video_id NOT LIKE 'sp_%'
          THEN 'https://i.ytimg.com/vi/' || video_id || '/hqdefault.jpg'
        ELSE ''
      END
      WHERE artwork_url LIKE '%mosaic.scdn.co%';
    `);
  } catch (e) {
    console.warn('Mosaic artwork cleanup warning', e);
  }
}

// ==========================================
// Playlists CRUD
// ==========================================

export async function createPlaylist(name: string): Promise<Playlist> {
  const db = await getDatabase();
  const id = 'pl_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6);
  const createdAt = Date.now();

  await db.runAsync('INSERT INTO playlists (id, name, created_at) VALUES (?, ?, ?)', [
    id,
    name.trim(),
    createdAt,
  ]);

  const created: Playlist = {
    id,
    name: name.trim(),
    createdAt,
    trackCount: 0,
    totalDurationSec: 0,
    artworkPreviews: [],
  };
  playlistTracksMemoryCache.set(id, []);
  playlistsMemoryCache = playlistsMemoryCache ? [created, ...playlistsMemoryCache] : null;
  return created;
}

export async function getPlaylists(): Promise<Playlist[]> {
  const db = await getDatabase();
  const [playlists, allTracks] = await Promise.all([
    db.getAllAsync<{ id: string; name: string; created_at: number }>(
      'SELECT id, name, created_at FROM playlists ORDER BY created_at DESC'
    ),
    db.getAllAsync<{ playlist_id: string; artwork_url: string; duration_sec: number }>(
      'SELECT playlist_id, artwork_url, duration_sec FROM playlist_tracks ORDER BY position ASC'
    ),
  ]);

  const statsByPlaylist = new Map<
    string,
    { trackCount: number; totalDurationSec: number; previews: string[]; previewSet: Set<string> }
  >();

  for (const t of allTracks) {
    let entry = statsByPlaylist.get(t.playlist_id);
    if (!entry) {
      entry = { trackCount: 0, totalDurationSec: 0, previews: [], previewSet: new Set() };
      statsByPlaylist.set(t.playlist_id, entry);
    }
    entry.trackCount += 1;
    entry.totalDurationSec += t.duration_sec || 0;
    if (entry.previews.length < 4 && typeof t.artwork_url === 'string') {
      const url = t.artwork_url.trim();
      if (url.length > 0 && !url.toLowerCase().includes('mosaic.scdn.co') && !entry.previewSet.has(url)) {
        entry.previewSet.add(url);
        entry.previews.push(url);
      }
    }
  }

  const results: Playlist[] = playlists.map((pl) => {
    const stats = statsByPlaylist.get(pl.id);
    return {
      id: pl.id,
      name: pl.name,
      createdAt: pl.created_at,
      trackCount: stats?.trackCount || 0,
      totalDurationSec: stats?.totalDurationSec || 0,
      artworkPreviews: stats?.previews || [],
    };
  });

  playlistsMemoryCache = results;
  return results;
}

export async function renamePlaylist(id: string, newName: string): Promise<void> {
  const db = await getDatabase();
  const trimmed = newName.trim();
  await db.runAsync('UPDATE playlists SET name = ? WHERE id = ?', [trimmed, id]);
  if (playlistsMemoryCache) {
    playlistsMemoryCache = playlistsMemoryCache.map((pl) =>
      pl.id === id ? { ...pl, name: trimmed } : pl
    );
  }
}

export async function deletePlaylist(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM playlist_tracks WHERE playlist_id = ?', [id]);
  await db.runAsync('DELETE FROM playlists WHERE id = ?', [id]);
  playlistTracksMemoryCache.delete(id);
  if (playlistsMemoryCache) {
    playlistsMemoryCache = playlistsMemoryCache.filter((pl) => pl.id !== id);
  }
}

// ==========================================
// Playlist Tracks CRUD
// ==========================================

export async function addTrackToPlaylist(playlistId: string, track: Track): Promise<boolean> {
  if (!playlistId || !track?.videoId) return false;
  const db = await getDatabase();
  const existing = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM playlist_tracks WHERE playlist_id = ? AND video_id = ? LIMIT 1',
    [playlistId, String(track.videoId)]
  );
  if (existing) {
    return false;
  }

  const countRow = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM playlist_tracks WHERE playlist_id = ?',
    [playlistId]
  );
  const position = countRow?.count ?? 0;
  const id = 'pt_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6);
  const safeDuration = Number.isFinite(Number(track.durationSec))
    ? Math.max(0, Math.round(Number(track.durationSec)))
    : 0;

  const result = await db.runAsync(
    `INSERT OR IGNORE INTO playlist_tracks (id, playlist_id, video_id, title, artist, artwork_url, duration_sec, position)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      playlistId,
      String(track.videoId),
      String(track.title || 'Unknown Track'),
      String(track.artist || 'Unknown Artist'),
      String(track.artworkUrl || ''),
      safeDuration,
      position,
    ]
  );
  const inserted = (result.changes ?? 0) > 0;
  if (inserted) {
    const cached = playlistTracksMemoryCache.get(playlistId);
    if (cached) {
      playlistTracksMemoryCache.set(playlistId, [
        ...cached,
        {
          id,
          playlistId,
          videoId: String(track.videoId),
          title: String(track.title || 'Unknown Track'),
          artist: String(track.artist || 'Unknown Artist'),
          artworkUrl: String(track.artworkUrl || ''),
          durationSec: safeDuration,
          position,
        },
      ]);
    }
    playlistsMemoryCache = null;
  }
  return inserted;
}

export async function getPlaylistsContainingTrack(videoId: string): Promise<string[]> {
  if (!videoId) return [];
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ playlist_id: string }>(
    'SELECT DISTINCT playlist_id FROM playlist_tracks WHERE video_id = ?',
    [videoId]
  );
  return rows.map((r) => r.playlist_id);
}

export async function removeTrackFromPlaylist(playlistTrackId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM playlist_tracks WHERE id = ?', [playlistTrackId]);
  playlistTracksMemoryCache.forEach((list, pid) => {
    const filtered = list.filter((t) => t.id !== playlistTrackId);
    if (filtered.length !== list.length) {
      playlistTracksMemoryCache.set(pid, filtered);
    }
  });
  playlistsMemoryCache = null;
}

export async function getTracksForPlaylist(playlistId: string): Promise<PlaylistTrack[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: string;
    playlist_id: string;
    video_id: string;
    title: string;
    artist: string;
    artwork_url: string;
    duration_sec: number;
    position: number;
  }>(
    'SELECT id, playlist_id, video_id, title, artist, artwork_url, duration_sec, position FROM playlist_tracks WHERE playlist_id = ? ORDER BY position ASC',
    [playlistId]
  );

  const mapped = rows.map((r) => ({
    id: r.id,
    playlistId: r.playlist_id,
    videoId: r.video_id,
    title: r.title,
    artist: r.artist,
    artworkUrl: r.artwork_url,
    durationSec: r.duration_sec,
    position: r.position,
  }));
  playlistTracksMemoryCache.set(playlistId, mapped);
  return mapped;
}

export async function reorderPlaylistTracks(playlistId: string, trackIdsInOrder: string[]): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    for (let i = 0; i < trackIdsInOrder.length; i++) {
      await db.runAsync(
        'UPDATE playlist_tracks SET position = ? WHERE id = ? AND playlist_id = ?',
        [i, trackIdsInOrder[i], playlistId]
      );
    }
  });

  const cached = playlistTracksMemoryCache.get(playlistId);
  if (cached) {
    const byId = new Map(cached.map((t) => [t.id, t]));
    const reordered: PlaylistTrack[] = [];
    trackIdsInOrder.forEach((id, i) => {
      const item = byId.get(id);
      if (item) reordered.push({ ...item, position: i });
    });
    if (reordered.length === cached.length) {
      playlistTracksMemoryCache.set(playlistId, reordered);
    } else {
      playlistTracksMemoryCache.delete(playlistId);
    }
  }
}

export async function getAllPlaylistArtists(): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ artist: string }>('SELECT artist FROM playlist_tracks');
  return rows.map((r) => r.artist);
}

// ==========================================
// Recent Tracks
// ==========================================

export async function recordRecentTrack(track: Track): Promise<void> {
  if (!track || !track.videoId) return;
  const db = await getDatabase();
  const playedAt = Date.now();
  const safeDuration = Number.isFinite(Number(track.durationSec))
    ? Math.max(0, Math.round(Number(track.durationSec)))
    : 0;

  await db.runAsync(
    `INSERT INTO recent_tracks (video_id, title, artist, artwork_url, duration_sec, played_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(video_id) DO UPDATE SET
       title = excluded.title,
       artist = excluded.artist,
       artwork_url = excluded.artwork_url,
       duration_sec = excluded.duration_sec,
       played_at = excluded.played_at`,
    [
      String(track.videoId),
      String(track.title || 'Unknown Track'),
      String(track.artist || 'Unknown Artist'),
      String(track.artworkUrl || ''),
      safeDuration,
      playedAt,
    ]
  );

  // Keep recent list clean (max 50 tracks)
  await db.runAsync(`
    DELETE FROM recent_tracks
    WHERE video_id NOT IN (
      SELECT video_id FROM recent_tracks ORDER BY played_at DESC LIMIT 50
    )
  `);
}

export async function getRecentTracks(limit: number = 20): Promise<RecentTrack[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    video_id: string;
    title: string;
    artist: string;
    artwork_url: string;
    duration_sec: number;
    played_at: number;
  }>('SELECT video_id, title, artist, artwork_url, duration_sec, played_at FROM recent_tracks ORDER BY played_at DESC LIMIT ?', [
    limit,
  ]);

  return rows.map((r) => ({
    videoId: r.video_id,
    title: r.title,
    artist: r.artist,
    artworkUrl: r.artwork_url,
    durationSec: r.duration_sec,
    playedAt: r.played_at,
  }));
}

export async function clearRecentTracks(): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM recent_tracks;');
}

// ==========================================
// Dismissed Tracks (Swipe Left Persistence)
// ==========================================

export async function dismissTrack(videoId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    'INSERT OR REPLACE INTO dismissed_tracks (video_id, dismissed_at) VALUES (?, ?)',
    [videoId, Date.now()]
  );
}

export async function getDismissedTrackIds(): Promise<Set<string>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ video_id: string }>('SELECT video_id FROM dismissed_tracks');
  return new Set(rows.map((r) => r.video_id));
}

export async function getAllExcludedTrackIds(): Promise<Set<string>> {
  try {
    const db = await getDatabase();
    const [dismissed, recents, playlists, downloaded, liked] = await Promise.all([
      db.getAllAsync<{ video_id: string }>('SELECT video_id FROM dismissed_tracks'),
      db.getAllAsync<{ video_id: string }>('SELECT video_id FROM recent_tracks'),
      db.getAllAsync<{ video_id: string }>('SELECT video_id FROM playlist_tracks'),
      db.getAllAsync<{ video_id: string }>('SELECT video_id FROM downloaded_tracks'),
      db.getAllAsync<{ video_id: string }>('SELECT video_id FROM liked_tracks'),
    ]);

    const set = new Set<string>();
    dismissed.forEach((r) => set.add(r.video_id));
    recents.forEach((r) => set.add(r.video_id));
    playlists.forEach((r) => set.add(r.video_id));
    downloaded.forEach((r) => set.add(r.video_id));
    liked.forEach((r) => set.add(r.video_id));
    return set;
  } catch (e) {
    console.warn('Failed to get all excluded track ids', e);
    return new Set();
  }
}

export async function clearDismissedTracks(): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM dismissed_tracks');
}

// ==========================================
// Liked Tracks (Crate Digging Positive Taste Signal)
// ==========================================

export async function saveLikedTrack(track: Track): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO liked_tracks (video_id, title, artist, artwork_url, genre, duration_sec, liked_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      track.videoId,
      track.title,
      track.artist,
      track.artworkUrl ?? '',
      track.genre ?? '',
      track.durationSec ?? 0,
      Date.now(),
    ]
  );
}

export async function removeLikedTrack(videoId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM liked_tracks WHERE video_id = ?', [videoId]);
}

export async function getLikedTracks(limit: number = 500): Promise<Track[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    video_id: string;
    title: string;
    artist: string;
    artwork_url: string;
    genre: string;
    duration_sec: number;
  }>('SELECT * FROM liked_tracks ORDER BY liked_at DESC LIMIT ?', [limit]);

  return rows.map((r) => ({
    videoId: r.video_id,
    title: r.title,
    artist: r.artist,
    artworkUrl: r.artwork_url,
    genre: r.genre || undefined,
    durationSec: r.duration_sec,
  }));
}

// ==========================================
// Stream Cache (2-Hour TTL)
// ==========================================

export async function getCachedStreamUrl(videoId: string): Promise<string | null> {
  const db = await getDatabase();
  const now = Date.now();
  const row = await db.getFirstAsync<{ stream_url: string; expires_at: number }>(
    'SELECT stream_url, expires_at FROM stream_cache WHERE video_id = ? AND expires_at > ?',
    [videoId, now]
  );
  return row ? row.stream_url : null;
}

export async function setCachedStreamUrl(
  videoId: string,
  streamUrl: string,
  ttlMs: number = 2 * 60 * 60 * 1000 // 2 hours
): Promise<void> {
  const db = await getDatabase();
  const expiresAt = Date.now() + ttlMs;

  await db.runAsync(
    'INSERT OR REPLACE INTO stream_cache (video_id, stream_url, expires_at) VALUES (?, ?, ?)',
    [videoId, streamUrl, expiresAt]
  );
}

export async function clearCachedStreamUrl(videoId: string): Promise<void> {
  if (!videoId) return;
  const db = await getDatabase();
  await db.runAsync('DELETE FROM stream_cache WHERE video_id = ?', [videoId]);
}

// ==========================================
// Settings Key-Value Store
// ==========================================

export async function getSettings(): Promise<AppSettings> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const map = new Map(rows.map((r) => [r.key, r.value]));

  const keepPlaying = map.get('keep_playing_on_close') === 'true';
  const seekStepVal = parseInt(map.get('seek_step') || '5', 10);
  const seekStep: SeekStep = (seekStepVal === 10 || seekStepVal === 15 ? seekStepVal : 5) as SeekStep;
  const smartAudioMatch = map.get('smart_audio_match') !== 'false';
  const loopEnabled = map.get('loop_enabled') === 'true';
  const newYearTheme = map.get('new_year_2027_theme') !== 'false';
  const pinLikedToHome = map.get('pin_liked_to_home') === 'true';
  const pinDownloadsToHome = map.get('pin_downloads_to_home') === 'true';
  const pinnedPlaylistIds = safeJsonParseArray(map.get('pinned_playlist_ids'));

  return {
    keepPlayingOnClose: keepPlaying,
    seekStep,
    smartAudioMatch,
    loopEnabled,
    newYearTheme,
    pinLikedToHome,
    pinDownloadsToHome,
    pinnedPlaylistIds,
  };
}

export async function updateSetting<K extends keyof AppSettings>(
  key: K,
  value: AppSettings[K]
): Promise<void> {
  const db = await getDatabase();
  const dbKey =
    key === 'keepPlayingOnClose'
      ? 'keep_playing_on_close'
      : key === 'seekStep'
      ? 'seek_step'
      : key === 'smartAudioMatch'
      ? 'smart_audio_match'
      : key === 'newYearTheme'
      ? 'new_year_2027_theme'
      : key === 'pinLikedToHome'
      ? 'pin_liked_to_home'
      : key === 'pinDownloadsToHome'
      ? 'pin_downloads_to_home'
      : key === 'pinnedPlaylistIds'
      ? 'pinned_playlist_ids'
      : 'loop_enabled';

  const serialized = Array.isArray(value) ? JSON.stringify(value) : String(value);

  await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [
    dbKey,
    serialized,
  ]);
}

export async function getSettingValue(key: string): Promise<string | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    [key]
  );
  return row ? row.value : null;
}

export async function setSettingValue(key: string, value: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [
    key,
    value,
  ]);
}

// ==========================================
// Swipe Preferences Learning Mechanism
// ==========================================

export async function recordSwipePreference(
  artist: string,
  genre: string | undefined,
  isSwipeRight: boolean
): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();

  // Weights: Right swipe boosts genre heavily (+3.0) and artist moderately (+1.5)
  // Left swipe penalizes genre heavily (-3.0) and artist moderately (-1.5)
  const genreDelta = isSwipeRight ? 3.0 : -3.0;
  const artistDelta = isSwipeRight ? 1.5 : -1.5;

  if (genre && genre.trim().length > 0) {
    const cleanGenre = genre.trim();
    const existing = await db.getFirstAsync<{ score: number }>(
      'SELECT score FROM preference_weights WHERE key = ?',
      [`genre:${cleanGenre}`]
    );
    const newScore = (existing?.score || 0) + genreDelta;
    await db.runAsync(
      'INSERT OR REPLACE INTO preference_weights (key, type, score, updated_at) VALUES (?, ?, ?, ?)',
      [`genre:${cleanGenre}`, 'genre', newScore, now]
    );
  }

  if (artist && artist.trim().length > 0) {
    const cleanArtist = artist.trim();
    const existing = await db.getFirstAsync<{ score: number }>(
      'SELECT score FROM preference_weights WHERE key = ?',
      [`artist:${cleanArtist}`]
    );
    const newScore = (existing?.score || 0) + artistDelta;
    await db.runAsync(
      'INSERT OR REPLACE INTO preference_weights (key, type, score, updated_at) VALUES (?, ?, ?, ?)',
      [`artist:${cleanArtist}`, 'artist', newScore, now]
    );
  }
}

export async function getPreferenceWeights(): Promise<{
  artists: Record<string, number>;
  genres: Record<string, number>;
}> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ key: string; type: string; score: number }>(
    'SELECT key, type, score FROM preference_weights'
  );

  const artists: Record<string, number> = {};
  const genres: Record<string, number> = {};

  for (const r of rows) {
    if (r.type === 'artist') {
      const name = r.key.replace('artist:', '');
      artists[name] = r.score;
    } else if (r.type === 'genre') {
      const name = r.key.replace('genre:', '');
      genres[name] = r.score;
    }
  }

  return { artists, genres };
}

// ==========================================
// Offline Downloaded Tracks CRUD
// ==========================================

export async function saveDownloadedTrack(track: DownloadedTrack): Promise<void> {
  if (!track || !track.videoId || !track.localUri) return;
  const db = await getDatabase();
  const safeDuration = Number.isFinite(Number(track.durationSec))
    ? Math.max(0, Math.round(Number(track.durationSec)))
    : 0;
  await db.runAsync(
    `INSERT OR REPLACE INTO downloaded_tracks 
     (video_id, title, artist, artwork_url, local_uri, local_artwork_uri, local_lyrics_uri, duration_sec, downloaded_at) 
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      String(track.videoId),
      String(track.title || 'Unknown Track'),
      String(track.artist || 'Unknown Artist'),
      String(track.artworkUrl || ''),
      String(track.localUri),
      track.localArtworkUri || null,
      track.localLyricsUri || null,
      safeDuration,
      Number.isFinite(Number(track.downloadedAt)) ? Number(track.downloadedAt) : Date.now(),
    ]
  );
}

export async function getDownloadedTracks(): Promise<DownloadedTrack[]> {
  try {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      video_id: string;
      title: string;
      artist: string;
      artwork_url: string;
      local_uri: string;
      local_artwork_uri: string | null;
      local_lyrics_uri: string | null;
      duration_sec: number;
      downloaded_at: number;
    }>('SELECT * FROM downloaded_tracks ORDER BY downloaded_at DESC');

    return rows.map((r) => ({
      videoId: r.video_id,
      title: r.title ?? 'Unknown Track',
      artist: r.artist ?? 'Unknown Artist',
      artworkUrl: r.artwork_url ?? '',
      localUri: r.local_uri,
      localArtworkUri: r.local_artwork_uri || undefined,
      localLyricsUri: r.local_lyrics_uri || undefined,
      durationSec: r.duration_sec ?? 0,
      downloadedAt: r.downloaded_at ?? Date.now(),
    }));
  } catch (e) {
    console.warn('Failed to get downloaded tracks from db', e);
    return [];
  }
}

export async function deleteDownloadedTrack(videoId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM downloaded_tracks WHERE video_id = ?', [videoId]);
}

export async function isTrackDownloaded(videoId: string): Promise<boolean> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM downloaded_tracks WHERE video_id = ?',
    [videoId]
  );
  return (row?.count || 0) > 0;
}

// ==========================================
// App Profile & Onboarding State
// ==========================================

function safeJsonParseArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function getAppProfile(): Promise<AppProfile> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    has_completed_onboarding: number;
    display_name: string | null;
    preferred_languages: string | null;
    preferred_artists: string | null;
    preferred_genres: string | null;
    google_user_id: string | null;
    last_synced_at: string | null;
  }>('SELECT * FROM app_profile WHERE id = 1');

  if (!row) {
    return {
      hasCompletedOnboarding: false,
      displayName: '',
      preferredLanguages: [],
      preferredArtists: [],
      preferredGenres: [],
      googleUserId: null,
      lastSyncedAt: null,
    };
  }

  return {
    hasCompletedOnboarding: row.has_completed_onboarding === 1,
    displayName: row.display_name || '',
    preferredLanguages: safeJsonParseArray(row.preferred_languages),
    preferredArtists: safeJsonParseArray(row.preferred_artists),
    preferredGenres: safeJsonParseArray(row.preferred_genres),
    googleUserId: row.google_user_id || null,
    lastSyncedAt: row.last_synced_at || null,
  };
}

export async function updateAppProfile(partial: Partial<AppProfile>): Promise<AppProfile> {
  const db = await getDatabase();
  const current = await getAppProfile();
  const next: AppProfile = { ...current, ...partial };

  await db.runAsync(
    `INSERT OR REPLACE INTO app_profile (
      id, has_completed_onboarding, display_name, preferred_languages,
      preferred_artists, preferred_genres, google_user_id, last_synced_at
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?)`,
    [
      next.hasCompletedOnboarding ? 1 : 0,
      next.displayName || '',
      JSON.stringify(next.preferredLanguages || []),
      JSON.stringify(next.preferredArtists || []),
      JSON.stringify(next.preferredGenres || []),
      next.googleUserId || null,
      next.lastSyncedAt || null,
    ]
  );

  return next;
}

export async function getCachedHomeRecommendations(): Promise<Track[]> {
  try {
    const raw = await getSettingValue('cached_home_recommendations');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((t) => Boolean(t && t.videoId)) : [];
  } catch {
    return [];
  }
}

export async function setCachedHomeRecommendations(tracks: Track[]): Promise<void> {
  try {
    const trimmed = (tracks || []).slice(0, 20);
    await setSettingValue('cached_home_recommendations', JSON.stringify(trimmed));
  } catch {}
}

export async function seedPreferenceWeights(artists: string[], genres: string[]): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();
  for (const artist of artists) {
    const clean = artist.trim();
    if (!clean) continue;
    await db.runAsync(
      `INSERT OR REPLACE INTO preference_weights (key, type, score, updated_at)
       VALUES (?, 'artist', COALESCE((SELECT score FROM preference_weights WHERE key = ?), 0) + 2.0, ?)`,
      [clean, clean, now]
    );
  }
  for (const genre of genres) {
    const clean = genre.trim();
    if (!clean) continue;
    await db.runAsync(
      `INSERT OR REPLACE INTO preference_weights (key, type, score, updated_at)
       VALUES (?, 'genre', COALESCE((SELECT score FROM preference_weights WHERE key = ?), 0) + 1.5, ?)`,
      [clean, clean, now]
    );
  }
}
