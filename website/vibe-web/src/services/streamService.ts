import { Track } from '../types';
import { getSmartRecommendations } from './recommendationEngine';

// Internal stream backend base (never surfaced in UI)
const INTERNAL_API_BASE = (import.meta.env.VITE_STREAM_API_URL || '/api').trim().replace(/\/+$/, '');

export const BUILTIN_CRATE_DISCOVERIES: Track[] = [
  {
    videoId: 'OZRYzH0Q0pU',
    title: 'Show Me How',
    artist: 'Men I Trust',
    genre: 'Dream Pop',
    moodValence: 0.5,
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/cf/57/39/cf5739e6-332a-e64c-bed0-b763893c0517/artwork.jpg/600x600bb.jpg',
    durationSec: 215,
  },
  {
    videoId: 'RBtlPT23PTM',
    title: 'Space Song',
    artist: 'Beach House',
    genre: 'Shoegaze',
    moodValence: 0.22,
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/09/e0/d5/09e0d559-0682-f0f0-5e0c-3cd11e3114fd/beachhouse_depressioncherry_2400_300.jpg/600x600bb.jpg',
    durationSec: 320,
  },
  {
    videoId: 'zSWNWWREtsI',
    title: 'Texas Sun',
    artist: 'Leon Bridges & Khruangbin',
    genre: 'Psychedelic Soul',
    moodValence: 0.82,
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/ed/90/53/ed9053df-0476-f6aa-d7f2-8664fc589904/656605151465.jpg/600x600bb.jpg',
    durationSec: 252,
  },
  {
    videoId: 'zL3wWykAKfs',
    title: 'Goodie Bag',
    artist: 'Still Woozy',
    genre: 'Indie Pop',
    moodValence: 0.86,
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/69/bd/15/69bd15a8-e0f5-59d3-d959-ecec0c5b3bc9/840471813194.png/600x600bb.jpg',
    durationSec: 154,
  },
  {
    videoId: 'oRGDhgITetc',
    title: 'Homage',
    artist: 'Mild High Club',
    genre: 'Psychedelic Pop',
    moodValence: 0.65,
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/69/b0/c3/69b0c397-dc3c-381f-386e-f7f4a3d9f754/Skiptracing.jpg/600x600bb.jpg',
    durationSec: 177,
  },
  {
    videoId: 'ZAn3JdtSrnY',
    title: 'Archie, Marry Me',
    artist: 'Alvvays',
    genre: 'Indie Rock',
    moodValence: 0.7,
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/90/78/52/907852ec-15c8-c6cb-c810-6912dd18577d/644110028297.png/600x600bb.jpg',
    durationSec: 196,
  },
  {
    videoId: 'F161MWDg-48',
    title: 'Baby Blue',
    artist: 'King Krule',
    genre: 'Post-Punk',
    moodValence: 0.2,
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/89/b8/bc/89b8bc09-769f-7b9f-857b-19feba0c24b1/744861610168.png/600x600bb.jpg',
    durationSec: 216,
  },
  {
    videoId: 'MeRIAew8eXc',
    title: 'Freaking Out the Neighborhood',
    artist: 'Mac DeMarco',
    genre: 'Jangle Pop',
    moodValence: 0.78,
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/a9/ca/9c/a9ca9c83-4b8f-090e-0bb8-5e6b1e5eebfd/cover.jpg/600x600bb.jpg',
    durationSec: 173,
  },
  {
    videoId: 'L9l8zCOwEII',
    title: 'Sofia',
    artist: 'Clairo',
    genre: 'Bedroom Pop',
    moodValence: 0.62,
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/f2/47/06/f24706bc-a90c-f730-bd8a-586ddde8af3e/829299184631.jpg/600x600bb.jpg',
    durationSec: 188,
  },
  {
    videoId: 'azvMBrRNwq4',
    title: 'Feeling Lonely',
    artist: 'boy pablo',
    genre: 'Indie Pop',
    moodValence: 0.72,
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/56/25/dc/5625dcd5-7e97-6dc7-6421-1bbb9dd7d0c4/192641179129_Cover.jpg/600x600bb.jpg',
    durationSec: 198,
  },
  {
    videoId: 'xwP8VWogVDA',
    title: 'Locket',
    artist: 'Crumb',
    genre: 'Psychedelic Rock',
    moodValence: 0.5,
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/a0/b1/28/a0b128b5-4340-4f10-da1a-4d32f434557e/cover.jpg/600x600bb.jpg',
    durationSec: 317,
  },
  {
    videoId: '_QZqW_VqV68',
    title: 'Right Side of My Neck',
    artist: 'Faye Webster',
    genre: 'Indie Folk',
    moodValence: 0.32,
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/79/85/4e/79854e3b-cdc6-104a-eb43-39f0b04d8a64/dj.vnuqzcui.jpg/600x600bb.jpg',
    durationSec: 153,
  },
  {
    videoId: 'bO64_O_28oQ',
    title: 'Freelance',
    artist: 'Toro y Moi',
    genre: 'Chillwave',
    moodValence: 0.88,
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/9c/bb/36/9cbb362c-03bc-8a65-cc80-62c38039eeaf/65468.jpg/600x600bb.jpg',
    durationSec: 226,
  },
  {
    videoId: 'mX1XOf_xYvE',
    title: '3 Nights',
    artist: 'Dominic Fike',
    genre: 'Alternative',
    moodValence: 0.76,
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/2d/37/18/2d3718e9-8620-b603-d3cc-f34ce817070d/886447290170.jpg/600x600bb.jpg',
    durationSec: 177,
  },
  {
    videoId: '2Zcqdt_xPjE',
    title: 'Be Sweet',
    artist: 'Japanese Breakfast',
    genre: 'Indie Pop',
    moodValence: 0.92,
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/93/8b/8b/938b8b5d-1022-414f-995e-a25608fc68c3/17251.jpg/600x600bb.jpg',
    durationSec: 195,
  },
  {
    videoId: 'fE5U9N56w1Q',
    title: 'Lover Is a Day',
    artist: 'Cuco',
    genre: 'Romantic',
    moodValence: 0.3,
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/5f/ee/f1/5feef125-47cf-2fef-ec80-4b2644dd0cf1/192641025013.png/600x600bb.jpg',
    durationSec: 456,
  },
];

const DEFAULT_FALLBACK_INSTANCES = [
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.tokhmi.xyz',
  'https://pipedapi.syncpundit.io',
];

const streamMemoryCache = new Map<string, { url: string; expiresAt: number }>();
const STREAM_CACHE_TTL_MS = 25 * 60 * 1000;

function isCounterfeitOrJunk(title: string, artist: string): boolean {
  const junkRegex =
    /(112 hours|hours|compilation|reaction|podcast|review|mashup|unboxing|tutorial|meme|gameplay|10 hours|1 hour loop|slowed|reverb|nightcore|tiktok mashup|bass boosted|instrumental remake|karaoke)/i;
  return junkRegex.test(title) || junkRegex.test(artist);
}

function extractYtIdFromUrl(url: string): string | null {
  const match = url.match(/(?:v=|\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match?.[1] || null;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAppleTopSongs(): Promise<Track[]> {
  const data = await fetchJsonWithTimeout<{
    feed?: {
      entry?: Array<{
        'im:name'?: { label?: string };
        'im:artist'?: { label?: string };
        'im:image'?: Array<{ label?: string }>;
        id?: { attributes?: { 'im:id'?: string } };
        category?: { attributes?: { label?: string } };
      }>;
    };
  }>('https://itunes.apple.com/us/rss/topsongs/limit=25/json', 6000);

  const entries = data?.feed?.entry || [];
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
}

export async function getRecommendations(
  currentTrackId?: string,
  extraExcludedIds: Set<string> = new Set()
): Promise<Track[]> {
  const candidates: Track[] = [...BUILTIN_CRATE_DISCOVERIES];
  try {
    const topCharts = await fetchAppleTopSongs();
    const existing = new Set(candidates.map((c) => c.videoId));
    for (const t of topCharts) {
      if (!existing.has(t.videoId)) candidates.push(t);
    }
  } catch {}
  return getSmartRecommendations(candidates, currentTrackId, extraExcludedIds);
}

interface RemoteSearchTrack {
  id?: string;
  videoId?: string;
  title?: string;
  artist?: string;
  duration?: number;
  durationSec?: number;
  thumbnail?: string;
  artworkUrl?: string;
  streamUrl?: string | null;
  genre?: string;
}

export async function searchTracks(query: string, smartAudioMatch = true): Promise<Track[]> {
  const clean = query.trim();
  if (!clean) return [];

  if (INTERNAL_API_BASE) {
    const remote = await fetchJsonWithTimeout<RemoteSearchTrack[]>(
      `${INTERNAL_API_BASE}/search?q=${encodeURIComponent(clean)}`,
      8500
    );
    if (Array.isArray(remote) && remote.length > 0) {
      return remote
        .filter((t) => Boolean(t && (t.videoId || t.id) && t.title))
        .map((t) => {
          const vid = String(t.videoId || t.id);
          return {
            videoId: vid,
            title: String(t.title),
            artist: String(t.artist || 'Unknown Artist'),
            durationSec: Number(t.durationSec ?? t.duration) || 180,
            artworkUrl: String(
              t.artworkUrl || t.thumbnail || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`
            ),
            genre: t.genre,
            streamUrl:
              t.streamUrl && t.streamUrl.startsWith('/')
                ? `${INTERNAL_API_BASE}${t.streamUrl}`
                : t.streamUrl || null,
          };
        });
    }
  }

  if (smartAudioMatch) {
    const itunesData = await fetchJsonWithTimeout<{
      results?: Array<{
        trackId: number;
        trackName: string;
        artistName: string;
        artworkUrl100?: string;
        trackTimeMillis?: number;
        primaryGenreName?: string;
      }>;
    }>(`https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&entity=song&limit=25`, 7000);

    if (itunesData?.results && itunesData.results.length > 0) {
      const tracks: Track[] = [];
      for (const r of itunesData.results) {
        const sec = Math.round((r.trackTimeMillis || 0) / 1000);
        if (sec < 60 || sec > 600) continue;
        if (isCounterfeitOrJunk(r.trackName || '', r.artistName || '')) continue;

        let art = (r.artworkUrl100 || '')
          .replace('100x100bb', '600x600bb')
          .replace('100x100bf', '600x600bb');
        if (art.startsWith('//')) art = `https:${art}`;

        tracks.push({
          videoId: `itunes_${r.trackId}`,
          title: r.trackName,
          artist: r.artistName,
          artworkUrl: art,
          durationSec: sec,
          genre: r.primaryGenreName,
        });
      }
      if (tracks.length > 0) return tracks.slice(0, 20);
    }
  }

  for (const base of DEFAULT_FALLBACK_INSTANCES) {
    const pipedRes = await fetchJsonWithTimeout<{
      items?: Array<{
        url?: string;
        title?: string;
        uploaderName?: string;
        thumbnail?: string;
        duration?: number;
      }>;
    }>(`${base}/search?q=${encodeURIComponent(clean)}&filter=music_songs`, 7000);

    if (pipedRes?.items && pipedRes.items.length > 0) {
      const tracks: Track[] = [];
      for (const item of pipedRes.items) {
        const vid = item.url ? extractYtIdFromUrl(item.url) : null;
        const sec = Number(item.duration) || 0;
        if (!vid || sec < 60 || sec > 600) continue;
        tracks.push({
          videoId: vid,
          title: item.title || 'Unknown Track',
          artist: item.uploaderName || 'Unknown Artist',
          artworkUrl: item.thumbnail || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          durationSec: sec,
        });
      }
      if (tracks.length > 0) return tracks.slice(0, 20);
    }
  }

  return [];
}

async function resolveViaFallback(base: string, videoId: string, queryText: string): Promise<string | null> {
  let targetId = /^[a-zA-Z0-9_-]{11}$/.test(videoId) ? videoId : '';

  if (!targetId && queryText) {
    const searchData = await fetchJsonWithTimeout<{
      items?: Array<{ url?: string; duration?: number }>;
    }>(`${base}/search?q=${encodeURIComponent(queryText)}&filter=music_songs`, 7000);

    const best =
      searchData?.items?.find((it) => {
        const d = Number(it.duration) || 0;
        return d >= 60 && d <= 600 && extractYtIdFromUrl(it.url || '');
      }) || searchData?.items?.[0];

    if (best?.url) {
      targetId = extractYtIdFromUrl(best.url) || '';
    }
  }

  if (!targetId) return null;

  const streamData = await fetchJsonWithTimeout<{
    audioStreams?: Array<{ url?: string; bitrate?: number; mimeType?: string }>;
  }>(`${base}/streams/${targetId}`, 8000);

  const audioStreams = (streamData?.audioStreams || []).filter((s) => Boolean(s?.url));
  if (audioStreams.length === 0) return null;

  audioStreams.sort((a, b) => {
    const aMp4 = (a.mimeType || '').includes('mp4') ? 1 : 0;
    const bMp4 = (b.mimeType || '').includes('mp4') ? 1 : 0;
    if (aMp4 !== bMp4) return bMp4 - aMp4;
    return (b.bitrate || 0) - (a.bitrate || 0);
  });

  return audioStreams[0]?.url || null;
}

function isIpLockedAudioHost(url: string): boolean {
  return /(googlevideo\.com|c\.youtube\.com)/i.test(url);
}

export function buildProxyStreamUrl(track: Track, bustCache = false): string | null {
  if (!INTERNAL_API_BASE) return null;
  const queryText = `${track.artist} - ${track.title}`.trim();
  const params = new URLSearchParams();
  params.set('id', track.videoId);
  if (queryText) params.set('q', queryText);
  params.set('proxy', '1');
  if (bustCache) params.set('t', String(Date.now()));
  return `${INTERNAL_API_BASE}/stream?${params.toString()}`;
}

export function invalidateCachedStream(track: Track): void {
  const cacheKey = `${track.videoId}::${track.artist}::${track.title}`;
  streamMemoryCache.delete(cacheKey);
}

export async function resolveStreamUrl(track: Track, useProxy = false): Promise<string | null> {
  if (useProxy) {
    return buildProxyStreamUrl(track);
  }

  const queryText = `${track.artist} - ${track.title}`.trim();
  const cacheKey = `${track.videoId}::${track.artist}::${track.title}`;

  const cached = streamMemoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.url;
  }

  if (INTERNAL_API_BASE) {
    const params = new URLSearchParams();
    params.set('id', track.videoId);
    if (queryText) params.set('q', queryText);
    const endpoint = `${INTERNAL_API_BASE}/stream?${params.toString()}`;

    const json = await fetchJsonWithTimeout<{ url?: string; streamUrl?: string }>(endpoint, 13000);
    const resolved = json?.url || json?.streamUrl;
    if (resolved) {
      const preferredUrl = isIpLockedAudioHost(resolved)
        ? buildProxyStreamUrl(track) || resolved
        : resolved;
      streamMemoryCache.set(cacheKey, {
        url: preferredUrl,
        expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
      });
      return preferredUrl;
    }
  }

  for (const base of DEFAULT_FALLBACK_INSTANCES) {
    const pipedUrl = await resolveViaFallback(base, track.videoId, queryText);
    if (pipedUrl) {
      const preferredUrl = isIpLockedAudioHost(pipedUrl)
        ? buildProxyStreamUrl(track) || pipedUrl
        : pipedUrl;
      streamMemoryCache.set(cacheKey, {
        url: preferredUrl,
        expiresAt: Date.now() + STREAM_CACHE_TTL_MS,
      });
      return preferredUrl;
    }
  }

  return null;
}
