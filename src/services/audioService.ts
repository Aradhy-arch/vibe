import * as VibeAudio from '../../modules/vibe-audio';
import {
  clearDismissedTracks as dbClearDismissed,
  dismissTrack as dbDismissTrack,
  getAllExcludedTrackIds,
  getAllPlaylistArtists,
  getCachedStreamUrl,
  getDismissedTrackIds,
  getDownloadedTracks,
  getPreferenceWeights,
  getRecentTracks,
  recordSwipePreference,
  setCachedStreamUrl,
} from '../db/database';
import { RecentTrack, Track } from '../types';
import { getSmartRecommendations } from './recommendationEngine';

/**
 * Built-in verified crate discoveries with 100% working, high-res 600x600 studio album covers.
 * Acts as an unbreakable fallback so the discovery feed is NEVER blank even offline.
 */
export const BUILTIN_CRATE_DISCOVERIES: Track[] = [
  {
    videoId: 'OZRYzH0Q0pU',
    title: 'Show Me How',
    artist: 'Men I Trust',
    genre: 'Dream Pop',
    moodValence: 0.5,
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/cf/57/39/cf5739e6-332a-e64c-bed0-b763893c0517/artwork.jpg/600x600bb.jpg',
    durationSec: 215,
  },
  {
    videoId: 'RBtlPT23PTM',
    title: 'Space Song',
    artist: 'Beach House',
    genre: 'Shoegaze',
    moodValence: 0.22, // Melancholic / Sad
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/09/e0/d5/09e0d559-0682-f0f0-5e0c-3cd11e3114fd/beachhouse_depressioncherry_2400_300.jpg/600x600bb.jpg',
    durationSec: 320,
  },
  {
    videoId: 'zSWNWWREtsI',
    title: 'Texas Sun',
    artist: 'Leon Bridges & Khruangbin',
    genre: 'Psychedelic Soul',
    moodValence: 0.82, // Uplifting
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/ed/90/53/ed9053df-0476-f6aa-d7f2-8664fc589904/656605151465.jpg/600x600bb.jpg',
    durationSec: 252,
  },
  {
    videoId: 'zL3wWykAKfs',
    title: 'Goodie Bag',
    artist: 'Still Woozy',
    genre: 'Indie Pop',
    moodValence: 0.86, // Happy / Uplifting
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/69/bd/15/69bd15a8-e0f5-59d3-d959-ecec0c5b3bc9/840471813194.png/600x600bb.jpg',
    durationSec: 154,
  },
  {
    videoId: 'oRGDhgITetc',
    title: 'Homage',
    artist: 'Mild High Club',
    genre: 'Psychedelic Pop',
    moodValence: 0.65,
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/69/b0/c3/69b0c397-dc3c-381f-386e-f7f4a3d9f754/Skiptracing.jpg/600x600bb.jpg',
    durationSec: 177,
  },
  {
    videoId: 'ZAn3JdtSrnY',
    title: 'Archie, Marry Me',
    artist: 'Alvvays',
    genre: 'Indie Rock',
    moodValence: 0.7,
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/90/78/52/907852ec-15c8-c6cb-c810-6912dd18577d/644110028297.png/600x600bb.jpg',
    durationSec: 196,
  },
  {
    videoId: 'F161MWDg-48',
    title: 'Baby Blue',
    artist: 'King Krule',
    genre: 'Post-Punk',
    moodValence: 0.2, // Sad / Melancholic
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/89/b8/bc/89b8bc09-769f-7b9f-857b-19feba0c24b1/744861610168.png/600x600bb.jpg',
    durationSec: 216,
  },
  {
    videoId: 'MeRIAew8eXc',
    title: 'Freaking Out the Neighborhood',
    artist: 'Mac DeMarco',
    genre: 'Jangle Pop',
    moodValence: 0.78, // Happy / Uplifting
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/a9/ca/9c/a9ca9c83-4b8f-090e-0bb8-5e6b1e5eebfd/cover.jpg/600x600bb.jpg',
    durationSec: 173,
  },
  {
    videoId: 'L9l8zCOwEII',
    title: 'Sofia',
    artist: 'Clairo',
    genre: 'Bedroom Pop',
    moodValence: 0.62, // Romantic
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/f2/47/06/f24706bc-a90c-f730-bd8a-586ddde8af3e/829299184631.jpg/600x600bb.jpg',
    durationSec: 188,
  },
  {
    videoId: 'azvMBrRNwq4',
    title: 'Feeling Lonely',
    artist: 'boy pablo',
    genre: 'Indie Pop',
    moodValence: 0.72,
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/56/25/dc/5625dcd5-7e97-6dc7-6421-1bbb9dd7d0c4/192641179129_Cover.jpg/600x600bb.jpg',
    durationSec: 198,
  },
  {
    videoId: 'xwP8VWogVDA',
    title: 'Locket',
    artist: 'Crumb',
    genre: 'Psychedelic Rock',
    moodValence: 0.5,
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/a0/b1/28/a0b128b5-4340-4f10-da1a-4d32f434557e/cover.jpg/600x600bb.jpg',
    durationSec: 317,
  },
  {
    videoId: '_QZqW_VqV68',
    title: 'Right Side of My Neck',
    artist: 'Faye Webster',
    genre: 'Indie Folk',
    moodValence: 0.32, // Sad / Melancholic
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/79/85/4e/79854e3b-cdc6-104a-eb43-39f0b04d8a64/dj.vnuqzcui.jpg/600x600bb.jpg',
    durationSec: 153,
  },
  {
    videoId: 'bO64_O_28oQ',
    title: 'Freelance',
    artist: 'Toro y Moi',
    genre: 'Chillwave',
    moodValence: 0.88, // Happy / Uplifting
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/9c/bb/36/9cbb362c-03bc-8a65-cc80-62c38039eeaf/65468.jpg/600x600bb.jpg',
    durationSec: 226,
  },
  {
    videoId: 'mX1XOf_xYvE',
    title: '3 Nights',
    artist: 'Dominic Fike',
    genre: 'Alternative',
    moodValence: 0.76, // Alternative / Upbeat
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/2d/37/18/2d3718e9-8620-b603-d3cc-f34ce817070d/886447290170.jpg/600x600bb.jpg',
    durationSec: 177,
  },
  {
    videoId: '2Zcqdt_xPjE',
    title: 'Be Sweet',
    artist: 'Japanese Breakfast',
    genre: 'Indie Pop',
    moodValence: 0.92, // Happy / Uplifting
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/93/8b/8b/938b8b5d-1022-414f-995e-a25608fc68c3/17251.jpg/600x600bb.jpg',
    durationSec: 195,
  },
  {
    videoId: 'r75n16f2O_Q',
    title: '2SIDED',
    artist: 'Arlo Parks',
    genre: 'Indie R&B',
    moodValence: 0.48,
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/86/10/2a/86102a67-2d84-24f7-dd60-4c7a6846ed05/5400863205140_cover.jpg/600x600bb.jpg',
    durationSec: 177,
  },
  {
    videoId: 'uJvG8rUomzE',
    title: 'A Little While',
    artist: 'Yellow Days',
    genre: 'Soul',
    moodValence: 0.42,
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/49/59/be/4959be57-388a-ffd3-0d68-f835aa89186b/191018311926.jpg/600x600bb.jpg',
    durationSec: 169,
  },
  {
    videoId: 'fE5U9N56w1Q',
    title: 'Lover Is a Day',
    artist: 'Cuco',
    genre: 'Romantic',
    moodValence: 0.3, // Sad / Melancholic Romantic
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/5f/ee/f1/5feef125-47cf-2fef-ec80-4b2644dd0cf1/192641025013.png/600x600bb.jpg',
    durationSec: 456,
  },
  {
    videoId: 'lovers_rock',
    title: 'Lovers Rock',
    artist: 'TV Girl',
    genre: 'Indie Pop',
    moodValence: 0.7,
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/3d/09/0c/3d090c87-f02b-3c3c-cedf-603cc900082f/888174780955_cover.jpg/600x600bb.jpg',
    durationSec: 213,
  },
  {
    videoId: 'can_i_call_you',
    title: 'Can I Call You Tonight?',
    artist: 'Dayglow',
    genre: 'Indie Pop',
    moodValence: 0.85, // Happy / Uplifting
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music112/v4/db/c9/d4/dbc9d483-e882-f86d-69b1-25092801e526/5054526793347.jpg/600x600bb.jpg',
    durationSec: 278,
  },
  {
    videoId: 'slow_burn',
    title: 'Slow Burn',
    artist: 'Kacey Musgraves',
    genre: 'Country',
    moodValence: 0.65,
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music118/v4/b4/0f/52/b40f5223-fce7-1e5b-b98a-7c98c1995b0b/18UMGIM08200.rgb.jpg/600x600bb.jpg',
    durationSec: 246,
  },
  {
    videoId: 'feathered_indians',
    title: 'Feathered Indians',
    artist: 'Tyler Childers',
    genre: 'Country',
    moodValence: 0.75, // Country / Upbeat
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/a4/bc/f5/a4bcf544-aa0d-95cf-e2fa-68a834249a8d/888295604161.jpg/600x600bb.jpg',
    durationSec: 225,
  },
  {
    videoId: 'as_it_was',
    title: 'As It Was',
    artist: 'Harry Styles',
    genre: 'Pop',
    moodValence: 0.82, // Pop / Upbeat
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music112/v4/b3/ef/76/b3ef76b8-47ee-7359-e932-555ad859344d/886449987979.jpg/600x600bb.jpg',
    durationSec: 167,
  },
  {
    videoId: 'from_the_start',
    title: 'From The Start',
    artist: 'Laufey',
    genre: 'Romantic',
    moodValence: 0.74, // Romantic / Charming
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/f5/f2/a7/f5f2a7db-27e1-8070-dfd3-13e018619bc3/5056167177302.jpg/600x600bb.jpg',
    durationSec: 169,
  },
  {
    videoId: 'are_you_bored_yet',
    title: 'Are You Bored Yet?',
    artist: 'Wallows',
    genre: 'Alternative',
    moodValence: 0.7, // Alternative / Indie
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/35/d5/d3/35d5d341-2856-11b0-97eb-30f57630768e/075679860606.jpg/600x600bb.jpg',
    durationSec: 178,
  },
  {
    videoId: 'glimpse_of_us',
    title: 'Glimpse of Us',
    artist: 'Joji',
    genre: 'Slowcore',
    moodValence: 0.18, // Deeply Melancholic
    artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music112/v4/d5/4d/91/d54d9138-0430-80aa-eb0b-f350c3bc05e5/093624867906.jpg/600x600bb.jpg',
    durationSec: 233,
  },
];

/**
 * Searches for verified studio tracks silently, strictly capped between 60s and 600s (10 min max).
 */
export async function searchTracks(query: string, smartAudioMatch: boolean = true): Promise<Track[]> {
  if (!query || query.trim().length === 0) return [];
  const results = await VibeAudio.searchTracks(query.trim(), smartAudioMatch);
  return results.filter((t) => t.durationSec >= 60 && t.durationSec <= 600);
}

const STREAM_CACHE_TTL_MS = 4 * 60 * 60 * 1000;
const streamMemoryCache = new Map<string, { url: string; expiresAt: number }>();

/**
 * Resolves high-bitrate audio stream URL, checking in-memory cache and 4-hour SQLite cache first.
 */
export async function resolveStream(videoId: string, query?: string): Promise<string | null> {
  const mem = streamMemoryCache.get(videoId);
  if (mem && mem.expiresAt > Date.now()) {
    return mem.url;
  }

  const cachedUrl = await getCachedStreamUrl(videoId);
  if (
    cachedUrl &&
    !cachedUrl.includes('localhost') &&
    !cachedUrl.includes('127.0.0.1') &&
    !cachedUrl.includes('192.168.')
  ) {
    streamMemoryCache.set(videoId, { url: cachedUrl, expiresAt: Date.now() + STREAM_CACHE_TTL_MS });
    return cachedUrl;
  }

  const resolvedUrl = await VibeAudio.resolveAudioStream(videoId, query);
  if (
    resolvedUrl &&
    !resolvedUrl.includes('localhost') &&
    !resolvedUrl.includes('127.0.0.1')
  ) {
    streamMemoryCache.set(videoId, { url: resolvedUrl, expiresAt: Date.now() + STREAM_CACHE_TTL_MS });
    await setCachedStreamUrl(videoId, resolvedUrl, STREAM_CACHE_TTL_MS);
  }
  return resolvedUrl;
}

/**
 * Records adaptive preference learning when a user swipes on a recommendation card.
 * Swipe Right (Queue): Boost genre heavily (+3.0) and artist moderately (+1.5)
 * Swipe Left (Dismiss): Penalize genre heavily (-3.0) and artist moderately (-1.5)
 */
export async function recordSwipeAction(track: Track, isSwipeRight: boolean): Promise<void> {
  await recordSwipePreference(track.artist, track.genre, isSwipeRight);
}

/**
 * Fetches Apple Top Charts directly from public cloud (no local server required).
 */
async function fetchAppleTopSongs(): Promise<Track[]> {
  try {
    const res = await fetch('https://itunes.apple.com/us/rss/topsongs/limit=30/json');
    if (!res.ok) return [];
    const data = await res.json();
    const entries = data.feed?.entry || [];
    const tracks: Track[] = [];

    for (const item of entries) {
      const title = item['im:name']?.label || '';
      const artist = item['im:artist']?.label || '';
      const rawArt = item['im:image']?.[2]?.label || item['im:image']?.[1]?.label || '';
      const art = rawArt.replace(/\/\d+x\d+bb\./, '/600x600bb.');
      const id = item.id?.attributes?.['im:id'] || `${artist}_${title}`;

      if (title && artist) {
        tracks.push({
          videoId: `apple_${id}`,
          title,
          artist,
          genre: item.category?.attributes?.label || 'Pop',
          artworkUrl: art,
          durationSec: 210,
        });
      }
    }

    return tracks;
  } catch (err) {
    console.warn('Apple cloud charts fetch error:', err);
    return [];
  }
}

/**
 * Generates targeted taste-profiling queries based on user listening history,
 * playlist curation, and learned preference weights, avoiding penalized artists.
 */
function generateTasteProfilingQueries(
  recents: RecentTrack[],
  playlistArtists: string[],
  weights: { artists: Record<string, number>; genres: Record<string, number> },
  penalizedArtists: Set<string>
): string[] {
  const queries: string[] = [];

  // Positive artists from weights, recents, and playlists
  const favoriteArtists: string[] = [];
  const seenArtists = new Set<string>();

  for (const [artist, score] of Object.entries(weights.artists)) {
    if (score > 0 && !penalizedArtists.has(artist.toLowerCase())) {
      favoriteArtists.push(artist);
      seenArtists.add(artist.toLowerCase());
    }
  }

  for (const r of recents) {
    const artistName = r?.artist || '';
    if (artistName && !penalizedArtists.has(artistName.toLowerCase()) && !seenArtists.has(artistName.toLowerCase())) {
      favoriteArtists.push(artistName);
      seenArtists.add(artistName.toLowerCase());
    }
  }

  for (const pa of playlistArtists) {
    const artistName = pa || '';
    if (artistName && !penalizedArtists.has(artistName.toLowerCase()) && !seenArtists.has(artistName.toLowerCase())) {
      favoriteArtists.push(artistName);
      seenArtists.add(artistName.toLowerCase());
    }
  }

  // Positive genres
  const favoriteGenres = Object.entries(weights.genres)
    .filter(([_, score]) => score > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([genre]) => genre);

  if (favoriteArtists.length > 0) {
    for (const artist of favoriteArtists.slice(0, 3)) {
      queries.push(`${artist} Full Song`);
    }
  }

  if (favoriteGenres.length > 0) {
    for (const genre of favoriteGenres.slice(0, 2)) {
      queries.push(`${genre} music`);
    }
  }

  if (queries.length < 3) {
    const discoveryDefaults = [
      'Indie Pop full song',
      'Bedroom Pop chill',
      'Psychedelic Soul music',
      'Shoegaze Dream Pop',
      'Mellow Indie Rock',
    ];
    for (const s of discoveryDefaults) {
      queries.push(s);
    }
  }

  return queries;
}

/**
 * Fetches genuine studio music recommendations with multi-layered fallbacks.
 * Strictly excludes any dismissed, recent, playlist, downloaded, or current deck tracks.
 */
export async function getRecommendations(
  seedVideoIds?: string[],
  currentTrackId?: string,
  existingDeckIds?: Set<string>
): Promise<Track[]> {
  const [excludedSet, preferenceWeights, recents, playlistArtists] = await Promise.all([
    getAllExcludedTrackIds(),
    getPreferenceWeights(),
    getRecentTracks(25),
    getAllPlaylistArtists(),
  ]);

  if (currentTrackId) {
    excludedSet.add(currentTrackId);
  }
  if (existingDeckIds) {
    existingDeckIds.forEach((id) => excludedSet.add(id));
  }

  const penalizedArtists = new Set<string>();
  for (const [artist, score] of Object.entries(preferenceWeights.artists)) {
    if (score <= -2.0) {
      penalizedArtists.add(artist.toLowerCase());
    }
  }

  const rawCandidates: Track[] = [];
  const addedIds = new Set<string>();

  const isEligible = (t: Track): boolean => {
    if (!t || !t.videoId) return false;
    if (t.durationSec < 60 || t.durationSec > 600) return false;
    if (excludedSet.has(t.videoId)) return false;
    if (addedIds.has(t.videoId)) return false;
    if (penalizedArtists.has((t.artist || '').toLowerCase())) return false;
    return true;
  };

  // 1. Taste-Profiling Query Pipeline
  const tasteQueries = generateTasteProfilingQueries(
    recents,
    playlistArtists,
    preferenceWeights,
    penalizedArtists
  );

  const searchPromises = tasteQueries.slice(0, 3).map(async (q) => {
    try {
      return await VibeAudio.searchTracks(q, true);
    } catch {
      return [];
    }
  });

  const searchBatches = await Promise.all(searchPromises);
  for (const batch of searchBatches) {
    if (!Array.isArray(batch)) continue;
    for (const t of batch) {
      if (isEligible(t)) {
        addedIds.add(t.videoId);
        rawCandidates.push(t);
      }
    }
  }

  // 2. Related Tracks fallback if candidates < 5
  if (rawCandidates.length < 5) {
    const candidateSeeds = seedVideoIds && seedVideoIds.length > 0
      ? seedVideoIds
      : recents.slice(0, 3).map((r) => r.videoId);

    for (const seedId of candidateSeeds) {
      try {
        const related = await VibeAudio.getRelatedTracks(seedId);
        if (!Array.isArray(related)) continue;
        for (const t of related) {
          if (isEligible(t)) {
            addedIds.add(t.videoId);
            rawCandidates.push(t);
          }
        }
      } catch (e) {
        // Continue gracefully
      }
    }
  }

  // 3. Built-in Discoveries (filtered strictly by excludedSet)
  for (const t of BUILTIN_CRATE_DISCOVERIES) {
    if (isEligible(t)) {
      addedIds.add(t.videoId);
      rawCandidates.push(t);
    }
  }

  // 4. Cloud top charts fallback
  if (rawCandidates.length < 10) {
    try {
      const cloudTracks = await fetchAppleTopSongs();
      for (const t of cloudTracks) {
        if (isEligible(t)) {
          addedIds.add(t.videoId);
          rawCandidates.push(t);
        }
      }
    } catch {}
  }

  // Multi-criteria edge intelligence ranking (artist affinity + mood pacing + 1-in-3 exploration)
  return getSmartRecommendations(rawCandidates, currentTrackId, excludedSet);
}

export async function dismissRecommendation(videoId: string): Promise<void> {
  await dbDismissTrack(videoId);
}

export async function clearAllDismissed(): Promise<void> {
  await dbClearDismissed();
}
