import {
  BackupDismissedTrack,
  BackupLikedTrack,
  BackupPlaylistItem,
  BackupTasteEntry,
  CloudBackupSnapshot,
  LikedTrack,
  Playlist,
  RecentTrack,
  Track,
} from '../types';
import {
  getCloudConflictResolved,
  loadDisplayName,
  loadLikedTracks,
  loadPinnedPlaylistIds,
  loadPlaylists,
  loadRecentTracks,
  loadSyncExtras,
  markCloudConflictResolved,
  saveDisplayName,
  saveLastSyncedAt,
  saveLikedTracks,
  savePinnedPlaylistIds,
  savePlaylists,
  saveRecentTracks,
  saveSyncExtras,
} from './storage';
import { isSupabaseConfigured, supabase } from './supabaseClient';

export type SignInResolution =
  | { status: 'restore_cloud'; cloud: CloudBackupSnapshot }
  | { status: 'upload_local'; local: CloudBackupSnapshot }
  | { status: 'conflict'; local: CloudBackupSnapshot; cloud: CloudBackupSnapshot }
  | { status: 'already_synced'; syncedAt: string }
  | { status: 'already_resolved' }
  | { status: 'empty' };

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
    .slice(0, 30);
}

export async function signInWithGoogleOAuth(): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured');
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
    },
  });
  if (error) {
    throw error;
  }
}

export async function signOutFromCloud(): Promise<void> {
  if (supabase) {
    await supabase.auth.signOut().catch(() => {});
  }
  saveLastSyncedAt(null);
}

export function exportLocalSnapshot(): CloudBackupSnapshot {
  const playlists = loadPlaylists();
  const liked = loadLikedTracks();
  const recents = loadRecentTracks();
  const pinnedIds = new Set(loadPinnedPlaylistIds());
  const displayName = loadDisplayName();
  const extras = loadSyncExtras();

  const backupPlaylists: BackupPlaylistItem[] = playlists.map((pl) => ({
    name: pl.name,
    created_at: pl.createdAt,
    tracks: pl.tracks.map((t) => ({
      videoId: t.videoId,
      title: t.title,
      artist: t.artist,
      artworkUrl: t.artworkUrl,
      durationSec: t.durationSec,
    })),
  }));

  const liked_tracks: BackupLikedTrack[] = liked.map((t) => ({
    videoId: t.videoId,
    title: t.title,
    artist: t.artist,
    artworkUrl: t.artworkUrl || '',
    genre: t.genre,
    durationSec: t.durationSec || 0,
    liked_at: t.likedAt || Date.now(),
  }));

  const pinnedPlaylistNames = playlists
    .filter((pl) => pinnedIds.has(pl.id))
    .map((pl) => pl.name.trim())
    .filter(Boolean);

  return {
    display_name: displayName,
    playlists: backupPlaylists,
    liked_tracks,
    dismissed_tracks: extras.dismissedTracks,
    onboarding_prefs: {
      ...extras.onboardingPrefs,
      homeRecentHistory: sanitizeHomeRecents(recents).slice(0, 6),
      pinnedPlaylistNames,
    },
    taste_profile: extras.tasteProfile,
  };
}

export function applySnapshotLocally(
  snap: CloudBackupSnapshot,
  syncedAtIso: string,
  options?: { allowEmptyOverwrite?: boolean }
): {
  playlists: Playlist[];
  likedTracks: LikedTrack[];
  recentTracks: RecentTrack[];
  pinnedPlaylistIds: string[];
  displayName: string;
} {
  const allowEmptyOverwrite = Boolean(options?.allowEmptyOverwrite);
  const existingPlaylists = loadPlaylists();
  const existingLiked = loadLikedTracks();
  const existingRecents = loadRecentTracks();
  const existingPinnedIds = loadPinnedPlaylistIds();

  // Preserve existing local playlist IDs by name so open views & pins never break
  const existingIdsByName = new Map<string, string[]>();
  for (const row of existingPlaylists) {
    const key = (row.name || '').trim().toLowerCase();
    const list = existingIdsByName.get(key) || [];
    list.push(row.id);
    existingIdsByName.set(key, list);
  }
  const usedIds = new Set<string>();

  const incomingPlaylists = Array.isArray(snap.playlists) ? snap.playlists : [];
  const shouldUpdatePlaylists =
    allowEmptyOverwrite || incomingPlaylists.length > 0 || existingPlaylists.length === 0;

  const playlists: Playlist[] = shouldUpdatePlaylists
    ? incomingPlaylists.map((pl, idx) => {
        const cleanName = (pl.name || 'Playlist').trim() || 'Playlist';
        const candidates = existingIdsByName.get(cleanName.toLowerCase()) || [];
        const matchedId = candidates.find((cid) => !usedIds.has(cid));
        const id =
          matchedId ||
          `pl_${pl.created_at || Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
        usedIds.add(id);

        return {
          id,
          name: cleanName,
          createdAt: Number.isFinite(Number(pl.created_at)) ? Number(pl.created_at) : Date.now(),
          tracks: (pl.tracks || [])
            .filter((t) => Boolean(t?.videoId))
            .map((t) => ({
              videoId: String(t.videoId),
              title: String(t.title || 'Unknown Track'),
              artist: String(t.artist || 'Unknown Artist'),
              artworkUrl: String(t.artworkUrl || ''),
              durationSec: Number.isFinite(Number(t.durationSec))
                ? Math.max(0, Math.round(Number(t.durationSec)))
                : 0,
            })),
        };
      })
    : existingPlaylists;

  const incomingLiked = Array.isArray(snap.liked_tracks) ? snap.liked_tracks : [];
  const shouldUpdateLiked =
    allowEmptyOverwrite || incomingLiked.length > 0 || existingLiked.length === 0;

  const likedTracks: LikedTrack[] = shouldUpdateLiked
    ? incomingLiked
        .filter((t) => Boolean(t?.videoId))
        .map((t) => ({
          videoId: t.videoId,
          title: t.title || 'Unknown Track',
          artist: t.artist || 'Unknown Artist',
          artworkUrl: t.artworkUrl || '',
          genre: t.genre,
          durationSec: t.durationSec || 0,
          likedAt: t.liked_at || Date.now(),
        }))
    : existingLiked;

  const incomingRecents = sanitizeHomeRecents(snap.onboarding_prefs?.homeRecentHistory);
  const recentTracks =
    incomingRecents.length > 0
      ? sanitizeHomeRecents([...existingRecents, ...incomingRecents])
      : existingRecents;

  // Resolve pinned playlists while preserving existing local pins
  const validPlaylistIds = new Set(playlists.map((p) => p.id));
  const mergedPinned = new Set(existingPinnedIds.filter((id) => validPlaylistIds.has(id)));
  const cloudPinnedNames = snap.onboarding_prefs?.pinnedPlaylistNames;
  if (Array.isArray(cloudPinnedNames) && cloudPinnedNames.length > 0) {
    const nameSet = new Set(cloudPinnedNames.map((n) => String(n).trim().toLowerCase()));
    for (const pl of playlists) {
      if (nameSet.has(pl.name.trim().toLowerCase())) {
        mergedPinned.add(pl.id);
      }
    }
  }
  const pinnedPlaylistIds = Array.from(mergedPinned);

  const displayName = (snap.display_name || '').trim();
  if (shouldUpdatePlaylists) savePlaylists(playlists);
  if (shouldUpdateLiked) saveLikedTracks(likedTracks);
  if (incomingRecents.length > 0) saveRecentTracks(recentTracks);
  savePinnedPlaylistIds(pinnedPlaylistIds);
  if (displayName) saveDisplayName(displayName);
  saveSyncExtras({
    dismissedTracks: snap.dismissed_tracks || [],
    tasteProfile: snap.taste_profile || {},
    onboardingPrefs: snap.onboarding_prefs || {
      hasCompletedOnboarding: true,
      preferredLanguages: [],
      preferredArtists: [],
      preferredGenres: [],
    },
  });
  saveLastSyncedAt(syncedAtIso);

  return { playlists, likedTracks, recentTracks, pinnedPlaylistIds, displayName };
}

export function hasMeaningfulData(snap: CloudBackupSnapshot | null | undefined): boolean {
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

export function mergeSnapshots(
  local: CloudBackupSnapshot,
  cloud: CloudBackupSnapshot,
  chosenDisplayName?: string
): CloudBackupSnapshot {
  const playlistMap = new Map<string, BackupPlaylistItem>();
  const addPlaylistToMap = (pl: BackupPlaylistItem) => {
    const key = (pl.name || 'Playlist').trim().toLowerCase();
    const existing = playlistMap.get(key);
    if (!existing) {
      const seen = new Set<string>();
      const uniqueTracks: Track[] = [];
      for (const t of pl.tracks || []) {
        if (t?.videoId && !seen.has(t.videoId)) {
          seen.add(t.videoId);
          uniqueTracks.push(t);
        }
      }
      playlistMap.set(key, {
        name: (pl.name || 'Playlist').trim() || 'Playlist',
        created_at: pl.created_at || Date.now(),
        tracks: uniqueTracks,
      });
    } else {
      const seen = new Set(existing.tracks.map((t) => t.videoId));
      for (const t of pl.tracks || []) {
        if (t?.videoId && !seen.has(t.videoId)) {
          seen.add(t.videoId);
          existing.tracks.push(t);
        }
      }
      existing.created_at = Math.min(existing.created_at, pl.created_at || existing.created_at);
    }
  };

  (cloud.playlists || []).forEach(addPlaylistToMap);
  (local.playlists || []).forEach(addPlaylistToMap);

  const likedMap = new Map<string, BackupLikedTrack>();
  for (const item of [...(cloud.liked_tracks || []), ...(local.liked_tracks || [])]) {
    if (!item?.videoId) continue;
    const prev = likedMap.get(item.videoId);
    if (!prev || (item.liked_at || 0) >= (prev.liked_at || 0)) {
      likedMap.set(item.videoId, item);
    }
  }

  const dismissedMap = new Map<string, BackupDismissedTrack>();
  for (const item of [...(cloud.dismissed_tracks || []), ...(local.dismissed_tracks || [])]) {
    if (!item?.video_id) continue;
    const prev = dismissedMap.get(item.video_id);
    if (!prev || (item.dismissed_at || 0) >= (prev.dismissed_at || 0)) {
      dismissedMap.set(item.video_id, item);
    }
  }

  const taste_profile: Record<string, BackupTasteEntry> = { ...(cloud.taste_profile || {}) };
  for (const [key, entry] of Object.entries(local.taste_profile || {})) {
    const prev = taste_profile[key];
    if (!prev || (entry.updated_at || 0) >= (prev.updated_at || 0)) {
      taste_profile[key] = entry;
    }
  }

  const unionStrings = (a: string[] = [], b: string[] = []) => Array.from(new Set([...a, ...b]));
  const mergedRecents = sanitizeHomeRecents([
    ...(cloud.onboarding_prefs?.homeRecentHistory || []),
    ...(local.onboarding_prefs?.homeRecentHistory || []),
  ]).slice(0, 6);

  return {
    display_name:
      (chosenDisplayName ?? '').trim() ||
      (local.display_name || '').trim() ||
      (cloud.display_name || '').trim(),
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
      homeRecentHistory: mergedRecents,
      pinnedPlaylistNames: unionStrings(
        cloud.onboarding_prefs?.pinnedPlaylistNames,
        local.onboarding_prefs?.pinnedPlaylistNames
      ),
    },
    taste_profile,
    updated_at: new Date().toISOString(),
  };
}

export function snapshotsEquivalent(
  local: CloudBackupSnapshot,
  cloud: CloudBackupSnapshot
): boolean {
  const normalizePlaylists = (items: BackupPlaylistItem[] = []) =>
    items
      .map((pl) => ({
        name: (pl.name || 'Playlist').trim().toLowerCase(),
        trackIds: (pl.tracks || []).map((t) => String(t?.videoId || '')).filter(Boolean),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

  const localPlaylists = normalizePlaylists(local.playlists);
  const cloudPlaylists = normalizePlaylists(cloud.playlists);
  if (localPlaylists.length !== cloudPlaylists.length) return false;
  for (let i = 0; i < localPlaylists.length; i += 1) {
    if (localPlaylists[i].name !== cloudPlaylists[i].name) return false;
    const aTracks = localPlaylists[i].trackIds;
    const bTracks = cloudPlaylists[i].trackIds;
    if (aTracks.length !== bTracks.length) return false;
    for (let j = 0; j < aTracks.length; j += 1) {
      if (aTracks[j] !== bTracks[j]) return false;
    }
  }

  const normalizeLiked = (items: BackupLikedTrack[] = []) =>
    Array.from(new Set(items.map((t) => String(t?.videoId || '')).filter(Boolean))).sort();

  const localLiked = normalizeLiked(local.liked_tracks);
  const cloudLiked = normalizeLiked(cloud.liked_tracks);
  if (localLiked.length !== cloudLiked.length) return false;
  for (let i = 0; i < localLiked.length; i += 1) {
    if (localLiked[i] !== cloudLiked[i]) return false;
  }

  return true;
}

let isSyncInFlight = false;

export function isCloudSyncBusy(): boolean {
  return isSyncInFlight;
}

export async function inspectCloudConflict(userId: string): Promise<SignInResolution> {
  if (!supabase) throw new Error('Supabase is not configured');
  const resolved = getCloudConflictResolved(userId);
  const local = exportLocalSnapshot();
  const { data, error } = await supabase
    .from('user_backups')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;

  const cloud = data as CloudBackupSnapshot | null;
  const localHas = hasMeaningfulData(local);
  const cloudHas = hasMeaningfulData(cloud);
  if (cloudHas && !localHas && cloud) return { status: 'restore_cloud', cloud };
  if (localHas && !cloudHas) return { status: 'upload_local', local };
  if (localHas && cloudHas && cloud) {
    const syncedAt = cloud.updated_at || new Date().toISOString();
    if (snapshotsEquivalent(local, cloud)) {
      markCloudConflictResolved(userId, cloud.updated_at ?? null);
      saveLastSyncedAt(syncedAt);
      return { status: 'already_synced', syncedAt };
    }
    if (resolved) {
      return { status: 'already_resolved' };
    }
    return { status: 'conflict', local, cloud };
  }
  return { status: 'empty' };
}

export async function pushSnapshotToCloud(
  userId: string,
  snap: CloudBackupSnapshot
): Promise<string> {
  if (!supabase) throw new Error('Supabase is not configured');
  const nowIso = new Date().toISOString();
  const { error } = await supabase.from('user_backups').upsert(
    {
      user_id: userId,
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
  if (error) throw error;
  saveLastSyncedAt(nowIso);
  return nowIso;
}

export async function syncWithCloud(mode: 'merge' | 'push' | 'pull' = 'merge'): Promise<{
  syncedAt: string;
  playlists: Playlist[];
  likedTracks: LikedTrack[];
  recentTracks: RecentTrack[];
  pinnedPlaylistIds: string[];
  displayName: string;
  userId: string;
  email: string | null;
}> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured');
  }
  if (isSyncInFlight) {
    throw new Error('Sync already in progress');
  }
  isSyncInFlight = true;

  try {
    const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
    if (sessionErr) throw sessionErr;
    const session = sessionData?.session;
    if (!session?.user?.id) {
      throw new Error('Sign in with Google to sync');
    }

    const userId = session.user.id;
    const email = session.user.email ?? null;
    const local = exportLocalSnapshot();

    if (mode === 'push') {
      const nowIso = await pushSnapshotToCloud(userId, local);
      return {
        syncedAt: nowIso,
        playlists: loadPlaylists(),
        likedTracks: loadLikedTracks(),
        recentTracks: loadRecentTracks(),
        pinnedPlaylistIds: loadPinnedPlaylistIds(),
        displayName: local.display_name,
        userId,
        email,
      };
    }

    const { data: cloudRow, error: fetchError } = await supabase
      .from('user_backups')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (fetchError) throw fetchError;

    const cloud = cloudRow as CloudBackupSnapshot | null;
    const localHas = hasMeaningfulData(local);
    const cloudHas = hasMeaningfulData(cloud);
    const nowIso = new Date().toISOString();

    if (mode === 'pull' && cloud) {
      const applied = applySnapshotLocally(cloud, cloud.updated_at || nowIso);
      return { ...applied, syncedAt: cloud.updated_at || nowIso, userId, email };
    }

    let finalSnap: CloudBackupSnapshot;
    if (cloudHas && !localHas && cloud) {
      const applied = applySnapshotLocally(cloud, cloud.updated_at || nowIso);
      return { ...applied, syncedAt: cloud.updated_at || nowIso, userId, email };
    } else if (cloudHas && localHas && cloud) {
      finalSnap = mergeSnapshots(local, cloud);
    } else {
      finalSnap = { ...local, updated_at: nowIso };
    }

    await pushSnapshotToCloud(userId, finalSnap);
    const applied = applySnapshotLocally(finalSnap, nowIso);
    return { ...applied, syncedAt: nowIso, userId, email };
  } finally {
    isSyncInFlight = false;
  }
}
