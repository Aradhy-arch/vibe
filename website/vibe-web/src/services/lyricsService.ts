export interface LyricLine {
  timeMs: number;
  text: string;
}

export interface TrackLyrics {
  synced: LyricLine[] | null;
  plain: string | null;
}

const lyricsCache = new Map<string, TrackLyrics | null>();
const MAX_CACHE_ENTRIES = 60;

function cacheLyrics(key: string, value: TrackLyrics | null): void {
  if (lyricsCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = lyricsCache.keys().next().value;
    if (firstKey !== undefined) lyricsCache.delete(firstKey);
  }
  lyricsCache.set(key, value);
}

export function parseLrcLyrics(lrcText: string): LyricLine[] {
  if (!lrcText) return [];
  const lines = lrcText.split('\n');
  const result: LyricLine[] = [];
  const lrcRegex = /^\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\]\s*(.*)$/;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const match = trimmed.match(lrcRegex);
    if (match) {
      const min = parseInt(match[1], 10) || 0;
      const sec = parseInt(match[2], 10) || 0;
      const fracStr = match[3] || '0';
      const ms = fracStr.length === 2 ? parseInt(fracStr, 10) * 10 : parseInt(fracStr, 10);
      const timeMs = min * 60 * 1000 + sec * 1000 + ms;
      const text = match[4].trim();
      if (text.length > 0) {
        result.push({ timeMs, text });
      }
    }
  }

  return result.sort((a, b) => a.timeMs - b.timeMs);
}

function sanitizeForLyrics(text: string): string {
  return (text || '')
    .replace(/\(Official Audio\)|\[Official Audio\]/gi, '')
    .replace(/\(Official Video\)|\[Official Video\]/gi, '')
    .replace(/\(Official Music Video\)|\[Official Music Video\]/gi, '')
    .replace(/\(Full Song\)|\[Full Song\]/gi, '')
    .replace(/\(Lyric Video\)|\[Lyric Video\]/gi, '')
    .replace(/\(Audio\)|\[Audio\]/gi, '')
    .replace(/\(Remastered\)|\[Remastered\]/gi, '')
    .replace(/ - Topic/gi, '')
    .replace(/VEVO/gi, '')
    .trim();
}

interface LrcLibRecord {
  trackName?: string;
  artistName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

function pickBestRecord(records: LrcLibRecord[], cleanArtist: string, cleanTitle: string, durationSec?: number): TrackLyrics | null {
  if (!Array.isArray(records) || records.length === 0) return null;

  const targetArtist = cleanArtist.toLowerCase();
  const targetTitle = cleanTitle.toLowerCase();
  let best: LrcLibRecord | null = null;
  let bestScore = -1;

  for (const r of records) {
    if (!r.syncedLyrics && !r.plainLyrics) continue;
    let score = 0;
    if (r.syncedLyrics) score += 10;
    if (r.plainLyrics) score += 2;

    const rTitle = (r.trackName || '').toLowerCase();
    const rArtist = (r.artistName || '').toLowerCase();
    if (rTitle === targetTitle) score += 6;
    else if (rTitle.includes(targetTitle) || targetTitle.includes(rTitle)) score += 3;

    if (rArtist === targetArtist) score += 5;
    else if (rArtist.includes(targetArtist) || targetArtist.includes(rArtist)) score += 2;

    if (durationSec && durationSec > 0 && typeof r.duration === 'number') {
      const diff = Math.abs(r.duration - durationSec);
      if (diff <= 3) score += 5;
      else if (diff <= 10) score += 2;
    }

    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  }

  if (!best) return null;
  const parsedSynced = best.syncedLyrics ? parseLrcLyrics(best.syncedLyrics) : null;
  const synced = parsedSynced && parsedSynced.length > 0 ? parsedSynced : null;
  const plain = best.plainLyrics || null;
  return synced || plain ? { synced, plain } : null;
}

async function fetchWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function getTrackLyrics(
  artist: string,
  title: string,
  durationSec?: number
): Promise<TrackLyrics | null> {
  const cleanArtist = sanitizeForLyrics(artist);
  const cleanTitle = sanitizeForLyrics(title);
  if (!cleanTitle) return null;

  const cacheKey = `${cleanArtist.toLowerCase()}:::${cleanTitle.toLowerCase()}`;
  if (lyricsCache.has(cacheKey)) {
    return lyricsCache.get(cacheKey)!;
  }

  // Use /api/search first: returns 200 [] on miss instead of noisy 404 console errors
  try {
    const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(
      `${cleanArtist} ${cleanTitle}`.trim()
    )}`;
    const res = await fetchWithTimeout(searchUrl, 8000);
    if (res.status === 404) {
      cacheLyrics(cacheKey, null);
      return null;
    }
    if (res.ok) {
      const results = (await res.json()) as LrcLibRecord[];
      const picked = pickBestRecord(results, cleanArtist, cleanTitle, durationSec);
      if (picked) {
        cacheLyrics(cacheKey, picked);
        return picked;
      }
    }
  } catch {
    // Quietly handle network/abort issues
  }

  cacheLyrics(cacheKey, null);
  return null;
}
