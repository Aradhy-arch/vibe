import {
  getAllPlaylistArtists,
  getDownloadedTracks,
  getLikedTracks,
  getPreferenceWeights,
  getRecentTracks,
} from '../db/database';
import { Track } from '../types';

/**
 * Diversity & taste-expansion rules enforced across every recommendation pass and fallback:
 * 1. Hard cap: at most 1 track per normalized primary artist per batch and active session cooldown.
 * 2. Taste expansion: explicit likes and distinct artists expand into adjacent genres/moods/eras
 *    instead of echoing the most-played artist.
 * 3. Negative signal decay: repeated skips strongly downweight both track, artist, and sub-genre.
 */
export const DIVERSITY_RULES_SUMMARY =
  'Max 1 track per artist per batch/session with multi-batch artist cooldown; exclude exact liked/recent tracks; expand top likes into adjacent genres, moods, and fresh artists; strongly penalize skipped artists and sub-genres.';

const MAX_TRACKS_PER_ARTIST_PER_BATCH = 1;
const ARTIST_COOLDOWN_BATCHES = 3;
const SKIP_COOLDOWN_MS = 45 * 60 * 1000;

/** Track recommendation batch counter and artist/skip cooldowns across the session. */
let currentBatchSequence = 0;
const recentRecommendedArtistBatch = new Map<string, number>();
const sessionServedTrackIds = new Set<string>();
const sessionArtistSkipCounts = new Map<string, { count: number; untilMs: number }>();
const sessionGenreSkipCounts = new Map<string, { count: number; untilMs: number }>();

export type CulturalSphere =
  | 'hindi_retro'
  | 'hindi_modern'
  | 'punjabi'
  | 'south_indian'
  | 'kpop'
  | 'jpop'
  | 'latin'
  | 'western'
  | 'unknown';

const DEFAULT_GENRE_VALENCE: Record<string, number> = {
  Shoegaze: 0.25,
  'Post-Punk': 0.22,
  Slowcore: 0.18,
  'Indie Folk': 0.35,
  'Acoustic & Folk': 0.38,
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
  Electronic: 0.74,
  'Lo-Fi': 0.48,
  'Retro Bollywood': 0.62,
  'Ghazal & Sufi': 0.40,
  Bollywood: 0.68,
  Punjabi: 0.78,
  'K-Pop': 0.84,
};

/** Maps liked/played genres to adjacent styles, moods, and eras for discovery expansion. */
export const ADJACENT_GENRE_MAP: Record<string, string[]> = {
  'Dream Pop': ['Shoegaze', 'Bedroom Pop', 'Chillwave', 'Indie Pop'],
  Shoegaze: ['Dream Pop', 'Post-Punk', 'Slowcore', 'Alternative'],
  'Bedroom Pop': ['Dream Pop', 'Indie Folk', 'Indie R&B', 'Chillwave'],
  'Indie Rock': ['Post-Punk', 'Alternative', 'Jangle Pop', 'Indie Folk'],
  'Indie Pop': ['Bedroom Pop', 'Dream Pop', 'Chillwave', 'Psychedelic Pop'],
  'Psychedelic Soul': ['Soul', 'Funk', 'Indie R&B', 'Bedroom Pop'],
  Soul: ['Psychedelic Soul', 'Indie R&B', 'Funk', 'Romantic'],
  'Post-Punk': ['Indie Rock', 'Shoegaze', 'Alternative', 'Slowcore'],
  'Indie Folk': ['Acoustic & Folk', 'Slowcore', 'Bedroom Pop', 'Country'],
  'Acoustic & Folk': ['Indie Folk', 'Country', 'Slowcore', 'Romantic'],
  Chillwave: ['Dream Pop', 'Electronic', 'Indie Pop', 'Lo-Fi'],
  Slowcore: ['Indie Folk', 'Shoegaze', 'Dream Pop', 'Post-Punk'],
  Pop: ['Indie Pop', 'Chillwave', 'Romantic', 'Dream Pop'],
  Alternative: ['Indie Rock', 'Post-Punk', 'Psychedelic Pop', 'Shoegaze'],
  'Psychedelic Pop': ['Dream Pop', 'Indie Pop', 'Psychedelic Soul', 'Alternative'],
  Romantic: ['Dream Pop', 'Soul', 'Indie Pop', 'Indie R&B'],
  Funk: ['Psychedelic Soul', 'Soul', 'Indie Pop', 'Chillwave'],
  'Indie R&B': ['Soul', 'Bedroom Pop', 'Psychedelic Soul', 'Romantic'],
  Country: ['Acoustic & Folk', 'Indie Folk', 'Slowcore'],
  'Retro Bollywood': ['Ghazal & Sufi', 'Bollywood'],
  'Ghazal & Sufi': ['Retro Bollywood', 'Bollywood'],
  Bollywood: ['Retro Bollywood', 'Ghazal & Sufi', 'Punjabi'],
  Punjabi: ['Bollywood'],
};

const GENRE_DISCOVERY_PHRASES: Record<string, string[]> = {
  'Dream Pop': ['ethereal dream pop indie bands', 'atmospheric dream pop new artists'],
  Shoegaze: ['modern shoegaze guitar indie', 'dreamy fuzz shoegaze underground'],
  'Bedroom Pop': ['chill bedroom pop rising artists', 'warm lo-fi indie pop mix'],
  'Indie Rock': ['melodic indie rock new bands', 'clean guitar indie rock gems'],
  'Indie Pop': ['sunlit indie pop deep cuts', 'fresh indie pop duos'],
  'Psychedelic Soul': ['neo psychedelic soul groove', 'analog warm soul instrumental vocal'],
  Soul: ['modern indie soul warm vocals', 'velvet soul midnight groove'],
  'Post-Punk': ['melodic post-punk revival bands', 'darkwave indie post-punk'],
  'Indie Folk': ['intimate indie folk acoustic', 'warm storytelling folk indie'],
  'Acoustic & Folk': ['acoustic indie folk fingerstyle', 'sunset folk ballad indie'],
  Chillwave: ['analog synth chillwave nocturnal', 'late night chillwave dream synth'],
  Slowcore: ['minimalist slowcore atmospheric indie', 'quiet late night slowcore'],
  'Indie R&B': ['alt r&b moody nocturnal', 'smooth indie r&b hidden gems'],
  Alternative: ['alt indie underground favorites', 'warm 2020s alternative indie'],
  'Psychedelic Pop': ['neo psychedelia indie pop', 'kaleidoscope synth pop indie'],
  Funk: ['modern boogie funk indie groove', 'tight bassline nu-funk'],
  Pop: ['left-field synth pop indie', 'sleek nocturnal pop'],
  'Retro Bollywood': [
    'classic hindi retro bollywood songs mohammed rafi lata mangeshkar',
    'evergreen 70s 80s bollywood hits rd burman asha bhosle',
    'golden era hindi melodies mukesh hemant kumar manna dey',
  ],
  'Ghazal & Sufi': [
    'classic hindi ghazals jagjit singh ghulam ali',
    'soulful sufi bollywood retro melodies',
  ],
  Bollywood: [
    '90s 2000s bollywood romantic hits sonu nigam shreya ghoshal',
    'melodic hindi songs kk mohit chauhan pritam',
  ],
  Punjabi: ['melodic punjabi hits diljit dosanjh amrinder gill'],
};

const HINDI_RETRO_REGEX =
  /\b(kishore\s*kumar|mohammed\s*rafi|mohd\.?\s*rafi|lata\s*mangeshkar|asha\s*bhosle|mukesh|r\.?\s*d\.?\s*burman|rd\s*burman|s\.?\s*d\.?\s*burman|sd\s*burman|manna\s*dey|hemant\s*kumar|geeta\s*dutt|talat\s*mahmood|mahendra\s*kapoor|shamshad\s*begum|noor\s*jehan|suraiya|laxmikant[\s-]*pyarelal|kalyanji[\s-]*anandji|shankar[\s-]*jaikishan|o\.?\s*p\.?\s*nayyar|madan\s*mohan|salil\s*chowdhury|naushad|khayyam|jagjit\s*singh|ghulam\s*ali|mehdi\s*hassan|pankaj\s*udhas|bhupinder\s*singh|chitra\s*singh|amit\s*kumar|shailendra\s*singh|retro\s*bollywood|old\s*hindi|purane\s*geet|golden\s*era\s*hindi|evergreen\s*hindi)\b/i;

const HINDI_MODERN_REGEX =
  /\b(arijit\s*singh|kumar\s*sanu|udit\s*narayan|alka\s*yagnik|sonu\s*nigam|shreya\s*ghoshal|mohit\s*chauhan|atif\s*aslam|pritam|a\.?\s*r\.?\s*rahman|shankar[\s-]*ehsaan[\s-]*loy|vishal[\s-]*shekhar|amit\s*trivedi|lucky\s*ali|prateek\s*kuhad|anuv\s*jain|ritviz|jubin\s*nautiyal|rahat\s*fateh\s*ali|nusrat\s*fateh\s*ali|sunidhi\s*chauhan|kavita\s*krishnamurthy|abhijeet|shaan|armaan\s*malik|darshan\s*raval|papon|kailash\s*kher|mithoon|sachin[\s-]*jigar|vishal\s*mishra|bollywood|hindi)\b|[\u0900-\u097F]/i;

const PUNJABI_REGEX =
  /\b(diljit\s*dosanjh|sidhu\s*moose\s*wala|ap\s*dhillon|karan\s*aujla|guru\s*randhawa|gurdas\s*maan|babbu\s*maan|amrinder\s*gill|shubh|harrdy\s*sandhu|b\s*praak|satinder\s*sartaaj|punjabi)\b|[\u0A00-\u0A7F]/i;

const SOUTH_INDIAN_REGEX =
  /\b(ilaiyaraaja|anirudh\s*ravichander|s\.?\s*p\.?\s*balasubrahmanyam|sid\s*sriram|harris\s*jayaraj|yuvan\s*shankar|devi\s*sri\s*prasad|thaman\s*s|tamil|telugu|malayalam|kannada)\b|[\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F]/i;

const KPOP_REGEX =
  /\b(bts|blackpink|twice|stray\s*kids|exo|newjeans|seventeen|jung\s*kook|jungkook|jimin|suga|j-hope|jin|red\s*velvet|aespa|le\s*sserafim|ive|nct|enhypen|tomorrow\s*x\s*together|txt|k-?pop)\b|[\uAC00-\uD7AF]/i;

const JPOP_REGEX =
  /\b(yoasobi|kenshi\s*yonezu|fujii\s*kaze|official\s*hige\s*dandism|king\s*gnu|aimyon|j-?pop)\b|[\u3040-\u30FF]/i;

const LATIN_REGEX =
  /\b(bad\s*bunny|j\s*balvin|karol\s*g|shakira|daddy\s*yankee|peso\s*pluma|feid|rauw\s*alejandro|maluma|rosalia|reggaeton|latin)\b/i;

const WESTERN_GENRES = new Set([
  'Shoegaze',
  'Dream Pop',
  'Bedroom Pop',
  'Indie Rock',
  'Indie Pop',
  'Psychedelic Soul',
  'Soul',
  'Post-Punk',
  'Indie Folk',
  'Acoustic & Folk',
  'Chillwave',
  'Slowcore',
  'Indie R&B',
  'Alternative',
  'Psychedelic Pop',
  'Funk',
  'Country',
  'Pop',
  'Romantic',
  'Electronic',
  'Lo-Fi',
]);

export const SPHERE_ADJACENT_ARTISTS: Record<CulturalSphere, string[]> = {
  hindi_retro: [
    'Mohammed Rafi',
    'Lata Mangeshkar',
    'Asha Bhosle',
    'Mukesh',
    'R. D. Burman',
    'S. D. Burman',
    'Manna Dey',
    'Hemant Kumar',
    'Talat Mahmood',
    'Geeta Dutt',
    'Jagjit Singh',
    'Laxmikant-Pyarelal',
  ],
  hindi_modern: [
    'Sonu Nigam',
    'Shreya Ghoshal',
    'KK',
    'Mohit Chauhan',
    'A. R. Rahman',
    'Kumar Sanu',
    'Udit Narayan',
    'Alka Yagnik',
    'Lucky Ali',
    'Arijit Singh',
  ],
  punjabi: [
    'Diljit Dosanjh',
    'Amrinder Gill',
    'Gurdas Maan',
    'Karan Aujla',
    'AP Dhillon',
    'Satinder Sartaaj',
  ],
  south_indian: [
    'Ilaiyaraaja',
    'S. P. Balasubrahmanyam',
    'A. R. Rahman',
    'Anirudh Ravichander',
    'Harris Jayaraj',
    'Sid Sriram',
  ],
  kpop: ['NewJeans', 'IU', 'Twice', 'Seventeen', 'EXO'],
  jpop: ['Fujii Kaze', 'Kenshi Yonezu', 'Yoasobi', 'Aimyon'],
  latin: ['Bad Bunny', 'Karol G', 'Feid', 'Rauw Alejandro'],
  western: [],
  unknown: [],
};

export function getAdjacentArtistsForSphere(sphere: CulturalSphere): string[] {
  return SPHERE_ADJACENT_ARTISTS[sphere] || [];
}

export function inferTrackCulturalSphere(track: Pick<Track, 'title' | 'artist' | 'genre'>): CulturalSphere {
  const blob = `${track.artist || ''} ${track.title || ''} ${track.genre || ''}`;
  if (HINDI_RETRO_REGEX.test(blob)) return 'hindi_retro';
  if (PUNJABI_REGEX.test(blob)) return 'punjabi';
  if (SOUTH_INDIAN_REGEX.test(blob)) return 'south_indian';
  if (HINDI_MODERN_REGEX.test(blob)) return 'hindi_modern';
  if (KPOP_REGEX.test(blob)) return 'kpop';
  if (JPOP_REGEX.test(blob)) return 'jpop';
  if (LATIN_REGEX.test(blob)) return 'latin';
  if (track.genre && WESTERN_GENRES.has(track.genre.trim())) return 'western';
  return 'unknown';
}

export function normalizeArtistKey(artist: string): string {
  const cleaned = (artist || '')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\b(feat\.?|ft\.?|featuring|with|x)\b.*$/i, '')
    .split(/[,&+/]/)[0]
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || (artist || '').toLowerCase().trim() || 'unknown';
}

export function buildTrackSignature(title: string, artist: string): string {
  const normTitle = (title || '')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${normalizeArtistKey(artist)}::${normTitle}`;
}

export function inferTrackGenre(track: Track): string | undefined {
  if (track.genre && track.genre.trim().length > 0) {
    return track.genre.trim();
  }
  const blob = `${track.title} ${track.artist}`.toLowerCase();
  if (/ghazal|qawwali|jagjit\s*singh|ghulam\s*ali|mehdi\s*hassan/.test(blob)) {
    return 'Ghazal & Sufi';
  }
  if (HINDI_RETRO_REGEX.test(blob)) return 'Retro Bollywood';
  if (PUNJABI_REGEX.test(blob)) return 'Punjabi';
  if (HINDI_MODERN_REGEX.test(blob)) return 'Bollywood';
  if (KPOP_REGEX.test(blob)) return 'K-Pop';
  if (/shoegaze|fuzz|reverb/.test(blob)) return 'Shoegaze';
  if (/dream\s*pop|ethereal|haze/.test(blob)) return 'Dream Pop';
  if (/bedroom|lo-?fi|cassette/.test(blob)) return 'Bedroom Pop';
  if (/chillwave|synth|vapor/.test(blob)) return 'Chillwave';
  if (/post-?punk|darkwave/.test(blob)) return 'Post-Punk';
  if (/acoustic|folk|unplugged/.test(blob)) return 'Indie Folk';
  if (/soul|motown|khruangbin/.test(blob)) return 'Psychedelic Soul';
  if (/r&b|rnb/.test(blob)) return 'Indie R&B';
  if (/funk|disco|groove/.test(blob)) return 'Funk';
  return undefined;
}

export function getAdjacentGenres(genre: string): string[] {
  return ADJACENT_GENRE_MAP[genre] || ['Dream Pop', 'Indie Pop', 'Bedroom Pop'];
}

export function getDiscoveryQueriesForGenre(genre: string): string[] {
  return GENRE_DISCOVERY_PHRASES[genre] || [`${genre} indie hidden gems`];
}

export function recordSessionSkipSignal(track: Track): void {
  const now = Date.now();
  const artistKey = normalizeArtistKey(track.artist);
  if (artistKey) {
    const prev = sessionArtistSkipCounts.get(artistKey);
    const nextCount = prev && prev.untilMs > now ? prev.count + 1 : 1;
    sessionArtistSkipCounts.set(artistKey, {
      count: nextCount,
      untilMs: now + SKIP_COOLDOWN_MS,
    });
  }

  const inferredGenre = inferTrackGenre(track);
  if (inferredGenre) {
    const genreKey = inferredGenre.toLowerCase();
    const prevG = sessionGenreSkipCounts.get(genreKey);
    const nextG = prevG && prevG.untilMs > now ? prevG.count + 1 : 1;
    sessionGenreSkipCounts.set(genreKey, {
      count: nextG,
      untilMs: now + SKIP_COOLDOWN_MS,
    });
  }
}

export function isArtistInCooldown(artist: string): boolean {
  const artistKey = normalizeArtistKey(artist);
  const now = Date.now();
  const skipState = sessionArtistSkipCounts.get(artistKey);
  if (skipState && skipState.untilMs > now && skipState.count >= 2) {
    return true;
  }
  const lastBatch = recentRecommendedArtistBatch.get(artistKey);
  if (lastBatch !== undefined && currentBatchSequence - lastBatch < ARTIST_COOLDOWN_BATCHES) {
    return true;
  }
  return false;
}

export function resetSessionRecommendationCooldowns(): void {
  currentBatchSequence = 0;
  recentRecommendedArtistBatch.clear();
  sessionServedTrackIds.clear();
  sessionArtistSkipCounts.clear();
  sessionGenreSkipCounts.clear();
}

/**
 * Enforces max 1 track per normalized artist on any list (used across primary + fallback paths).
 */
export function enforceArtistDiversityCap(
  tracks: Track[],
  limit: number = 25,
  respectBatchCooldown: boolean = true
): Track[] {
  const chosen: Track[] = [];
  const usedArtists = new Set<string>();
  const usedIds = new Set<string>();

  for (const track of tracks) {
    if (!track?.videoId || usedIds.has(track.videoId)) continue;
    const artistKey = normalizeArtistKey(track.artist);
    if (usedArtists.has(artistKey)) continue;
    if (respectBatchCooldown && isArtistInCooldown(track.artist)) continue;

    usedArtists.add(artistKey);
    usedIds.add(track.videoId);
    chosen.push(track);
    if (chosen.length >= limit) break;
  }

  // Fallback fill from remaining distinct artists if strict cooldown left too few
  if (chosen.length < Math.min(8, limit)) {
    for (const track of tracks) {
      if (!track?.videoId || usedIds.has(track.videoId)) continue;
      const artistKey = normalizeArtistKey(track.artist);
      if (usedArtists.has(artistKey)) continue;

      usedArtists.add(artistKey);
      usedIds.add(track.videoId);
      chosen.push(track);
      if (chosen.length >= limit) break;
    }
  }

  return chosen;
}

/**
 * Returns the estimated mood valence (0.0 = sad, 1.0 = happy) of a track.
 */
export function getTrackValence(track: Track): number {
  if (track.moodValence !== undefined && track.moodValence !== null) {
    return track.moodValence;
  }
  const genre = inferTrackGenre(track);
  if (genre && DEFAULT_GENRE_VALENCE[genre] !== undefined) {
    return DEFAULT_GENRE_VALENCE[genre];
  }
  return 0.55;
}

export interface UserTasteProfile {
  artistAffinity: Map<string, number>;
  genreAffinity: Map<string, number>;
  adjacentGenreAffinity: Map<string, number>;
  sphereAffinity: Map<CulturalSphere, number>;
  dominantSphere: CulturalSphere;
  allowedSpheres: Set<CulturalSphere>;
  topArtists: string[];
  topGenres: string[];
  adjacentExpansionGenres: string[];
  overplayedArtistKeys: Set<string>;
  familiarArtistKeys: Set<string>;
  familiarGenres: Set<string>;
  excludedSignatures: Set<string>;
  isSadStreak: boolean;
  averageValence: number;
}

/**
 * Analyzes explicit likes, skip history, distinct artists, playlist curation, downloads,
 * and capped play counts so single-artist heavy listening expands outward rather than echoing.
 */
export async function buildUserTasteProfile(candidateMap: Map<string, Track>): Promise<UserTasteProfile> {
  const [preferenceWeights, recents, downloads, playlistArtists, likedTracks] = await Promise.all([
    getPreferenceWeights(),
    getRecentTracks(35),
    getDownloadedTracks(),
    getAllPlaylistArtists(),
    getLikedTracks(120),
  ]);

  const artistAffinity = new Map<string, number>();
  const genreAffinity = new Map<string, number>();
  const adjacentGenreAffinity = new Map<string, number>();
  const sphereAffinity = new Map<CulturalSphere, number>();
  const familiarArtistKeys = new Set<string>();
  const familiarGenres = new Set<string>();
  const excludedSignatures = new Set<string>();
  const overplayedArtistKeys = new Set<string>();

  const bumpSphere = (trackLike: Pick<Track, 'title' | 'artist' | 'genre'>, delta: number) => {
    const sphere = inferTrackCulturalSphere(trackLike);
    if (sphere === 'unknown') return;
    sphereAffinity.set(sphere, (sphereAffinity.get(sphere) || 0) + delta);
  };

  const bumpArtist = (name: string, delta: number) => {
    const key = normalizeArtistKey(name);
    if (!key) return;
    artistAffinity.set(key, (artistAffinity.get(key) || 0) + delta);
  };

  const bumpGenre = (genre: string | undefined, delta: number) => {
    if (!genre) return;
    const clean = genre.trim();
    if (!clean) return;
    genreAffinity.set(clean, (genreAffinity.get(clean) || 0) + delta);
    if (delta > 0) {
      for (const adj of getAdjacentGenres(clean)) {
        adjacentGenreAffinity.set(adj, (adjacentGenreAffinity.get(adj) || 0) + delta * 0.55);
      }
    }
  };

  // 1. Persisted swipe weights (both positive reinforcement and strong skip penalties)
  for (const [artist, weight] of Object.entries(preferenceWeights.artists)) {
    const key = normalizeArtistKey(artist);
    const scaled = weight < 0 ? weight * 3.0 : Math.min(weight, 6) * 1.4;
    artistAffinity.set(key, (artistAffinity.get(key) || 0) + scaled);
    if (weight > 0) {
      bumpSphere({ title: '', artist }, Math.min(weight, 6) * 1.2);
    }
  }
  for (const [genre, weight] of Object.entries(preferenceWeights.genres)) {
    const scaled = weight < 0 ? weight * 3.2 : weight * 2.2;
    bumpGenre(genre, scaled);
    if (weight > 0) {
      bumpSphere({ title: '', artist: '', genre }, Math.min(weight, 6));
    }
  }

  // 2. Explicit likes carry strong genre/mood taste signals while distinct artist likes stay balanced
  const likedCountByArtist = new Map<string, number>();
  for (const track of likedTracks) {
    excludedSignatures.add(buildTrackSignature(track.title, track.artist));
    const key = normalizeArtistKey(track.artist);
    familiarArtistKeys.add(key);

    const artistSeen = likedCountByArtist.get(key) || 0;
    likedCountByArtist.set(key, artistSeen + 1);
    if (artistSeen < 2) {
      // Diminishing artist return prevents 10 likes of one artist drowning other genres
      bumpArtist(track.artist, artistSeen === 0 ? 2.4 : 0.8);
    }

    bumpSphere(track, 2.5);
    const inferred = inferTrackGenre(track);
    if (inferred) {
      familiarGenres.add(inferred);
      bumpGenre(inferred, 3.0);
    }
  }

  // 3. Recent listening: strictly cap per-artist play frequency so repeat plays never overfit
  const recentValences: number[] = [];
  const artistPlayCounts = new Map<string, number>();

  for (let i = 0; i < recents.length; i++) {
    const r = recents[i];
    excludedSignatures.add(buildTrackSignature(r.title, r.artist));
    const key = normalizeArtistKey(r.artist);
    familiarArtistKeys.add(key);
    artistPlayCounts.set(key, (artistPlayCounts.get(key) || 0) + 1);
    bumpSphere({ title: r.title, artist: r.artist }, 1.6);

    const matchingCandidate = candidateMap.get(r.videoId);
    const valence = matchingCandidate ? getTrackValence(matchingCandidate) : 0.5;
    if (i < 6) {
      recentValences.push(valence);
    }
  }

  for (const [artistKey, count] of artistPlayCounts.entries()) {
    const cappedCount = Math.min(count, 3);
    const boost = Math.log(1 + cappedCount) * 1.4;
    artistAffinity.set(artistKey, (artistAffinity.get(artistKey) || 0) + boost);
    if (count >= 4) {
      overplayedArtistKeys.add(artistKey);
    }
  }

  // 4. Downloads & playlist curation: reward distinct curated artists lightly (+1.8 / +1.5 once)
  const seenDownloadArtists = new Set<string>();
  for (const d of downloads) {
    excludedSignatures.add(buildTrackSignature(d.title, d.artist));
    const key = normalizeArtistKey(d.artist);
    familiarArtistKeys.add(key);
    bumpSphere({ title: d.title, artist: d.artist }, 1.8);
    if (!seenDownloadArtists.has(key)) {
      seenDownloadArtists.add(key);
      bumpArtist(d.artist, 2.0);
    }
  }

  const seenPlaylistArtists = new Set<string>();
  for (const artist of playlistArtists) {
    const key = normalizeArtistKey(artist);
    familiarArtistKeys.add(key);
    bumpSphere({ title: '', artist }, 1.2);
    if (!seenPlaylistArtists.has(key)) {
      seenPlaylistArtists.add(key);
      bumpArtist(artist, 1.8);
    }
  }

  // 5. Session temporary skip penalties
  const now = Date.now();
  for (const [artistKey, skip] of sessionArtistSkipCounts.entries()) {
    if (skip.untilMs > now) {
      artistAffinity.set(artistKey, (artistAffinity.get(artistKey) || 0) - skip.count * 6.0);
    }
  }
  for (const [genreKey, skip] of sessionGenreSkipCounts.entries()) {
    if (skip.untilMs > now) {
      for (const knownGenre of Array.from(genreAffinity.keys())) {
        if (knownGenre.toLowerCase() === genreKey) {
          genreAffinity.set(knownGenre, (genreAffinity.get(knownGenre) || 0) - skip.count * 5.0);
        }
      }
    }
  }

  // 6. Mood pacing detection
  let isSadStreak = false;
  let averageValence = 0.55;
  if (recentValences.length >= 3) {
    const sum = recentValences.reduce((acc, v) => acc + v, 0);
    averageValence = sum / recentValences.length;
    const consecutiveSad = recentValences.slice(0, 3).every((v) => v < 0.38);
    if (averageValence < 0.38 || consecutiveSad) {
      isSadStreak = true;
    }
  }

  const topArtists = Array.from(artistAffinity.entries())
    .sort((a, b) => b[1] - a[1])
    .filter(([key, score]) => score > 0 && !overplayedArtistKeys.has(key))
    .map(([artist]) => artist);

  const topGenres = Array.from(genreAffinity.entries())
    .sort((a, b) => b[1] - a[1])
    .filter(([_, score]) => score > 0)
    .map(([genre]) => genre);

  const adjacentExpansionGenres = Array.from(adjacentGenreAffinity.entries())
    .sort((a, b) => b[1] - a[1])
    .filter(([genre, score]) => score > 0 && !topGenres.slice(0, 1).includes(genre))
    .map(([genre]) => genre);

  const rankedSpheres = Array.from(sphereAffinity.entries())
    .filter(([_, score]) => score > 0)
    .sort((a, b) => b[1] - a[1]);

  const dominantSphere: CulturalSphere = rankedSpheres[0]?.[0] || 'unknown';
  const topSphereScore = rankedSpheres[0]?.[1] || 0;
  const allowedSpheres = new Set<CulturalSphere>();
  if (dominantSphere !== 'unknown') {
    allowedSpheres.add(dominantSphere);
    for (const [sphere, score] of rankedSpheres) {
      if (score >= topSphereScore * 0.25) {
        allowedSpheres.add(sphere);
      }
    }
  }

  return {
    artistAffinity,
    genreAffinity,
    adjacentGenreAffinity,
    sphereAffinity,
    dominantSphere,
    allowedSpheres,
    topArtists,
    topGenres,
    adjacentExpansionGenres,
    overplayedArtistKeys,
    familiarArtistKeys,
    familiarGenres,
    excludedSignatures,
    isSadStreak,
    averageValence,
  };
}

/**
 * Ranks candidate tracks with hard artist diversity (max 1 per artist),
 * multi-batch artist cooldowns, adjacent genre/mood expansion, and strict skip filtering.
 */
export async function getSmartRecommendations(
  candidates: Track[],
  currentTrackId?: string,
  dismissedOrExcludedSet: Set<string> = new Set()
): Promise<Track[]> {
  currentBatchSequence += 1;

  const candidateMap = new Map<string, Track>();
  candidates.forEach((t) => {
    if (t?.videoId) candidateMap.set(t.videoId, t);
  });

  const profile = await buildUserTasteProfile(candidateMap);
  const now = Date.now();

  // Filter ineligible, exact duplicates of liked/recent tracks, and heavily skipped artists/genres
  const eligibleCandidates = candidates.filter((t) => {
    if (!t || !t.videoId) return false;
    if (t.durationSec < 60 || t.durationSec > 600) return false;
    if (currentTrackId && t.videoId === currentTrackId) return false;
    if (dismissedOrExcludedSet.has(t.videoId)) return false;
    if (sessionServedTrackIds.has(t.videoId)) return false;
    if (profile.excludedSignatures.has(buildTrackSignature(t.title, t.artist))) return false;

    const artistKey = normalizeArtistKey(t.artist);
    const artistScore = profile.artistAffinity.get(artistKey) ?? 0;
    if (artistScore <= -3.0) return false;

    const sessionSkip = sessionArtistSkipCounts.get(artistKey);
    if (sessionSkip && sessionSkip.untilMs > now && sessionSkip.count >= 2) return false;

    const genre = inferTrackGenre(t);
    if (genre) {
      const genreScore = profile.genreAffinity.get(genre) ?? 0;
      if (genreScore <= -5.0) return false;
    }

    return true;
  });

  const sphereAnchoredPool =
    profile.dominantSphere !== 'unknown'
      ? eligibleCandidates.filter((t) => {
          const s = inferTrackCulturalSphere(t);
          return s === 'unknown' || profile.allowedSpheres.has(s);
        })
      : eligibleCandidates;

  const candidatePool = sphereAnchoredPool.length >= 6 ? sphereAnchoredPool : eligibleCandidates;

  const discoveryCandidates: { track: Track; score: number; isAdjacentOrNew: boolean }[] = [];
  const cooldownFallbackCandidates: { track: Track; score: number; isAdjacentOrNew: boolean }[] = [];

  for (const rawTrack of candidatePool) {
    const inferredGenre = inferTrackGenre(rawTrack);
    const track: Track = inferredGenre && !rawTrack.genre
      ? { ...rawTrack, genre: inferredGenre }
      : { ...rawTrack };

    const trackSphere = inferTrackCulturalSphere(track);
    const artistKey = normalizeArtistKey(track.artist);
    const isFamiliarArtist = profile.familiarArtistKeys.has(artistKey);
    const isAdjacentGenre = inferredGenre
      ? (profile.adjacentGenreAffinity.get(inferredGenre) || 0) > 0 && !profile.familiarGenres.has(inferredGenre)
      : false;
    const isNovelArtist = !isFamiliarArtist;
    const isAdjacentOrNew = isNovelArtist || isAdjacentGenre;

    const artistAffinityScore = Math.min(profile.artistAffinity.get(artistKey) || 0, 5.0);
    const genreAffinityScore = inferredGenre ? profile.genreAffinity.get(inferredGenre) || 0 : 0;
    const adjacentScore = inferredGenre ? profile.adjacentGenreAffinity.get(inferredGenre) || 0 : 0;
    const valence = getTrackValence(track);

    // Favor style & adjacent mood alignment + novel artists anchored to the user's language & era
    let score = 6.0 + genreAffinityScore * 1.4 + adjacentScore * 1.6;
    if (profile.dominantSphere !== 'unknown') {
      if (trackSphere === profile.dominantSphere) {
        score += 6.5;
      } else if (profile.allowedSpheres.has(trackSphere)) {
        score += 2.5;
      } else if (trackSphere !== 'unknown') {
        score -= 25.0; // Strictly avoid unrelated languages/eras (e.g. K-Pop/Western pop for classic Hindi)
      }
    }

    if (isNovelArtist) {
      score += 3.2; // Fresh artist bonus within anchored sphere
    } else {
      score += artistAffinityScore * 0.55;
    }

    if (profile.overplayedArtistKeys.has(artistKey)) {
      score -= 8.0; // Push heavily overplayed artists out in favor of fresh discoveries
    }

    if (profile.isSadStreak) {
      if (valence >= 0.72) {
        score += 7.5 * (valence - 0.5);
      } else if (valence < 0.35) {
        score -= 3.5;
      }
    }

    score += (Math.random() - 0.5) * 2.2;

    if (isArtistInCooldown(track.artist)) {
      cooldownFallbackCandidates.push({ track, score: score - 6.0, isAdjacentOrNew });
    } else {
      discoveryCandidates.push({ track, score, isAdjacentOrNew });
    }
  }

  discoveryCandidates.sort((a, b) => b.score - a.score);
  cooldownFallbackCandidates.sort((a, b) => b.score - a.score);

  const orderedPool = [
    ...discoveryCandidates.map((x) => ({ ...x.track, isExploratory: x.isAdjacentOrNew })),
    ...cooldownFallbackCandidates.map((x) => ({ ...x.track, isExploratory: x.isAdjacentOrNew })),
  ];

  // Hard 1-track-per-artist cap across the entire batch + cooldown tracking
  const capped = enforceArtistDiversityCap(orderedPool, 25, true);

  // Interleave ~1/3 adjacent-explore highlights cleanly while preserving strict artist uniqueness
  const freshBucket = capped.filter((t) => t.isExploratory);
  const alignedBucket = capped.filter((t) => !t.isExploratory);
  const finalDeck: Track[] = [];
  const usedIds = new Set<string>();
  const usedArtists = new Set<string>();

  const pushUnique = (track: Track | undefined, exploratoryFlag: boolean): boolean => {
    if (!track || usedIds.has(track.videoId)) return false;
    const key = normalizeArtistKey(track.artist);
    if (usedArtists.has(key)) return false;
    usedIds.add(track.videoId);
    usedArtists.add(key);
    finalDeck.push({ ...track, isExploratory: exploratoryFlag, explanation: undefined });
    return true;
  };

  let slot = 0;
  while ((freshBucket.length > 0 || alignedBucket.length > 0) && finalDeck.length < 25) {
    const preferExplore = slot % 2 === 1;
    if (preferExplore && freshBucket.length > 0) {
      pushUnique(freshBucket.shift(), true);
    } else if (alignedBucket.length > 0) {
      pushUnique(alignedBucket.shift(), false);
    } else if (freshBucket.length > 0) {
      pushUnique(freshBucket.shift(), true);
    }
    slot++;
  }

  // Record served tracks & artist cooldowns for subsequent batches in this session
  for (const picked of finalDeck) {
    sessionServedTrackIds.add(picked.videoId);
    recentRecommendedArtistBatch.set(normalizeArtistKey(picked.artist), currentBatchSequence);
  }

  return finalDeck;
}
