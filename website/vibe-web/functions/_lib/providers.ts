export interface PagesContext {
  request: Request;
  env: Record<string, unknown>;
  params: Record<string, string>;
  waitUntil: (promise: Promise<unknown>) => void;
  next: () => Promise<Response>;
}

export type PagesFunction = (context: PagesContext) => Response | Promise<Response>;

export interface SearchTrackResult {
  id: string;
  videoId: string;
  title: string;
  artist: string;
  duration: number;
  durationSec: number;
  thumbnail: string;
  artworkUrl: string;
}

export interface StreamCandidate {
  url: string;
  mimeType: string;
  bitrate: number;
}

export interface StreamResolution {
  url: string;
  mimeType: string;
  duration: number;
  videoId: string;
}

export interface MultiStreamResolution extends StreamResolution {
  candidates: StreamCandidate[];
}

export const PIPED_INSTANCES = [
  'https://pipedapi.kavin.rocks',
  'https://api.piped.private.coffee',
  'https://pipedapi.adminforge.de',
  'https://pipedapi.in.projectsegfau.lt',
  'https://pipedapi.us.projectsegfau.lt',
  'https://pipedapi.smnz.de',
];

export const INVIDIOUS_INSTANCES = [
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://yewtu.be',
  'https://invidious.jing.rocks',
  'https://invidious.privacyredirect.com',
];

const STREAM_MEMORY_CACHE_TTL_MS = 15 * 60 * 1000;
const streamMemoryCache = new Map<
  string,
  { value: MultiStreamResolution; expiresAt: number }
>();

function cacheKeyFor(rawId: string, query?: string): string {
  const yt = extractYtId(rawId);
  if (yt) return `yt:${yt}`;
  return `q:${(rawId || '').trim().toLowerCase()}::${(query || '').trim().toLowerCase()}`;
}

export function evictStreamCache(rawId: string, query?: string): void {
  const yt = extractYtId(rawId);
  if (yt) streamMemoryCache.delete(`yt:${yt}`);
  streamMemoryCache.delete(cacheKeyFor(rawId, query));
}

async function raceFirstTruthy<T>(tasks: Array<() => Promise<T | null>>): Promise<T | null> {
  if (tasks.length === 0) return null;
  return new Promise<T | null>((resolve) => {
    let remaining = tasks.length;
    let settled = false;

    for (const run of tasks) {
      Promise.resolve()
        .then(() => run())
        .then((res) => {
          if (!settled && res !== null && res !== undefined) {
            settled = true;
            resolve(res);
            return;
          }
          remaining -= 1;
          if (!settled && remaining <= 0) {
            settled = true;
            resolve(null);
          }
        })
        .catch(() => {
          remaining -= 1;
          if (!settled && remaining <= 0) {
            settled = true;
            resolve(null);
          }
        });
    }
  });
}

export function corsHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, Content-Type, Accept',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type',
    ...extra,
  };
}

export function jsonResponse(
  data: unknown,
  status = 200,
  cacheControl = 'no-store'
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
    }),
  });
}

export function extractYtId(input: string): string | null {
  if (!input) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(input.trim())) return input.trim();
  const match = input.match(/(?:v=|\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match?.[1] || null;
}

export async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'VibeMusic/1.0 (+https://web-vibe.pages.dev)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function resolveAbsoluteUrl(rawUrl: string | undefined, base: string): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
    return new URL(trimmed, base).toString();
  } catch {
    return null;
  }
}

function normalizeAudioMimeType(rawType?: string): string {
  const base = (rawType || 'audio/mp4').split(';')[0].trim().toLowerCase();
  if (base === 'audio/m4a' || base === 'audio/x-m4a' || base === 'video/mp4') return 'audio/mp4';
  if (base.startsWith('audio/')) return base;
  return 'audio/mp4';
}

function cleanTrackTitle(title: string): string {
  return title
    .replace(/\(Official Audio\)|\[Official Audio\]/gi, '')
    .replace(/\(Official Video\)|\[Official Video\]/gi, '')
    .replace(/\(Official Music Video\)|\[Official Music Video\]/gi, '')
    .replace(/\(Lyric Video\)|\[Lyric Video\]/gi, '')
    .trim();
}

function isJunkResult(title: string, artist: string): boolean {
  return /(10 hours|1 hour loop|compilation|reaction|podcast|unboxing|tutorial|gameplay|nightcore|bass boosted|slowed\s*\+?\s*reverb)/i.test(
    `${title} ${artist}`
  );
}

export async function searchTracksAcrossProviders(query: string): Promise<SearchTrackResult[]> {
  const cleanQ = query.trim();
  if (!cleanQ) return [];

  const pipedResult = await raceFirstTruthy(
    PIPED_INSTANCES.map((base) => async () => {
      const data = await fetchJsonWithTimeout<{
        items?: Array<{
          url?: string;
          title?: string;
          uploaderName?: string;
          thumbnail?: string;
          duration?: number;
        }>;
      }>(`${base}/search?q=${encodeURIComponent(cleanQ)}&filter=music_songs`, 4500);

      if (!data?.items || data.items.length === 0) return null;
      const tracks: SearchTrackResult[] = [];
      for (const item of data.items) {
        const vid = item.url ? extractYtId(item.url) : null;
        const dur = Number(item.duration) || 0;
        if (!vid || dur < 60 || dur > 600) continue;
        const title = cleanTrackTitle(item.title || 'Unknown Track');
        const artist = (item.uploaderName || 'Unknown Artist').replace(' - Topic', '').trim();
        if (isJunkResult(title, artist)) continue;
        const thumb = item.thumbnail || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
        tracks.push({
          id: vid,
          videoId: vid,
          title,
          artist,
          duration: dur,
          durationSec: dur,
          thumbnail: thumb,
          artworkUrl: thumb,
        });
      }
      return tracks.length > 0 ? tracks.slice(0, 20) : null;
    })
  );

  if (pipedResult && pipedResult.length > 0) return pipedResult;

  const invidiousResult = await raceFirstTruthy(
    INVIDIOUS_INSTANCES.map((base) => async () => {
      const items = await fetchJsonWithTimeout<
        Array<{
          videoId?: string;
          title?: string;
          author?: string;
          lengthSeconds?: number;
          videoThumbnails?: Array<{ url?: string; quality?: string }>;
        }>
      >(`${base}/api/v1/search?q=${encodeURIComponent(`${cleanQ} Official Audio`)}&type=video`, 5000);

      if (!Array.isArray(items) || items.length === 0) return null;
      const tracks: SearchTrackResult[] = [];
      for (const item of items) {
        const vid = item.videoId ? extractYtId(item.videoId) : null;
        const dur = Number(item.lengthSeconds) || 0;
        if (!vid || dur < 60 || dur > 600) continue;
        const title = cleanTrackTitle(item.title || 'Unknown Track');
        const artist = (item.author || 'Unknown Artist').replace(' - Topic', '').trim();
        if (isJunkResult(title, artist)) continue;
        const thumb =
          item.videoThumbnails?.find((t) => t.quality === 'high')?.url ||
          `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
        tracks.push({
          id: vid,
          videoId: vid,
          title,
          artist,
          duration: dur,
          durationSec: dur,
          thumbnail: thumb,
          artworkUrl: thumb,
        });
      }
      return tracks.length > 0 ? tracks.slice(0, 20) : null;
    })
  );

  return invidiousResult || [];
}

function rankAudioFormats<
  T extends { url?: string; bitrate?: number; mimeType?: string; type?: string },
>(formats: T[], base: string): StreamCandidate[] {
  const candidates: StreamCandidate[] = [];
  const seen = new Set<string>();

  for (const f of formats) {
    const abs = resolveAbsoluteUrl(f?.url, base);
    if (!abs || seen.has(abs)) continue;
    seen.add(abs);
    candidates.push({
      url: abs,
      mimeType: normalizeAudioMimeType(f.mimeType || f.type),
      bitrate: Number(f.bitrate) || 0,
    });
  }

  candidates.sort((a, b) => {
    const aType = a.mimeType.toLowerCase();
    const bType = b.mimeType.toLowerCase();
    const aPreferred = aType.includes('mp4') ? 2 : aType.includes('webm') ? 1 : 0;
    const bPreferred = bType.includes('mp4') ? 2 : bType.includes('webm') ? 1 : 0;
    if (aPreferred !== bPreferred) return bPreferred - aPreferred;
    return b.bitrate - a.bitrate;
  });

  return candidates;
}

export async function resolveStreamCandidates(
  rawId: string,
  query?: string,
  bypassCache = false
): Promise<MultiStreamResolution | null> {
  const key = cacheKeyFor(rawId, query);
  if (!bypassCache) {
    const cached = streamMemoryCache.get(key);
    if (cached && cached.expiresAt > Date.now() && cached.value.candidates.length > 0) {
      return cached.value;
    }
  }

  let targetId = extractYtId(rawId);

  if (!targetId && query && query.trim().length > 0) {
    const results = await searchTracksAcrossProviders(query.trim());
    targetId = results[0]?.videoId || null;
  }

  if (!targetId) return null;
  const resolvedYtKey = `yt:${targetId}`;
  if (!bypassCache) {
    const cachedByYt = streamMemoryCache.get(resolvedYtKey);
    if (cachedByYt && cachedByYt.expiresAt > Date.now() && cachedByYt.value.candidates.length > 0) {
      streamMemoryCache.set(key, cachedByYt);
      return cachedByYt.value;
    }
  }

  const pipedTasks = PIPED_INSTANCES.map((base) => async (): Promise<MultiStreamResolution | null> => {
    const data = await fetchJsonWithTimeout<{
      duration?: number;
      audioStreams?: Array<{ url?: string; bitrate?: number; mimeType?: string }>;
    }>(`${base}/streams/${targetId}`, 4500);

    if (!data?.audioStreams || data.audioStreams.length === 0) return null;
    const ranked = rankAudioFormats(data.audioStreams, base);
    if (ranked.length === 0) return null;
    return {
      url: ranked[0].url,
      mimeType: ranked[0].mimeType,
      duration: Number(data.duration) || 0,
      videoId: targetId!,
      candidates: ranked.slice(0, 6),
    };
  });

  const invidiousTasks = INVIDIOUS_INSTANCES.map(
    (base) => async (): Promise<MultiStreamResolution | null> => {
      const data = await fetchJsonWithTimeout<{
        lengthSeconds?: number;
        adaptiveFormats?: Array<{ url?: string; bitrate?: string | number; type?: string }>;
      }>(`${base}/api/v1/videos/${targetId}`, 5000);

      if (!data?.adaptiveFormats || data.adaptiveFormats.length === 0) return null;
      const audioOnly = data.adaptiveFormats
        .filter((f) => (f.type || '').toLowerCase().startsWith('audio/'))
        .map((f) => ({
          url: f.url,
          bitrate: Number(f.bitrate) || 0,
          type: f.type,
        }));
      const ranked = rankAudioFormats(audioOnly, base);
      // Include Invidious local relay fallback when direct CDN URL is IP-restricted
      const localProxy = `${base}/latest_version?id=${targetId}&itag=140&local=true`;
      if (!ranked.some((c) => c.url === localProxy)) {
        ranked.push({ url: localProxy, mimeType: 'audio/mp4', bitrate: 128000 });
      }
      if (ranked.length === 0) return null;
      return {
        url: ranked[0].url,
        mimeType: ranked[0].mimeType,
        duration: Number(data.lengthSeconds) || 0,
        videoId: targetId!,
        candidates: ranked.slice(0, 6),
      };
    }
  );

  // Race Piped + Invidious simultaneously for minimum latency
  const resolved = await raceFirstTruthy([...pipedTasks, ...invidiousTasks]);
  if (resolved && resolved.candidates.length > 0) {
    const entry = { value: resolved, expiresAt: Date.now() + STREAM_MEMORY_CACHE_TTL_MS };
    streamMemoryCache.set(key, entry);
    streamMemoryCache.set(resolvedYtKey, entry);
    return resolved;
  }

  return null;
}

export async function resolveStreamAcrossProviders(
  rawId: string,
  query?: string
): Promise<StreamResolution | null> {
  const multi = await resolveStreamCandidates(rawId, query, false);
  if (!multi) return null;
  return {
    url: multi.url,
    mimeType: multi.mimeType,
    duration: multi.duration,
    videoId: multi.videoId,
  };
}
