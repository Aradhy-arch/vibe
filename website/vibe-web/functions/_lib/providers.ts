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

export interface StreamResolution {
  url: string;
  mimeType: string;
  duration: number;
  videoId: string;
}

export const PIPED_INSTANCES = [
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.tokhmi.xyz',
  'https://pipedapi.syncpundit.io',
  'https://api.piped.private.coffee',
  'https://pipedapi.adminforge.de',
];

export const INVIDIOUS_INSTANCES = [
  'https://inv.nadeko.net',
  'https://yewtu.be',
  'https://invidious.nerdvpn.de',
  'https://invidious.jing.rocks',
];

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

export async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6500): Promise<T | null> {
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

  // 1. Piped API instances
  for (const base of PIPED_INSTANCES) {
    const data = await fetchJsonWithTimeout<{
      items?: Array<{
        url?: string;
        title?: string;
        uploaderName?: string;
        thumbnail?: string;
        duration?: number;
      }>;
    }>(`${base}/search?q=${encodeURIComponent(cleanQ)}&filter=music_songs`);

    if (data?.items && data.items.length > 0) {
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
      if (tracks.length > 0) return tracks.slice(0, 20);
    }
  }

  // 2. Invidious API instances
  for (const base of INVIDIOUS_INSTANCES) {
    const items = await fetchJsonWithTimeout<
      Array<{
        videoId?: string;
        title?: string;
        author?: string;
        lengthSeconds?: number;
        videoThumbnails?: Array<{ url?: string; quality?: string }>;
      }>
    >(`${base}/api/v1/search?q=${encodeURIComponent(`${cleanQ} Official Audio`)}&type=video`);

    if (Array.isArray(items) && items.length > 0) {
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
      if (tracks.length > 0) return tracks.slice(0, 20);
    }
  }

  return [];
}

function pickBestAudioFormat<T extends { url?: string; bitrate?: number; mimeType?: string; type?: string }>(
  formats: T[]
): { url: string; mimeType: string } | null {
  const valid = formats.filter((f) => Boolean(f?.url));
  if (valid.length === 0) return null;

  valid.sort((a, b) => {
    const aType = (a.mimeType || a.type || '').toLowerCase();
    const bType = (b.mimeType || b.type || '').toLowerCase();
    const aPreferred = aType.includes('mp4') || aType.includes('m4a') ? 2 : aType.includes('opus') || aType.includes('webm') ? 1 : 0;
    const bPreferred = bType.includes('mp4') || bType.includes('m4a') ? 2 : bType.includes('opus') || bType.includes('webm') ? 1 : 0;
    if (aPreferred !== bPreferred) return bPreferred - aPreferred;
    return (b.bitrate || 0) - (a.bitrate || 0);
  });

  const best = valid[0];
  return {
    url: best.url!,
    mimeType: best.mimeType || best.type || 'audio/mp4',
  };
}

export async function resolveStreamAcrossProviders(
  rawId: string,
  query?: string
): Promise<StreamResolution | null> {
  let targetId = extractYtId(rawId);

  // Resolve non-YouTube IDs (itunes_..., sp_..., apple_...) via query search first
  if (!targetId && query && query.trim().length > 0) {
    const results = await searchTracksAcrossProviders(query.trim());
    targetId = results[0]?.videoId || null;
  }

  if (!targetId) return null;

  // 1. Piped /streams/{videoId}
  for (const base of PIPED_INSTANCES) {
    const data = await fetchJsonWithTimeout<{
      duration?: number;
      audioStreams?: Array<{ url?: string; bitrate?: number; mimeType?: string }>;
    }>(`${base}/streams/${targetId}`);

    if (data?.audioStreams && data.audioStreams.length > 0) {
      const picked = pickBestAudioFormat(data.audioStreams);
      if (picked) {
        return {
          url: picked.url,
          mimeType: picked.mimeType,
          duration: Number(data.duration) || 0,
          videoId: targetId,
        };
      }
    }
  }

  // 2. Invidious /api/v1/videos/{videoId}
  for (const base of INVIDIOUS_INSTANCES) {
    const data = await fetchJsonWithTimeout<{
      lengthSeconds?: number;
      adaptiveFormats?: Array<{ url?: string; bitrate?: string | number; type?: string }>;
    }>(`${base}/api/v1/videos/${targetId}`);

    if (data?.adaptiveFormats && data.adaptiveFormats.length > 0) {
      const audioOnly = data.adaptiveFormats
        .filter((f) => (f.type || '').toLowerCase().startsWith('audio/'))
        .map((f) => ({
          url: f.url,
          bitrate: Number(f.bitrate) || 0,
          type: f.type,
        }));
      const picked = pickBestAudioFormat(audioOnly);
      if (picked) {
        return {
          url: picked.url,
          mimeType: picked.mimeType,
          duration: Number(data.lengthSeconds) || 0,
          videoId: targetId,
        };
      }
    }
  }

  return null;
}
