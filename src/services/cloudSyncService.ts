import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import {
  getAppProfile,
  getDatabase,
  getPlaylists,
  getRecentTracks,
  getTracksForPlaylist,
  invalidatePlaylistCache,
  preloadPlaylistTracksCache,
  updateAppProfile,
} from '../db/database';
import { RecentTrack, Track } from '../types';
import { Colors } from '../theme/catppuccin';
import { isSupabaseConfigured, supabase } from './supabaseClient';

WebBrowser.maybeCompleteAuthSession();

export const AUTO_SYNC_INTERVAL_MS = 48 * 60 * 60 * 1000; // 2 days
const LAST_SYNC_MS_SETTINGS_KEY = 'last_cloud_synced_at_ms';
const HOME_RECENT_SYNC_LIMIT = 6;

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
  };
  taste_profile: Record<string, BackupTasteEntry>;
  updated_at?: string;
}

export type SignInResolution =
  | { status: 'restore_cloud'; cloud: CloudBackupSnapshot }
  | { status: 'upload_local'; local: CloudBackupSnapshot }
  | { status: 'conflict'; local: CloudBackupSnapshot; cloud: CloudBackupSnapshot }
  | { status: 'empty' };

let syncDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let isSyncInFlight = false;
const cloudSyncAppliedListeners = new Set<() => void>();

export function addCloudSyncAppliedListener(listener: () => void): () => void {
  cloudSyncAppliedListeners.add(listener);
  return () => {
    cloudSyncAppliedListeners.delete(listener);
  };
}

function notifyCloudSyncApplied(): void {
  cloudSyncAppliedListeners.forEach((cb) => {
    try {
      cb();
    } catch {}
  });
}

function formatSupabaseError(err: unknown, context: string): Error {
  if (err instanceof Error && err.message) {
    return err;
  }
  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    const msg =
      (typeof obj.message === 'string' && obj.message) ||
      (typeof obj.error_description === 'string' && obj.error_description) ||
      '';
    const code = typeof obj.code === 'string' ? obj.code : '';
    const hint = typeof obj.hint === 'string' ? obj.hint : '';
    if (code === '42501' || msg.toLowerCase().includes('row-level security')) {
      return new Error('Cloud permission denied — please sign in again');
    }
    if (msg) {
      const suffix = [code, hint].filter(Boolean).join(' • ');
      return new Error(suffix ? `${msg} (${suffix})` : msg);
    }
  }
  return new Error(context);
}

export async function recordLastSyncedAt(iso: string): Promise<void> {
  const parsedMs = Date.parse(iso);
  const tsMs = Number.isFinite(parsedMs) ? parsedMs : Date.now();
  try {
    const db = await getDatabase();
    await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [
      LAST_SYNC_MS_SETTINGS_KEY,
      String(tsMs),
    ]);
  } catch (e) {
    console.warn('Failed to persist last_cloud_synced_at_ms', e);
  }
}

export async function getLastSyncedAtMs(): Promise<number> {
  try {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM settings WHERE key = ?',
      [LAST_SYNC_MS_SETTINGS_KEY]
    );
    if (row?.value) {
      const parsed = Number(row.value);
      if (Number.isFinite(parsed) && parsed > 0) {
        return parsed;
      }
    }
    const profile = await getAppProfile();
    if (profile.lastSyncedAt) {
      const parsedIso = Date.parse(profile.lastSyncedAt);
      if (Number.isFinite(parsedIso) && parsedIso > 0) {
        return parsedIso;
      }
    }
  } catch (e) {
    console.warn('getLastSyncedAtMs warning', e);
  }
  return 0;
}

export async function ensureValidCloudSession(): Promise<{
  userId: string;
  email?: string | null;
}> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Cloud sync is not configured in this build');
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    throw formatSupabaseError(sessionError, 'Could not verify cloud session');
  }

  let session = sessionData?.session ?? null;
  const expiresAtMs = session?.expires_at ? session.expires_at * 1000 : 0;
  const needsRefresh = !session || (expiresAtMs > 0 && expiresAtMs <= Date.now() + 90_000);

  if (needsRefresh) {
    const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
    if (refreshed?.session) {
      session = refreshed.session;
    } else if (refreshError && !session) {
      throw new Error('Cloud session expired — please sign in with Google again');
    }
  }

  if (!session?.user?.id || !session.access_token) {
    throw new Error('Cloud session expired — please sign in with Google again');
  }

  return {
    userId: session.user.id,
    email: session.user.email ?? null,
  };
}

function parseParamsFromUrl(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const queryStart = url.indexOf('?');
  const hashStart = url.indexOf('#');

  const segments: string[] = [];
  if (queryStart !== -1) {
    const end = hashStart > queryStart ? hashStart : url.length;
    segments.push(url.substring(queryStart + 1, end));
  }
  if (hashStart !== -1) {
    segments.push(url.substring(hashStart + 1));
  }

  for (const seg of segments) {
    for (const pair of seg.split('&')) {
      if (!pair) continue;
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) continue;
      const k = decodeURIComponent(pair.substring(0, eqIdx));
      const v = decodeURIComponent(pair.substring(eqIdx + 1));
      params[k] = v;
    }
  }
  return params;
}

/**
 * F-Droid-compliant Google Sign-In via Chrome Custom Tabs + Supabase PKCE OAuth.
 */
export async function signInWithGoogleCustomTab(): Promise<{ userId: string; email?: string }> {
  if (!supabase) {
    throw new Error('Cloud sync is not configured');
  }

  const redirectTo = AuthSession.makeRedirectUri({
    scheme: 'vibe',
    path: 'auth-callback',
  });

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
    },
  });

  if (error || !data?.url) {
    throw error || new Error('Failed to start Google sign-in');
  }

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo, {
    toolbarColor: Colors.surface,
    showTitle: true,
  });

  if (result.type !== 'success' || !result.url) {
    throw new Error('Sign-in was cancelled');
  }

  const params = parseParamsFromUrl(result.url);
  if (params.error_description || params.error) {
    throw new Error(params.error_description || params.error);
  }

  if (params.code) {
    const { data: sessionData, error: exchangeError } =
      await supabase.auth.exchangeCodeForSession(params.code);
    if (exchangeError || !sessionData.user) {
      throw exchangeError || new Error('Failed to complete sign-in session');
    }
    return {
      userId: sessionData.user.id,
      email: sessionData.user.email,
    };
  }

  if (params.access_token && params.refresh_token) {
    const { data: sessionData, error: setError } = await supabase.auth.setSession({
      access_token: params.access_token,
      refresh_token: params.refresh_token,
    });
    if (setError || !sessionData.user) {
      throw setError || new Error('Failed to set sign-in session');
    }
    return {
      userId: sessionData.user.id,
      email: sessionData.user.email,
    };
  }

  throw new Error('No authorization code returned from sign-in');
}

export async function signOutFromCloud(): Promise<void> {
  if (syncDebounceTimer) {
    clearTimeout(syncDebounceTimer);
    syncDebounceTimer = null;
  }
  if (supabase) {
    await supabase.auth.signOut().catch(() => {});
  }
  try {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM settings WHERE key = ?', [LAST_SYNC_MS_SETTINGS_KEY]);
  } catch {}
  await updateAppProfile({ googleUserId: null, lastSyncedAt: null });
}

function sanitizeHomeRecents(items: unknown): RecentTrack[] {
  if (!Array.isArray(items)) return [];
  const byId = new Map<string, RecentTrack>();
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Partial<RecentTrack>;
    const videoId = typeof r.videoId === 'string' ? r.videoId.trim() : '';
    if (!videoId) continue;
    const playedAt = Number.isFinite(Number(r.playedAt)) ? Number(r.playedAt) : 0;
    const safeDuration = Number.isFinite(Number(r.durationSec))
      ? Math.max(0, Math.round(Number(r.durationSec)))
      : 0;
    const candidate: RecentTrack = {
      videoId,
      title: String(r.title || 'Unknown Track'),
      artist: String(r.artist || 'Unknown Artist'),
      artworkUrl: typeof r.artworkUrl === 'string' ? r.artworkUrl : '',
      durationSec: safeDuration,
      playedAt,
    };
    const prev = byId.get(videoId);
    if (!prev || candidate.playedAt >= prev.playedAt) {
      byId.set(videoId, candidate);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => b.playedAt - a.playedAt)
    .slice(0, HOME_RECENT_SYNC_LIMIT);
}

export async function exportLocalBackupSnapshot(): Promise<CloudBackupSnapshot> {
  const db = await getDatabase();
  const profile = await getAppProfile();
  const playlists = await getPlaylists();
  const recentRows = await getRecentTracks(HOME_RECENT_SYNC_LIMIT);

  const backupPlaylists: BackupPlaylistItem[] = [];
  for (const pl of playlists) {
    const plTracks = await getTracksForPlaylist(pl.id);
    backupPlaylists.push({
      name: pl.name,
      created_at: pl.createdAt,
      tracks: plTracks.map((t) => ({
        videoId: t.videoId,
        title: t.title,
        artist: t.artist,
        artworkUrl: t.artworkUrl,
        durationSec: t.durationSec,
      })),
    });
  }

  const likedRows = await db.getAllAsync<{
    video_id: string;
    title: string;
    artist: string;
    artwork_url: string | null;
    genre: string | null;
    duration_sec: number;
    liked_at: number;
  }>('SELECT * FROM liked_tracks ORDER BY liked_at DESC');

  const liked_tracks: BackupLikedTrack[] = likedRows.map((r) => ({
    videoId: r.video_id,
    title: r.title,
    artist: r.artist,
    artworkUrl: r.artwork_url || '',
    genre: r.genre || undefined,
    durationSec: r.duration_sec || 0,
    liked_at: r.liked_at,
  }));

  const dismissed_tracks = await db.getAllAsync<BackupDismissedTrack>(
    'SELECT video_id, dismissed_at FROM dismissed_tracks'
  );

  const weightRows = await db.getAllAsync<{
    key: string;
    type: string;
    score: number;
    updated_at: number;
  }>('SELECT key, type, score, updated_at FROM preference_weights');

  const taste_profile: Record<string, BackupTasteEntry> = {};
  for (const w of weightRows) {
    taste_profile[w.key] = {
      type: w.type,
      score: w.score,
      updated_at: w.updated_at,
    };
  }

  return {
    display_name: profile.displayName || '',
    playlists: backupPlaylists,
    liked_tracks,
    dismissed_tracks,
    onboarding_prefs: {
      hasCompletedOnboarding: profile.hasCompletedOnboarding,
      preferredLanguages: profile.preferredLanguages,
      preferredArtists: profile.preferredArtists,
      preferredGenres: profile.preferredGenres,
      homeRecentHistory: sanitizeHomeRecents(recentRows),
    },
    taste_profile,
  };
}

function hasMeaningfulData(snap: CloudBackupSnapshot | null | undefined): boolean {
  if (!snap) return false;
  return (
    (snap.playlists && snap.playlists.length > 0) ||
    (snap.liked_tracks && snap.liked_tracks.length > 0) ||
    (snap.dismissed_tracks && snap.dismissed_tracks.length > 0) ||
    (snap.onboarding_prefs?.homeRecentHistory && snap.onboarding_prefs.homeRecentHistory.length > 0) ||
    Boolean(snap.display_name && snap.display_name.trim().length > 0) ||
    Object.keys(snap.taste_profile || {}).length > 0
  );
}

export async function inspectCloudSignInConflict(userId: string): Promise<SignInResolution> {
  if (!supabase) {
    throw new Error('Cloud sync is not configured');
  }

  const sessionInfo = await ensureValidCloudSession().catch(() => null);
  const effectiveUserId = sessionInfo?.userId || userId;

  const [local, cloudRes] = await Promise.all([
    exportLocalBackupSnapshot(),
    supabase.from('user_backups').select('*').eq('user_id', effectiveUserId).maybeSingle(),
  ]);

  if (cloudRes.error) {
    throw formatSupabaseError(cloudRes.error, 'Could not fetch cloud backup');
  }

  const cloud = cloudRes.data as CloudBackupSnapshot | null;
  const localHasData = hasMeaningfulData(local);
  const cloudHasData = hasMeaningfulData(cloud);

  if (cloudHasData && !localHasData && cloud) {
    return { status: 'restore_cloud', cloud };
  }
  if (localHasData && !cloudHasData) {
    return { status: 'upload_local', local };
  }
  if (localHasData && cloudHasData && cloud) {
    return { status: 'conflict', local, cloud };
  }
  return { status: 'empty' };
}

async function applySnapshotToLocalSqlite(
  userId: string,
  snap: CloudBackupSnapshot,
  syncedAtIso: string,
  options?: { allowEmptyOverwrite?: boolean }
): Promise<void> {
  const db = await getDatabase();
  const allowEmptyOverwrite = Boolean(options?.allowEmptyOverwrite);

  // Preserve existing local playlist IDs so open views, caches, and pins never break
  const existingPlaylists = await db.getAllAsync<{ id: string; name: string }>(
    'SELECT id, name FROM playlists'
  );
  const existingIdsByName = new Map<string, string[]>();
  for (const row of existingPlaylists) {
    const key = (row.name || '').trim().toLowerCase();
    const list = existingIdsByName.get(key) || [];
    list.push(row.id);
    existingIdsByName.set(key, list);
  }
  const usedIds = new Set<string>();

  const existingLikedCountRow = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM liked_tracks'
  );
  const existingLikedCount = existingLikedCountRow?.count || 0;

  const incomingPlaylists = Array.isArray(snap.playlists) ? snap.playlists : [];
  const incomingLiked = Array.isArray(snap.liked_tracks) ? snap.liked_tracks : [];
  const shouldUpdatePlaylists =
    allowEmptyOverwrite || incomingPlaylists.length > 0 || existingPlaylists.length === 0;
  const shouldUpdateLiked =
    allowEmptyOverwrite || incomingLiked.length > 0 || existingLikedCount === 0;

  await db.withTransactionAsync(async () => {
    if (shouldUpdatePlaylists) {
      await db.execAsync(`
        DELETE FROM playlist_tracks;
        DELETE FROM playlists;
      `);

      for (const pl of incomingPlaylists) {
        const playlistName = (pl.name || 'Playlist').trim() || 'Playlist';
        const candidates = existingIdsByName.get(playlistName.toLowerCase()) || [];
        const matchedId = candidates.find((cid) => !usedIds.has(cid));
        const playlistId =
          matchedId ||
          'pl_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 8);
        usedIds.add(playlistId);

        const createdAt = Number.isFinite(Number(pl.created_at)) ? Number(pl.created_at) : Date.now();

        await db.runAsync('INSERT INTO playlists (id, name, created_at) VALUES (?, ?, ?)', [
          playlistId,
          playlistName,
          createdAt,
        ]);

        let position = 0;
        for (const track of pl.tracks || []) {
          if (!track?.videoId) continue;
          const ptId =
            'pt_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 8);
          const safeDuration = Number.isFinite(Number(track.durationSec))
            ? Math.max(0, Math.round(Number(track.durationSec)))
            : 0;
          const res = await db.runAsync(
            `INSERT OR IGNORE INTO playlist_tracks (id, playlist_id, video_id, title, artist, artwork_url, duration_sec, position)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              ptId,
              playlistId,
              String(track.videoId),
              String(track.title || 'Unknown Track'),
              String(track.artist || 'Unknown Artist'),
              String(track.artworkUrl || ''),
              safeDuration,
              position,
            ]
          );
          if ((res.changes ?? 0) > 0) {
            position++;
          }
        }
      }
    }

    if (shouldUpdateLiked) {
      await db.execAsync('DELETE FROM liked_tracks;');
      for (const liked of incomingLiked) {
        if (!liked?.videoId) continue;
        await db.runAsync(
          `INSERT OR REPLACE INTO liked_tracks (video_id, title, artist, artwork_url, genre, duration_sec, liked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            liked.videoId,
            liked.title || 'Unknown Track',
            liked.artist || 'Unknown Artist',
            liked.artworkUrl || '',
            liked.genre || '',
            liked.durationSec || 0,
            liked.liked_at || Date.now(),
          ]
        );
      }
    }

    await db.execAsync(`
      DELETE FROM dismissed_tracks;
      DELETE FROM preference_weights;
    `);

    for (const d of snap.dismissed_tracks || []) {
      if (!d?.video_id) continue;
      await db.runAsync(
        'INSERT OR REPLACE INTO dismissed_tracks (video_id, dismissed_at) VALUES (?, ?)',
        [d.video_id, d.dismissed_at || Date.now()]
      );
    }

    for (const [key, entry] of Object.entries(snap.taste_profile || {})) {
      await db.runAsync(
        'INSERT OR REPLACE INTO preference_weights (key, type, score, updated_at) VALUES (?, ?, ?, ?)',
        [key, entry.type || 'artist', entry.score || 0, entry.updated_at || Date.now()]
      );
    }

    for (const rec of sanitizeHomeRecents(snap.onboarding_prefs?.homeRecentHistory)) {
      await db.runAsync(
        `INSERT INTO recent_tracks (video_id, title, artist, artwork_url, duration_sec, played_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(video_id) DO UPDATE SET
           title = CASE WHEN excluded.played_at >= recent_tracks.played_at THEN excluded.title ELSE recent_tracks.title END,
           artist = CASE WHEN excluded.played_at >= recent_tracks.played_at THEN excluded.artist ELSE recent_tracks.artist END,
           artwork_url = CASE WHEN excluded.played_at >= recent_tracks.played_at THEN excluded.artwork_url ELSE recent_tracks.artwork_url END,
           duration_sec = CASE WHEN excluded.played_at >= recent_tracks.played_at THEN excluded.duration_sec ELSE recent_tracks.duration_sec END,
           played_at = MAX(recent_tracks.played_at, excluded.played_at)`,
        [
          rec.videoId,
          rec.title,
          rec.artist,
          rec.artworkUrl || '',
          rec.durationSec || 0,
          rec.playedAt || Date.now(),
        ]
      );
    }
  });

  invalidatePlaylistCache();
  await preloadPlaylistTracksCache().catch(() => {});

  await updateAppProfile({
    hasCompletedOnboarding: true,
    displayName: (snap.display_name || '').trim(),
    preferredLanguages: snap.onboarding_prefs?.preferredLanguages || [],
    preferredArtists: snap.onboarding_prefs?.preferredArtists || [],
    preferredGenres: snap.onboarding_prefs?.preferredGenres || [],
    googleUserId: userId,
    lastSyncedAt: syncedAtIso,
  });
  await recordLastSyncedAt(syncedAtIso);
  notifyCloudSyncApplied();
}

export async function pushLocalBackupToCloud(userId?: string): Promise<string> {
  const { userId: authUserId } = await ensureValidCloudSession();
  const targetUserId = authUserId || userId;
  if (!targetUserId || !supabase) {
    throw new Error('Cloud session expired — please sign in again');
  }

  const snap = await exportLocalBackupSnapshot();
  const nowIso = new Date().toISOString();

  const { error } = await supabase.from('user_backups').upsert(
    {
      user_id: targetUserId,
      display_name: snap.display_name,
      playlists: snap.playlists,
      liked_tracks: snap.liked_tracks,
      dismissed_tracks: snap.dismissed_tracks,
      onboarding_prefs: snap.onboarding_prefs,
      taste_profile: snap.taste_profile,
      updated_at: nowIso,
    },
    { onConflict: 'user_id' }
  );

  if (error) {
    throw formatSupabaseError(error, 'Cloud backup upload failed');
  }

  await updateAppProfile({
    googleUserId: targetUserId,
    lastSyncedAt: nowIso,
  });
  await recordLastSyncedAt(nowIso);

  return nowIso;
}

export async function replaceLocalWithCloudBackup(
  userId: string,
  cloud: CloudBackupSnapshot
): Promise<void> {
  const syncedAt = cloud.updated_at || new Date().toISOString();
  await applySnapshotToLocalSqlite(userId, cloud, syncedAt, { allowEmptyOverwrite: true });
}

export async function mergeLocalAndCloudBackups(
  userId: string,
  local: CloudBackupSnapshot,
  cloud: CloudBackupSnapshot,
  chosenDisplayName: string
): Promise<string> {
  // 1. Merge playlists by case-insensitive trimmed name, deduplicating tracks by videoId
  const playlistMap = new Map<string, BackupPlaylistItem>();
  const addPlaylistToMap = (pl: BackupPlaylistItem) => {
    const key = (pl.name || 'Playlist').trim().toLowerCase();
    const existing = playlistMap.get(key);
    if (!existing) {
      const seenIds = new Set<string>();
      const uniqueTracks: Track[] = [];
      for (const t of pl.tracks || []) {
        if (t?.videoId && !seenIds.has(t.videoId)) {
          seenIds.add(t.videoId);
          uniqueTracks.push(t);
        }
      }
      playlistMap.set(key, {
        name: pl.name.trim() || 'Playlist',
        created_at: pl.created_at || Date.now(),
        tracks: uniqueTracks,
      });
    } else {
      const seenIds = new Set(existing.tracks.map((t) => t.videoId));
      for (const t of pl.tracks || []) {
        if (t?.videoId && !seenIds.has(t.videoId)) {
          seenIds.add(t.videoId);
          existing.tracks.push(t);
        }
      }
      existing.created_at = Math.min(existing.created_at, pl.created_at || existing.created_at);
    }
  };

  (cloud.playlists || []).forEach(addPlaylistToMap);
  (local.playlists || []).forEach(addPlaylistToMap);

  // 2. Union liked_tracks by videoId (newer liked_at wins)
  const likedMap = new Map<string, BackupLikedTrack>();
  for (const item of [...(cloud.liked_tracks || []), ...(local.liked_tracks || [])]) {
    if (!item?.videoId) continue;
    const prev = likedMap.get(item.videoId);
    if (!prev || (item.liked_at || 0) >= (prev.liked_at || 0)) {
      likedMap.set(item.videoId, item);
    }
  }

  // 3. Union dismissed_tracks by video_id (newer dismissed_at wins)
  const dismissedMap = new Map<string, BackupDismissedTrack>();
  for (const item of [...(cloud.dismissed_tracks || []), ...(local.dismissed_tracks || [])]) {
    if (!item?.video_id) continue;
    const prev = dismissedMap.get(item.video_id);
    if (!prev || (item.dismissed_at || 0) >= (prev.dismissed_at || 0)) {
      dismissedMap.set(item.video_id, item);
    }
  }

  // 4. Merge taste_profile weights (newer updated_at wins)
  const taste_profile: Record<string, BackupTasteEntry> = { ...(cloud.taste_profile || {}) };
  for (const [key, entry] of Object.entries(local.taste_profile || {})) {
    const prev = taste_profile[key];
    if (!prev || (entry.updated_at || 0) >= (prev.updated_at || 0)) {
      taste_profile[key] = entry;
    }
  }

  // 5. Merge onboarding prefs
  const unionStrings = (a: string[] = [], b: string[] = []) =>
    Array.from(new Set([...a, ...b]));

  const nowIso = new Date().toISOString();
  const merged: CloudBackupSnapshot = {
    display_name: chosenDisplayName.trim(),
    playlists: Array.from(playlistMap.values()),
    liked_tracks: Array.from(likedMap.values()),
    dismissed_tracks: Array.from(dismissedMap.values()),
    onboarding_prefs: {
      hasCompletedOnboarding: true,
      preferredLanguages: unionStrings(
        cloud.onboarding_prefs?.preferredLanguages,
        local.onboarding_prefs?.preferredLanguages
      ),
      preferredArtists: unionStrings(
        cloud.onboarding_prefs?.preferredArtists,
        local.onboarding_prefs?.preferredArtists
      ),
      preferredGenres: unionStrings(
        cloud.onboarding_prefs?.preferredGenres,
        local.onboarding_prefs?.preferredGenres
      ),
      homeRecentHistory: sanitizeHomeRecents([
        ...(cloud.onboarding_prefs?.homeRecentHistory || []),
        ...(local.onboarding_prefs?.homeRecentHistory || []),
      ]),
    },
    taste_profile,
    updated_at: nowIso,
  };

  await applySnapshotToLocalSqlite(userId, merged, nowIso);
  return pushLocalBackupToCloud(userId);
}

/**
 * Safely merges local and cloud backups in both directions without wiping local songs or playlists.
 * Verifies & refreshes Supabase auth session first and surfaces real errors cleanly.
 */
export async function syncWithCloudSafely(): Promise<{
  syncedAt: string;
  userId: string;
  email?: string | null;
}> {
  if (isSyncInFlight) {
    throw new Error('Sync already in progress');
  }
  isSyncInFlight = true;
  try {
    const { userId, email } = await ensureValidCloudSession();
    if (!supabase) {
      throw new Error('Cloud sync is not configured in this build');
    }

    const [local, cloudRes] = await Promise.all([
      exportLocalBackupSnapshot(),
      supabase.from('user_backups').select('*').eq('user_id', userId).maybeSingle(),
    ]);

    if (cloudRes.error) {
      throw formatSupabaseError(cloudRes.error, 'Could not fetch cloud backup');
    }

    const cloud = cloudRes.data as CloudBackupSnapshot | null;
    const localHasData = hasMeaningfulData(local);
    const cloudHasData = hasMeaningfulData(cloud);

    let syncedAt: string;
    if (cloudHasData && !localHasData && cloud) {
      syncedAt = new Date().toISOString();
      await applySnapshotToLocalSqlite(userId, cloud, syncedAt);
    } else if (cloudHasData && localHasData && cloud) {
      const chosenName =
        (local.display_name || '').trim() || (cloud.display_name || '').trim() || '';
      syncedAt = await mergeLocalAndCloudBackups(userId, local, cloud, chosenName);
    } else {
      syncedAt = await pushLocalBackupToCloud(userId);
    }

    return { syncedAt, userId, email };
  } finally {
    isSyncInFlight = false;
  }
}

/**
 * Automatic 48-hour background cloud sync check for app launch & foreground resume.
 * Silent when signed out, not yet due, or offline; updates lastSyncedAt only on success.
 */
export async function runAutoCloudSyncIfDue(): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || isSyncInFlight) {
    return false;
  }
  try {
    const lastMs = await getLastSyncedAtMs();
    if (lastMs > 0 && Date.now() - lastMs < AUTO_SYNC_INTERVAL_MS) {
      return false;
    }

    const { data } = await supabase.auth.getSession();
    if (!data?.session) {
      const { data: refreshed } = await supabase.auth.refreshSession().catch(() => ({
        data: { session: null },
      }));
      if (!refreshed?.session) {
        return false;
      }
    }

    await syncWithCloudSafely();
    return true;
  } catch {
    // Offline or transient failure: skip silently without updating lastSyncedAt so it retries next launch/foreground
    return false;
  }
}

/**
 * Debounced (3s) silent background sync when signed in (merges safely instead of blindly overwriting).
 */
export function scheduleBackgroundCloudSync(): void {
  if (!supabase) return;
  if (syncDebounceTimer) {
    clearTimeout(syncDebounceTimer);
  }
  syncDebounceTimer = setTimeout(async () => {
    try {
      if (!supabase || isSyncInFlight) return;
      const { data } = await supabase.auth.getSession();
      if (!data?.session?.user?.id) return;
      await syncWithCloudSafely();
    } catch {
      // Silent background sync: never interrupt offline usage
    }
  }, 3000);
}
