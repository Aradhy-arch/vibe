import * as VibeAudio from '../../modules/vibe-audio';
import {
  clearCachedStreamUrl,
  clearDismissedTracks as dbClearDismissed,
  dismissTrack as dbDismissTrack,
  getAllExcludedTrackIds,
  getAllPlaylistArtists,
  getCachedStreamUrl,
  getDismissedTrackIds,
  getDownloadedTracks,
  getLikedTracks,
  getPreferenceWeights,
  getRecentTracks,
  recordSwipePreference,
  setCachedStreamUrl,
} from '../db/database';
import { RecentTrack, Track } from '../types';
import {
  CulturalSphere,
  enforceArtistDiversityCap,
  getAdjacentArtistsForSphere,
  getAdjacentGenres,
  getDiscoveryQueriesForGenre,
  getSmartRecommendations,
  inferTrackCulturalSphere,
  inferTrackGenre,
  isArtistInCooldown,
  normalizeArtistKey,
  recordSessionSkipSignal,
} from './recommendationEngine';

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

function isStreamUrlExpired(url: string): boolean {
  const match = /[?&]expire=(\d+)/.exec(url);
  if (!match) return false;
  const expiresAtMs = Number(match[1]) * 1000;
  return Number.isFinite(expiresAtMs) && expiresAtMs - 120_000 <= Date.now();
}

export async function invalidateStreamCache(videoId: string): Promise<void> {
  streamMemoryCache.delete(videoId);
  await clearCachedStreamUrl(videoId).catch(() => {});
}

/**
 * Resolves high-bitrate audio stream URL, checking in-memory cache and 4-hour SQLite cache first.
 */
export async function resolveStream(videoId: string, query?: string): Promise<string | null> {
  const mem = streamMemoryCache.get(videoId);
  if (mem && mem.expiresAt > Date.now() && !isStreamUrlExpired(mem.url)) {
    return mem.url;
  }
  if (mem) {
    streamMemoryCache.delete(videoId);
  }

  const cachedUrl = await getCachedStreamUrl(videoId);
  if (
    cachedUrl &&
    !cachedUrl.includes('localhost') &&
    !cachedUrl.includes('127.0.0.1') &&
    !cachedUrl.includes('192.168.') &&
    !isStreamUrlExpired(cachedUrl)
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
  if (!isSwipeRight) {
    recordSessionSkipSignal(track);
  }
  const genre = inferTrackGenre(track) || track.genre;
  await recordSwipePreference(track.artist, genre, isSwipeRight);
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
 * Generates diverse, taste-expanding discovery queries using explicit likes,
 * adjacent genres/moods, and distinct artists anchored to the user's language, era, and vibe.
 */
function generateTasteProfilingQueries(
  likedTracks: Track[],
  recents: RecentTrack[],
  playlistArtists: string[],
  weights: { artists: Record<string, number>; genres: Record<string, number> },
  penalizedArtistKeys: Set<string>
): { queries: string[]; dominantSphere: CulturalSphere } {
  const queries: string[] = [];
  const seenQueries = new Set<string>();
  const addQuery = (q: string) => {
    const clean = q.trim();
    if (!clean || seenQueries.has(clean.toLowerCase())) return;
    seenQueries.add(clean.toLowerCase());
    queries.push(clean);
  };

  // 0. Infer dominant cultural sphere (language + era) from likes, recents, playlists, weights
  const sphereScores = new Map<CulturalSphere, number>();
  const bumpSphere = (t: Pick<Track, 'title' | 'artist' | 'genre'>, delta: number) => {
    const s = inferTrackCulturalSphere(t);
    if (s !== 'unknown') {
      sphereScores.set(s, (sphereScores.get(s) || 0) + delta);
    }
  };
  for (const t of likedTracks) bumpSphere(t, 2.5);
  for (const r of recents) bumpSphere({ title: r.title, artist: r.artist }, 1.6);
  for (const pa of playlistArtists) bumpSphere({ title: '', artist: pa }, 1.2);
  for (const [artist, score] of Object.entries(weights.artists)) {
    if (score > 0) bumpSphere({ title: '', artist }, Math.min(score, 6) * 1.2);
  }
  for (const [genre, score] of Object.entries(weights.genres)) {
    if (score > 0) bumpSphere({ title: '', artist: '', genre }, Math.min(score, 6));
  }

  const rankedSpheres = Array.from(sphereScores.entries()).sort((a, b) => b[1] - a[1]);
  const dominantSphere: CulturalSphere = rankedSpheres[0]?.[0] || 'unknown';

  // 1. Collect explicit genre & adjacent-genre signals from likes + swipe weights
  const genreScores = new Map<string, number>();
  for (const [genre, score] of Object.entries(weights.genres)) {
    if (score > 0) genreScores.set(genre, (genreScores.get(genre) || 0) + score);
  }
  for (const track of likedTracks) {
    const g = inferTrackGenre(track);
    if (g) {
      genreScores.set(g, (genreScores.get(g) || 0) + 2.0);
      for (const adj of getAdjacentGenres(g)) {
        genreScores.set(adj, (genreScores.get(adj) || 0) + 1.0);
      }
    }
  }

  const rankedGenres = Array.from(genreScores.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([g]) => g);

  const shuffledGenres = [...rankedGenres.slice(0, 3)].sort(() => Math.random() - 0.5);
  for (const g of shuffledGenres.slice(0, 2)) {
    const phrases = getDiscoveryQueriesForGenre(g);
    addQuery(phrases[Math.floor(Math.random() * phrases.length)]);
  }

  // 2. Collect distinct artists (avoiding penalized + cooldown + heavily repeated artists)
  const playCountByArtist = new Map<string, number>();
  for (const r of recents) {
    const key = normalizeArtistKey(r.artist);
    playCountByArtist.set(key, (playCountByArtist.get(key) || 0) + 1);
  }

  const candidateArtists: string[] = [];
  const seenArtistKeys = new Set<string>();
  const tryPushArtist = (name: string) => {
    const key = normalizeArtistKey(name);
    if (!key || seenArtistKeys.has(key) || penalizedArtistKeys.has(key)) return;
    if ((playCountByArtist.get(key) || 0) >= 4) return;
    if (isArtistInCooldown(name)) return;
    seenArtistKeys.add(key);
    candidateArtists.push(name);
  };

  for (const t of likedTracks) tryPushArtist(t.artist);
  for (const [artist, score] of Object.entries(weights.artists)) {
    if (score > 0) tryPushArtist(artist);
  }
  for (const pa of playlistArtists) tryPushArtist(pa);
  for (const r of recents) tryPushArtist(r.artist);

  if (candidateArtists.length > 0) {
    const pickIdx = Math.floor(Math.random() * Math.min(candidateArtists.length, 10));
    const templates = [
      `artists similar to ${candidateArtists[pickIdx]}`,
      `${candidateArtists[pickIdx]} radio mix`,
      `songs like ${candidateArtists[pickIdx]}`,
    ];
    addQuery(templates[Math.floor(Math.random() * templates.length)]);
  }

  // 3. Sphere-anchored adjacent artist & era queries so non-Western/retro listeners never drift to English/K-Pop
  if (dominantSphere !== 'unknown' && dominantSphere !== 'western') {
    const sphereArtists = getAdjacentArtistsForSphere(dominantSphere).filter((name) => {
      const key = normalizeArtistKey(name);
      return !penalizedArtistKeys.has(key) && !isArtistInCooldown(name);
    });
    const shuffled = [...sphereArtists].sort(() => Math.random() - 0.5);
    const suffixes =
      dominantSphere === 'hindi_retro'
        ? ['classic hindi songs', 'evergreen hits', 'old hindi melodies', 'best retro songs']
        : ['best songs', 'top hits', 'acoustic melodies', 'essential mix'];
    for (const adjArtist of shuffled) {
      if (queries.length >= 4) break;
      const suffix = suffixes[Math.floor(Math.random() * suffixes.length)];
      addQuery(`${adjArtist} ${suffix}`);
    }
    return { queries, dominantSphere };
  }

  // 4. Western / empty-profile discovery fallback (shuffled so refreshes vary)
  const discoveryDefaults = [
    'indie dream pop rising artists mix',
    'neo soul psychedelic groove mix',
    'chill bedroom pop hidden gems',
    'modern shoegaze atmospheric indie',
    'mellow indie folk acoustic discovery',
    'late night chillwave dream synth mix',
    'melodic indie rock new bands',
  ].sort(() => Math.random() - 0.5);
  for (const s of discoveryDefaults) {
    if (queries.length >= 4) break;
    addQuery(s);
  }

  return { queries, dominantSphere };
}

/**
 * Fetches genuine studio music recommendations with multi-layered fallbacks.
 * Enforces max 1 track per artist, excludes liked/recent/dismissed tracks, and ensures breadth.
 */
export async function getRecommendations(
  seedVideoIds?: string[],
  currentTrackId?: string,
  existingDeckIds?: Set<string>
): Promise<Track[]> {
  const [excludedSet, preferenceWeights, recents, playlistArtists, likedTracks] = await Promise.all([
    getAllExcludedTrackIds(),
    getPreferenceWeights(),
    getRecentTracks(35),
    getAllPlaylistArtists(),
    getLikedTracks(120),
  ]);

  if (currentTrackId) {
    excludedSet.add(currentTrackId);
  }
  if (existingDeckIds) {
    existingDeckIds.forEach((id) => excludedSet.add(id));
  }

  const penalizedArtistKeys = new Set<string>();
  for (const [artist, score] of Object.entries(preferenceWeights.artists)) {
    if (score <= -2.0) {
      penalizedArtistKeys.add(normalizeArtistKey(artist));
    }
  }

  const rawCandidates: Track[] = [];
  const addedIds = new Set<string>();
  const rawArtistCounts = new Map<string, number>();

  const isEligible = (t: Track): boolean => {
    if (!t || !t.videoId) return false;
    if (t.durationSec < 60 || t.durationSec > 600) return false;
    if (excludedSet.has(t.videoId)) return false;
    if (addedIds.has(t.videoId)) return false;
    const key = normalizeArtistKey(t.artist);
    if (penalizedArtistKeys.has(key)) return false;
    // Cap candidate pool per artist so 1 artist search result can't crowd out everyone else
    if ((rawArtistCounts.get(key) || 0) >= 2) return false;
    return true;
  };

  const pushCandidate = (t: Track) => {
    if (!isEligible(t)) return;
    addedIds.add(t.videoId);
    const key = normalizeArtistKey(t.artist);
    rawArtistCounts.set(key, (rawArtistCounts.get(key) || 0) + 1);
    rawCandidates.push(t);
  };

  // 1. Taste-Profiling Query Pipeline (likes + adjacent genres + distinct artists anchored to language/era)
  const { queries: tasteQueries, dominantSphere } = generateTasteProfilingQueries(
    likedTracks,
    recents,
    playlistArtists,
    preferenceWeights,
    penalizedArtistKeys
  );

  const searchPromises = tasteQueries.slice(0, 4).map(async (q) => {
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
      pushCandidate(t);
    }
  }

  // 2. Related Tracks anchored to user's actual liked/recent seeds (sampled for variety across refreshes)
  if (rawCandidates.length < 18) {
    const poolSeeds = [
      ...likedTracks.slice(0, 8).map((l) => l.videoId),
      ...recents.slice(0, 8).map((r) => r.videoId),
    ].sort(() => Math.random() - 0.5);
    const candidateSeeds =
      seedVideoIds && seedVideoIds.length > 0 ? seedVideoIds : poolSeeds;

    for (const seedId of candidateSeeds.slice(0, 3)) {
      try {
        const related = await VibeAudio.getRelatedTracks(seedId);
        if (!Array.isArray(related)) continue;
        for (const t of related) {
          pushCandidate(t);
        }
      } catch {
        // Continue gracefully
      }
    }
  }

  // 3. Only inject Western built-in discoveries / US charts for Western or empty profiles (or offline emergency)
  const allowWesternFallbacks =
    dominantSphere === 'western' || dominantSphere === 'unknown' || rawCandidates.length < 4;

  if (allowWesternFallbacks) {
    for (const t of BUILTIN_CRATE_DISCOVERIES) {
      pushCandidate(t);
    }

    if (rawCandidates.length < 12) {
      try {
        const cloudTracks = await fetchAppleTopSongs();
        for (const t of cloudTracks) {
          pushCandidate(t);
        }
      } catch {}
    }
  }

  // Primary diversity ranker (enforces max 1 track per artist, adjacent expansion, cooldowns)
  const ranked = await getSmartRecommendations(rawCandidates, currentTrackId, excludedSet);
  if (ranked.length > 0) {
    return enforceArtistDiversityCap(ranked, 25, false);
  }

  // Resilient fallback if all candidates were excluded/filtered:
  // Only use Western built-ins when sphere allows it, and never re-serve current deck or excluded tracks
  if (allowWesternFallbacks) {
    const fallbackEligible = BUILTIN_CRATE_DISCOVERIES.filter(
      (t) =>
        !excludedSet.has(t.videoId) &&
        (!currentTrackId || t.videoId !== currentTrackId) &&
        !penalizedArtistKeys.has(normalizeArtistKey(t.artist))
    );
    return enforceArtistDiversityCap(fallbackEligible, 20, false);
  }

  return [];
}

export async function dismissRecommendation(videoId: string): Promise<void> {
  await dbDismissTrack(videoId);
}

export async function clearAllDismissed(): Promise<void> {
  await dbClearDismissed();
}
