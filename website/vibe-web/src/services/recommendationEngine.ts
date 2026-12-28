import { Track } from '../types';
import {
  loadDismissedTracks,
  loadLikedTracks,
  loadPlaylists,
  loadRecentTracks,
  loadTasteProfile,
} from './storage';

const DEFAULT_GENRE_VALENCE: Record<string, number> = {
  Shoegaze: 0.25,
  'Post-Punk': 0.22,
  Slowcore: 0.18,
  'Indie Folk': 0.35,
  'Bedroom Pop': 0.45,
  'Dream Pop': 0.5,
  Soul: 0.55,
  'Psychedelic Pop': 0.65,
  'Indie Rock': 0.7,
  'Jangle Pop': 0.75,
  Alternative: 0.72,
  'Indie Pop': 0.82,
  'Psychedelic Soul': 0.82,
  Country: 0.6,
  Pop: 0.8,
  Romantic: 0.65,
  Funk: 0.88,
  Chillwave: 0.78,
  'Indie R&B': 0.52,
};

export function getTrackValence(track: Track): number {
  if (track.moodValence !== undefined && track.moodValence !== null) {
    return track.moodValence;
  }
  if (track.genre && DEFAULT_GENRE_VALENCE[track.genre] !== undefined) {
    return DEFAULT_GENRE_VALENCE[track.genre];
  }
  return 0.55;
}

/**
 * Ranks recommendation candidates using Android's 3-criteria edge intelligence:
 * 1. Artist/genre affinity from swipe weights, recents, playlists, and likes.
 * 2. Mood pacing (detects sad streaks and pivots toward uplifting tracks).
 * 3. 1-in-3 exploration slotting ratio.
 */
export function getSmartRecommendations(
  candidates: Track[],
  currentTrackId?: string,
  extraExcludedIds: Set<string> = new Set()
): Track[] {
  const recents = loadRecentTracks();
  const playlists = loadPlaylists();
  const liked = loadLikedTracks();
  const dismissed = loadDismissedTracks();
  const tasteProfile = loadTasteProfile();

  const excludedSet = new Set<string>(extraExcludedIds);
  if (currentTrackId) excludedSet.add(currentTrackId);
  for (const d of dismissed) excludedSet.add(d.video_id);
  for (const l of liked) excludedSet.add(l.videoId);
  for (const pl of playlists) {
    for (const t of pl.tracks) excludedSet.add(t.videoId);
  }

  const artistAffinity = new Map<string, number>();
  const genreAffinity = new Map<string, number>();
  const recentArtistSet = new Set<string>();
  const recentGenreSet = new Set<string>();

  for (const [key, entry] of Object.entries(tasteProfile)) {
    if (entry.type === 'genre') {
      genreAffinity.set(key, (genreAffinity.get(key) || 0) + entry.score * 2.5);
    } else {
      artistAffinity.set(key, (artistAffinity.get(key) || 0) + entry.score * 2.5);
    }
  }

  const candidateMap = new Map(candidates.map((c) => [c.videoId, c]));
  const recentValences: number[] = [];
  const playCounts = new Map<string, number>();

  recents.slice(0, 25).forEach((r, idx) => {
    recentArtistSet.add(r.artist);
    if (r.genre) recentGenreSet.add(r.genre);
    playCounts.set(r.artist, (playCounts.get(r.artist) || 0) + 1);
    const match = candidateMap.get(r.videoId);
    if (idx < 6) recentValences.push(match ? getTrackValence(match) : 0.5);
  });

  for (const [artist, count] of playCounts.entries()) {
    artistAffinity.set(artist, (artistAffinity.get(artist) || 0) + Math.log(1 + count) * 3.0);
  }
  for (const pl of playlists) {
    for (const t of pl.tracks) {
      recentArtistSet.add(t.artist);
      artistAffinity.set(t.artist, (artistAffinity.get(t.artist) || 0) + 3.5);
    }
  }
  for (const l of liked) {
    recentArtistSet.add(l.artist);
    artistAffinity.set(l.artist, (artistAffinity.get(l.artist) || 0) + 4.0);
  }

  const isSadStreak =
    recentValences.length >= 3 &&
    (recentValences.reduce((a, b) => a + b, 0) / recentValences.length < 0.38 ||
      recentValences.slice(0, 3).every((v) => v < 0.38));

  const eligible = candidates.filter((t) => {
    if (!t.videoId || t.durationSec < 60 || t.durationSec > 600) return false;
    if (excludedSet.has(t.videoId)) return false;
    if ((artistAffinity.get(t.artist) ?? 0) <= -4.0) return false;
    if (t.genre && (genreAffinity.get(t.genre) ?? 0) <= -6.0) return false;
    return true;
  });

  const familiar: { track: Track; score: number }[] = [];
  const exploratory: { track: Track; score: number }[] = [];

  for (const track of eligible) {
    const isUnfamiliar =
      !recentArtistSet.has(track.artist) ||
      Boolean(track.genre && !recentGenreSet.has(track.genre));
    const valence = getTrackValence(track);
    let score =
      5.0 +
      (artistAffinity.get(track.artist) || 0) * 1.5 +
      (track.genre ? genreAffinity.get(track.genre) || 0 : 0) * 1.2;

    if (isSadStreak) {
      if (valence >= 0.72) score += 8.0 * (valence - 0.5);
      else if (valence < 0.35) score -= 4.0;
    }

    score += (Math.random() - 0.5) * 1.5;
    if (isUnfamiliar) exploratory.push({ track, score });
    else familiar.push({ track, score });
  }

  familiar.sort((a, b) => b.score - a.score);
  exploratory.sort((a, b) => b.score - a.score);

  const famQ = familiar.map((i) => ({ ...i.track }));
  const expQ = exploratory.map((i) => ({ ...i.track }));
  const finalDeck: Track[] = [];
  const used = new Set<string>();
  const maxDeck = Math.min(eligible.length, 25);

  for (let slot = 0; slot < maxDeck; slot++) {
    const exploreSlot = slot % 3 === 2;
    let picked: Track | null = null;
    let markExp = false;

    if (exploreSlot && expQ.length > 0) {
      while (expQ.length > 0) {
        const c = expQ.shift()!;
        if (!used.has(c.videoId)) {
          picked = c;
          markExp = true;
          break;
        }
      }
    }
    if (!picked && famQ.length > 0) {
      while (famQ.length > 0) {
        const c = famQ.shift()!;
        if (!used.has(c.videoId)) {
          picked = c;
          break;
        }
      }
    }
    if (!picked && expQ.length > 0) {
      while (expQ.length > 0) {
        const c = expQ.shift()!;
        if (!used.has(c.videoId)) {
          picked = c;
          markExp = true;
          break;
        }
      }
    }
    if (!picked) break;
    used.add(picked.videoId);
    picked.isExploratory = markExp;
    finalDeck.push(picked);
  }

  return finalDeck;
}
