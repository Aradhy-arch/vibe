import {
  getAllPlaylistArtists,
  getDownloadedTracks,
  getPreferenceWeights,
  getRecentTracks,
} from '../db/database';
import { Track } from '../types';

/**
 * Fallback genre-to-valence heuristic mapping for tracks without explicit valence.
 * Scale: 0.0 (deeply sad/melancholic) to 1.0 (euphoric/joyful/upbeat).
 */
const DEFAULT_GENRE_VALENCE: Record<string, number> = {
  Shoegaze: 0.25,
  'Post-Punk': 0.22,
  Slowcore: 0.18,
  'Indie Folk': 0.35,
  'Bedroom Pop': 0.45,
  'Dream Pop': 0.50,
  Soul: 0.55,
  'Psychedelic Pop': 0.65,
  'Indie Rock': 0.70,
  'Jangle Pop': 0.75,
  Alternative: 0.72,
  'Indie Pop': 0.82,
  'Psychedelic Soul': 0.82,
  Country: 0.60,
  Pop: 0.80,
  Romantic: 0.65,
  Funk: 0.88,
  Chillwave: 0.78,
  'Indie R&B': 0.52,
};

/**
 * Returns the estimated mood valence (0.0 = sad, 1.0 = happy) of a track.
 */
export function getTrackValence(track: Track): number {
  if (track.moodValence !== undefined && track.moodValence !== null) {
    return track.moodValence;
  }
  if (track.genre && DEFAULT_GENRE_VALENCE[track.genre] !== undefined) {
    return DEFAULT_GENRE_VALENCE[track.genre];
  }
  return 0.55; // Neutral baseline
}

interface UserProfile {
  artistAffinity: Map<string, number>;
  genreAffinity: Map<string, number>;
  topArtists: string[];
  topGenres: string[];
  recentArtistSet: Set<string>;
  recentGenreSet: Set<string>;
  isSadStreak: boolean;
  averageValence: number;
}

/**
 * Analyzes local SQLite signals to build the user's multi-criteria listening profile.
 * - Criteria 1: Artist preference weights, play frequency, offline downloads, playlist tracks.
 * - Criteria 2: Mood pacing (detects sad streaks and tracks preferred musical tours).
 */
async function buildUserProfile(candidateMap: Map<string, Track>): Promise<UserProfile> {
  const [preferenceWeights, recents, downloads, playlistArtists] = await Promise.all([
    getPreferenceWeights(),
    getRecentTracks(25),
    getDownloadedTracks(),
    getAllPlaylistArtists(),
  ]);

  const artistAffinity = new Map<string, number>();
  const genreAffinity = new Map<string, number>();
  const recentArtistSet = new Set<string>();
  const recentGenreSet = new Set<string>();

  // 1. Process swipe weights from preference_weights table
  for (const [artist, weight] of Object.entries(preferenceWeights.artists)) {
    artistAffinity.set(artist, (artistAffinity.get(artist) || 0) + weight * 2.5);
  }
  for (const [genre, weight] of Object.entries(preferenceWeights.genres)) {
    genreAffinity.set(genre, (genreAffinity.get(genre) || 0) + weight * 2.5);
  }

  // 2. Process recent listening history
  const recentValences: number[] = [];
  const artistPlayCounts = new Map<string, number>();

  for (let i = 0; i < recents.length; i++) {
    const r = recents[i];
    recentArtistSet.add(r.artist);
    artistPlayCounts.set(r.artist, (artistPlayCounts.get(r.artist) || 0) + 1);

    // Look up valence
    const matchingCandidate = candidateMap.get(r.videoId);
    const valence = matchingCandidate ? getTrackValence(matchingCandidate) : 0.5;
    if (i < 6) {
      // Focus on last 6 tracks for mood state
      recentValences.push(valence);
    }
  }

  // Recents frequency boost: logarithmic scaling so repeat listening builds affinity
  for (const [artist, count] of artistPlayCounts.entries()) {
    const boost = Math.log(1 + count) * 3.0;
    artistAffinity.set(artist, (artistAffinity.get(artist) || 0) + boost);
  }

  // 3. Process explicit downloads (+4.0 boost)
  for (const d of downloads) {
    recentArtistSet.add(d.artist);
    artistAffinity.set(d.artist, (artistAffinity.get(d.artist) || 0) + 4.0);
  }

  // 4. Process playlist tracks (+3.5 boost)
  for (const artist of playlistArtists) {
    recentArtistSet.add(artist);
    artistAffinity.set(artist, (artistAffinity.get(artist) || 0) + 3.5);
  }

  // 5. Criteria 2: Mood Pacing & Sad Streak Detection
  let isSadStreak = false;
  let averageValence = 0.55;

  if (recentValences.length >= 3) {
    const sum = recentValences.reduce((acc, v) => acc + v, 0);
    averageValence = sum / recentValences.length;

    // Trigger if average valence < 0.38 OR last 3 consecutive songs were sad (< 0.35)
    const consecutiveSad = recentValences.slice(0, 3).every((v) => v < 0.38);
    if (averageValence < 0.38 || consecutiveSad) {
      isSadStreak = true;
    }
  }

  // Sort top artists and genres
  const topArtists = Array.from(artistAffinity.entries())
    .sort((a, b) => b[1] - a[1])
    .filter(([_, score]) => score > 0)
    .map(([artist]) => artist);

  const topGenres = Array.from(genreAffinity.entries())
    .sort((a, b) => b[1] - a[1])
    .filter(([_, score]) => score > 0)
    .map(([genre]) => genre);

  return {
    artistAffinity,
    genreAffinity,
    topArtists,
    topGenres,
    recentArtistSet,
    recentGenreSet,
    isSadStreak,
    averageValence,
  };
}

/**
 * Intelligent recommendation ranker operating on the three user criteria:
 * 1. Criteria 1: Artist preference (boosts favorite artists in familiar slots).
 * 2. Criteria 2: Musical tours & sad-to-happy mood pacing (detects sad streaks and pivots with uplifting music).
 * 3. Criteria 3: Musical exploration (1-in-3 chance of showing an explanatory recommendation).
 */
export async function getSmartRecommendations(
  candidates: Track[],
  currentTrackId?: string,
  dismissedSet: Set<string> = new Set()
): Promise<Track[]> {
  const candidateMap = new Map<string, Track>();
  candidates.forEach((t) => candidateMap.set(t.videoId, t));

  const profile = await buildUserProfile(candidateMap);

  // Filter eligible candidates
  const eligibleCandidates = candidates.filter((t) => {
    if (t.durationSec < 60 || t.durationSec > 600) return false;
    if (currentTrackId && t.videoId === currentTrackId) return false;
    if (dismissedSet.has(t.videoId)) return false;

    // Respect heavy left-swipe penalties
    const artistScore = profile.artistAffinity.get(t.artist) ?? 0;
    if (artistScore <= -4.0) return false;

    if (t.genre) {
      const genreScore = profile.genreAffinity.get(t.genre) ?? 0;
      if (genreScore <= -6.0) return false;
    }

    return true;
  });

  // Partition into Familiar Candidates vs. Exploratory Candidates
  const familiarCandidates: { track: Track; score: number }[] = [];
  const exploratoryCandidates: { track: Track; score: number }[] = [];

  for (const track of eligibleCandidates) {
    const isUnfamiliarArtist = !profile.recentArtistSet.has(track.artist);
    const isUnfamiliarGenre = track.genre ? !profile.recentGenreSet.has(track.genre) : false;
    const isExploratory = isUnfamiliarArtist || isUnfamiliarGenre;

    const artistAffinityScore = profile.artistAffinity.get(track.artist) || 0;
    const genreAffinityScore = track.genre ? profile.genreAffinity.get(track.genre) || 0 : 0;
    const valence = getTrackValence(track);

    // Base scoring
    let score = 5.0 + artistAffinityScore * 1.5 + genreAffinityScore * 1.2;

    // Criteria 2: Sad-to-Happy Mood Pacing
    if (profile.isSadStreak) {
      if (valence >= 0.72) {
        // Heavy boost to uplifting tracks during a sad streak
        score += 8.0 * (valence - 0.5);
      } else if (valence < 0.35) {
        // Gently depress further sad tracks so the user gets an uplifting transition
        score -= 4.0;
      }
    }

    // Add mild randomization so decks remain fresh on refresh
    const jitter = (Math.random() - 0.5) * 1.5;
    score += jitter;

    if (isExploratory) {
      exploratoryCandidates.push({ track, score });
    } else {
      familiarCandidates.push({ track, score });
    }
  }

  // Sort pools descending by score
  familiarCandidates.sort((a, b) => b.score - a.score);
  exploratoryCandidates.sort((a, b) => b.score - a.score);

  const familiarQueue = familiarCandidates.map((item) => ({ ...item.track }));
  const exploratoryQueue = exploratoryCandidates.map((item) => ({ ...item.track }));

  const finalDeck: Track[] = [];
  const totalDeckSize = Math.min(candidates.length, 25);
  const usedVideoIds = new Set<string>();

  // Criteria 3: 1-in-3 Exploration Slotting Ratio
  // For every 3 cards: 2 familiar (67%), 1 exploratory with explanation (33%)
  for (let slot = 0; slot < totalDeckSize; slot++) {
    const isExplorationSlot = slot % 3 === 2; // Slots 2, 5, 8, 11... (~33%)

    let pickedTrack: Track | null = null;
    let markAsExploratory = false;

    if (isExplorationSlot && exploratoryQueue.length > 0) {
      // Find first unused exploratory candidate
      while (exploratoryQueue.length > 0) {
        const candidate = exploratoryQueue.shift()!;
        if (!usedVideoIds.has(candidate.videoId)) {
          pickedTrack = candidate;
          markAsExploratory = true;
          break;
        }
      }
    }

    // Fallback to familiar candidate if exploratory is empty or this is a familiar slot
    if (!pickedTrack && familiarQueue.length > 0) {
      while (familiarQueue.length > 0) {
        const candidate = familiarQueue.shift()!;
        if (!usedVideoIds.has(candidate.videoId)) {
          pickedTrack = candidate;
          markAsExploratory = false;
          break;
        }
      }
    }

    // Secondary fallback: pull from exploratory if familiar ran out
    if (!pickedTrack && exploratoryQueue.length > 0) {
      while (exploratoryQueue.length > 0) {
        const candidate = exploratoryQueue.shift()!;
        if (!usedVideoIds.has(candidate.videoId)) {
          pickedTrack = candidate;
          markAsExploratory = true;
          break;
        }
      }
    }

    if (!pickedTrack) break;

    usedVideoIds.add(pickedTrack.videoId);

    // Apply Criteria 3 metadata
    pickedTrack.isExploratory = markAsExploratory;
    pickedTrack.explanation = undefined;

    finalDeck.push(pickedTrack);
  }

  return finalDeck;
}
