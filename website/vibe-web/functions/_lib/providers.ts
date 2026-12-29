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

export interface ProviderAttempt {
  provider: 'piped' | 'invidious';
  kind: 'search' | 'stream';
  url: string;
  status: number | null;
  ok: boolean;
  durationMs: number;
  count?: number;
  error?: string;
  bodyPreview?: string;
}

export interface SearchDebugResult {
  results: SearchTrackResult[];
  attempts: ProviderAttempt[];
}

export interface StreamDebugResult {
  resolved: MultiStreamResolution | null;
  targetVideoId: string | null;
  cacheHit: boolean;
  searchAttempts: ProviderAttempt[];
  streamAttempts: ProviderAttempt[];
}

export const PIPED_INSTANCES = ['https://api.piped.private.coffee'];

export const INVIDIOUS_INSTANCES: string[] = [];

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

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

interface FetchJsonResult<T> {
  data: T | null;
  status: number | null;
  ok: boolean;
  durationMs: number;
  error?: string;
  bodyPreview?: string;
}

async function fetchJsonDetailed<T>(
  url: string,
  timeoutMs = 5000
): Promise<FetchJsonResult<T>> {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    const durationMs = Date.now() - startedAt;
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return {
        data: null,
        status: res.status,
        ok: false,
        durationMs,
        error: `HTTP ${res.status}`,
        bodyPreview: text.slice(0, 180).replace(/\s+/g, ' ').trim() || undefined,
      };
    }
    const text = await res.text();
    try {
      const data = JSON.parse(text) as T;
      return { data, status: res.status, ok: true, durationMs };
    } catch (parseErr) {
      return {
        data: null,
        status: res.status,
        ok: false,
        durationMs,
        error: parseErr instanceof Error ? `Invalid JSON: ${parseErr.message}` : 'Invalid JSON',
        bodyPreview: text.slice(0, 180).replace(/\s+/g, ' ').trim() || undefined,
      };
    }
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      data: null,
      status: null,
      ok: false,
      durationMs,
      error: isAbort
        ? `Timeout after ${timeoutMs}ms`
        : err instanceof Error
          ? err.message
          : 'Network error',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 5000): Promise<T | null> {
  const res = await fetchJsonDetailed<T>(url, timeoutMs);
  return res.data;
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

function parsePipedSearchItems(
  items: Array<{
    url?: string;
    title?: string;
    uploaderName?: string;
    thumbnail?: string;
    duration?: number;
  }> = []
): SearchTrackResult[] {
  const tracks: SearchTrackResult[] = [];
  for (const item of items) {
    const vid = item.url ? extractYtId(item.url) : null;
    if (!vid) continue;
    const rawDur = Number(item.duration);
    const dur = Number.isFinite(rawDur) && rawDur > 0 ? Math.round(rawDur) : 0;
    if (dur > 0 && (dur < 20 || dur > 1200)) continue;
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
  return tracks.slice(0, 20);
}

function parseInvidiousSearchItems(
  items: Array<{
    videoId?: string;
    title?: string;
    author?: string;
    lengthSeconds?: number;
    videoThumbnails?: Array<{ url?: string; quality?: string }>;
  }> = []
): SearchTrackResult[] {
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
  return tracks.slice(0, 20);
}

export async function searchTracksWithDebug(
  query: string,
  collectAll = false
): Promise<SearchDebugResult> {
  const cleanQ = query.trim();
  if (!cleanQ) return { results: [], attempts: [] };

  const attempts: ProviderAttempt[] = [];

  const runPiped = (base: string) => async (): Promise<SearchTrackResult[] | null> => {
    const filters = ['music_songs', 'videos'];
    for (const filter of filters) {
      const url = `${base}/search?q=${encodeURIComponent(cleanQ)}&filter=${filter}`;
      const res = await fetchJsonDetailed<{
        items?: Array<{
          url?: string;
          title?: string;
          uploaderName?: string;
          thumbnail?: string;
          duration?: number;
        }>;
      }>(url, 5500);
      const tracks = res.data?.items ? parsePipedSearchItems(res.data.items) : [];
      attempts.push({
        provider: 'piped',
        kind: 'search',
        url,
        status: res.status,
        ok: res.ok && tracks.length > 0,
        durationMs: res.durationMs,
        count: tracks.length,
        error: res.error || (tracks.length === 0 ? '0 usable tracks' : undefined),
        bodyPreview: res.bodyPreview,
      });
      if (tracks.length > 0) return tracks;
    }
    return null;
  };

  const runInvidious = (base: string) => async (): Promise<SearchTrackResult[] | null> => {
    const url = `${base}/api/v1/search?q=${encodeURIComponent(`${cleanQ} Official Audio`)}&type=video`;
    const res = await fetchJsonDetailed<
      Array<{
        videoId?: string;
        title?: string;
        author?: string;
        lengthSeconds?: number;
        videoThumbnails?: Array<{ url?: string; quality?: string }>;
      }>
    >(url, 5500);
    const tracks = Array.isArray(res.data) ? parseInvidiousSearchItems(res.data) : [];
    attempts.push({
      provider: 'invidious',
      kind: 'search',
      url,
      status: res.status,
      ok: res.ok && tracks.length > 0,
      durationMs: res.durationMs,
      count: tracks.length,
      error: res.error || (tracks.length === 0 ? '0 usable tracks' : undefined),
      bodyPreview: res.bodyPreview,
    });
    return tracks.length > 0 ? tracks : null;
  };

  const allTasks = [
    ...PIPED_INSTANCES.map((base) => runPiped(base)),
    ...INVIDIOUS_INSTANCES.map((base) => runInvidious(base)),
  ];

  if (collectAll) {
    const settled = await Promise.all(allTasks.map((run) => run()));
    const firstNonEmpty = settled.find((r) => r && r.length > 0) || [];
    return { results: firstNonEmpty, attempts };
  }

  const winner = await raceFirstTruthy(allTasks);
  return { results: winner || [], attempts };
}

export async function searchTracksAcrossProviders(query: string): Promise<SearchTrackResult[]> {
  const { results } = await searchTracksWithDebug(query, false);
  return results;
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

export async function resolveStreamCandidatesWithDebug(
  rawId: string,
  query?: string,
  bypassCache = false,
  collectAll = false
): Promise<StreamDebugResult> {
  const key = cacheKeyFor(rawId, query);
  const searchAttempts: ProviderAttempt[] = [];
  const streamAttempts: ProviderAttempt[] = [];

  if (!bypassCache && !collectAll) {
    const cached = streamMemoryCache.get(key);
    if (cached && cached.expiresAt > Date.now() && cached.value.candidates.length > 0) {
      return {
        resolved: cached.value,
        targetVideoId: cached.value.videoId,
        cacheHit: true,
        searchAttempts,
        streamAttempts,
      };
    }
  }

  let targetId = extractYtId(rawId);

  if (!targetId && query && query.trim().length > 0) {
    const searchDebug = await searchTracksWithDebug(query.trim(), collectAll);
    searchAttempts.push(...searchDebug.attempts);
    targetId = searchDebug.results[0]?.videoId || null;
  }

  if (!targetId) {
    return {
      resolved: null,
      targetVideoId: null,
      cacheHit: false,
      searchAttempts,
      streamAttempts,
    };
  }

  const resolvedYtKey = `yt:${targetId}`;
  if (!bypassCache && !collectAll) {
    const cachedByYt = streamMemoryCache.get(resolvedYtKey);
    if (cachedByYt && cachedByYt.expiresAt > Date.now() && cachedByYt.value.candidates.length > 0) {
      streamMemoryCache.set(key, cachedByYt);
      return {
        resolved: cachedByYt.value,
        targetVideoId: targetId,
        cacheHit: true,
        searchAttempts,
        streamAttempts,
      };
    }
  }

  const pipedTasks = PIPED_INSTANCES.map((base) => async (): Promise<MultiStreamResolution | null> => {
    const url = `${base}/streams/${targetId}`;
    const res = await fetchJsonDetailed<{
      duration?: number;
      audioStreams?: Array<{ url?: string; bitrate?: number; mimeType?: string }>;
    }>(url, 5500);

    const ranked = res.data?.audioStreams ? rankAudioFormats(res.data.audioStreams, base) : [];
    streamAttempts.push({
      provider: 'piped',
      kind: 'stream',
      url,
      status: res.status,
      ok: res.ok && ranked.length > 0,
      durationMs: res.durationMs,
      count: ranked.length,
      error: res.error || (ranked.length === 0 ? '0 audio streams returned' : undefined),
      bodyPreview: res.bodyPreview,
    });
    if (ranked.length === 0) return null;
    return {
      url: ranked[0].url,
      mimeType: ranked[0].mimeType,
      duration: Number(res.data?.duration) || 0,
      videoId: targetId!,
      candidates: ranked.slice(0, 6),
    };
  });

  const invidiousTasks = INVIDIOUS_INSTANCES.map(
    (base) => async (): Promise<MultiStreamResolution | null> => {
      const url = `${base}/api/v1/videos/${targetId}`;
      const res = await fetchJsonDetailed<{
        lengthSeconds?: number;
        adaptiveFormats?: Array<{ url?: string; bitrate?: string | number; type?: string }>;
      }>(url, 5500);

      const audioOnly = res.data?.adaptiveFormats
        ? res.data.adaptiveFormats
            .filter((f) => (f.type || '').toLowerCase().startsWith('audio/'))
            .map((f) => ({
              url: f.url,
              bitrate: Number(f.bitrate) || 0,
              type: f.type,
            }))
        : [];
      const ranked = rankAudioFormats(audioOnly, base);
      if (res.ok) {
        const localProxy = `${base}/latest_version?id=${targetId}&itag=140&local=true`;
        if (!ranked.some((c) => c.url === localProxy)) {
          ranked.push({ url: localProxy, mimeType: 'audio/mp4', bitrate: 128000 });
        }
      }
      streamAttempts.push({
        provider: 'invidious',
        kind: 'stream',
        url,
        status: res.status,
        ok: res.ok && ranked.length > 0,
        durationMs: res.durationMs,
        count: ranked.length,
        error: res.error || (ranked.length === 0 ? '0 audio streams returned' : undefined),
        bodyPreview: res.bodyPreview,
      });
      if (ranked.length === 0) return null;
      return {
        url: ranked[0].url,
        mimeType: ranked[0].mimeType,
        duration: Number(res.data?.lengthSeconds) || 0,
        videoId: targetId!,
        candidates: ranked.slice(0, 6),
      };
    }
  );

  const allTasks = [...pipedTasks, ...invidiousTasks];
  let resolved: MultiStreamResolution | null = null;
  if (collectAll) {
    const settled = await Promise.all(allTasks.map((run) => run()));
    resolved = settled.find((r): r is MultiStreamResolution => Boolean(r && r.candidates.length > 0)) || null;
  } else {
    resolved = await raceFirstTruthy(allTasks);
  }

  if (resolved && resolved.candidates.length > 0) {
    const entry = { value: resolved, expiresAt: Date.now() + STREAM_MEMORY_CACHE_TTL_MS };
    streamMemoryCache.set(key, entry);
    streamMemoryCache.set(resolvedYtKey, entry);
  }

  return {
    resolved,
    targetVideoId: targetId,
    cacheHit: false,
    searchAttempts,
    streamAttempts,
  };
}

export async function resolveStreamCandidates(
  rawId: string,
  query?: string,
  bypassCache = false
): Promise<MultiStreamResolution | null> {
  const { resolved } = await resolveStreamCandidatesWithDebug(rawId, query, bypassCache, false);
  return resolved;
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
