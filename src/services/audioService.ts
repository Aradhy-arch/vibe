import * as VibeAudio from '../../modules/vibe-audio';
import {
  clearDismissedTracks as dbClearDismissed,
  dismissTrack as dbDismissTrack,
  getCachedStreamUrl,
  getDismissedTrackIds,
  getRecentTracks,
  setCachedStreamUrl,
} from '../db/database';
import { Track } from '../types';

/**
 * Searches for song tracks silently via NewPipeExtractor without any brand mentions.
 */
export async function searchTracks(query: string, smartAudioMatch: boolean = true): Promise<Track[]> {
  if (!query || query.trim().length === 0) return [];
  return await VibeAudio.searchTracks(query.trim(), smartAudioMatch);
}

/**
 * Resolves high-bitrate audio stream URL, checking the 2-hour SQLite cache first.
 */
export async function resolveStream(videoId: string): Promise<string | null> {
  // Check 2-hour SQLite cache first
  const cachedUrl = await getCachedStreamUrl(videoId);
  if (cachedUrl) {
    return cachedUrl;
  }

  // Resolve via native module NewPipeExtractor
  const resolvedUrl = await VibeAudio.resolveAudioStream(videoId);
  if (resolvedUrl) {
    await setCachedStreamUrl(videoId, resolvedUrl);
  }
  return resolvedUrl;
}

/**
 * Fetches locally generated recommendations seeded by random tracks
 * from listening history or playlists, filtering out any dismissed tracks.
 */
export async function getRecommendations(seedVideoIds?: string[]): Promise<Track[]> {
  const dismissedSet = await getDismissedTrackIds();
  const seeds: string[] = seedVideoIds && seedVideoIds.length > 0 ? [...seedVideoIds] : [];

  if (seeds.length === 0) {
    const recents = await getRecentTracks(5);
    if (recents.length > 0) {
      seeds.push(...recents.map((r) => r.videoId));
    }
  }

  const tracks: Track[] = [];
  const addedIds = new Set<string>();

  // If seeds available, query related tracks for each seed
  if (seeds.length > 0) {
    // Pick 2-3 seeds randomly
    const shuffledSeeds = seeds.sort(() => 0.5 - Math.random()).slice(0, 3);
    for (const seedId of shuffledSeeds) {
      const related = await VibeAudio.getRelatedTracks(seedId);
      for (const t of related) {
        if (!dismissedSet.has(t.videoId) && !addedIds.has(t.videoId)) {
          addedIds.add(t.videoId);
          tracks.push(t);
        }
      }
    }
  }

  // Fallback seed recommendations on fresh install or if pool is small
  if (tracks.length < 8) {
    const defaultSeeds = ['dQw4w9WgXcQ', 'kJQP7kiw5Fk', 'fJ9rUzIMcZQ'];
    for (const seedId of defaultSeeds) {
      const fallbackRelated = await VibeAudio.getRelatedTracks(seedId);
      for (const t of fallbackRelated) {
        if (!dismissedSet.has(t.videoId) && !addedIds.has(t.videoId)) {
          addedIds.add(t.videoId);
          tracks.push(t);
        }
      }
    }
  }

  return tracks.sort(() => 0.5 - Math.random());
}

export async function dismissRecommendation(videoId: string): Promise<void> {
  await dbDismissTrack(videoId);
}

export async function clearAllDismissed(): Promise<void> {
  await dbClearDismissed();
}
