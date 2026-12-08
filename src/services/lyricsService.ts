export interface LyricLine {
  timeMs: number;
  text: string;
}

export interface TrackLyrics {
  synced: LyricLine[] | null;
  plain: string | null;
}

const lyricsCache = new Map<string, TrackLyrics>();

/**
 * Parses timestamped LRC lyrics string into structured LyricLine array.
 * Example input:
 * "[00:15.30] I was late at night"
 * "[00:22.45] You held on tight"
 */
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

      // Only add meaningful lyric lines
      if (text.length > 0) {
        result.push({ timeMs, text });
      }
    }
  }

  return result.sort((a, b) => a.timeMs - b.timeMs);
}

/**
 * Cleans song title and artist strings to maximize lyrics match rate.
 */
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

async function fetchWithTimeout(url: string, timeoutMs: number = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'VibeMusic/1.0 (https://github.com/Aradhy-arch/vibe)',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches synced and plain lyrics using LRCLIB API with smart fallback.
 */
export async function getTrackLyrics(
  artist: string,
  title: string,
  durationSec?: number
): Promise<TrackLyrics | null> {
  const cleanArtist = sanitizeForLyrics(artist);
  const cleanTitle = sanitizeForLyrics(title);
  const cacheKey = `${cleanArtist.toLowerCase()}:::${cleanTitle.toLowerCase()}`;

  if (lyricsCache.has(cacheKey)) {
    return lyricsCache.get(cacheKey)!;
  }

  // 1. Try Exact Match via /api/get
  try {
    let url = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(cleanArtist)}&track_name=${encodeURIComponent(cleanTitle)}`;
    if (durationSec && durationSec > 0) {
      url += `&duration=${Math.round(durationSec)}`;
    }

    const res = await fetchWithTimeout(url, 8000);

    if (res.ok) {
      const data = await res.json();
      const parsedSynced = data.syncedLyrics ? parseLrcLyrics(data.syncedLyrics) : null;
      const synced = parsedSynced && parsedSynced.length > 0 ? parsedSynced : null;
      const plain = data.plainLyrics || null;

      if (synced || plain) {
        const result: TrackLyrics = { synced, plain };
        lyricsCache.set(cacheKey, result);
        return result;
      }
    }
  } catch (err) {
    console.warn('LRCLIB exact match error:', err);
  }

  // 2. Fallback to Fuzzy Search via /api/search
  try {
    const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanArtist} ${cleanTitle}`)}`;
    const res = await fetchWithTimeout(searchUrl, 8000);

    if (res.ok) {
      const results: any = await res.json();
      if (Array.isArray(results) && results.length > 0) {
        // Find best match with synced lyrics first, then plain
        const best =
          results.find((r) => r.syncedLyrics && r.syncedLyrics.length > 0) ||
          results.find((r) => r.plainLyrics && r.plainLyrics.length > 0) ||
          results[0];

        if (best) {
          const parsedSynced = best.syncedLyrics ? parseLrcLyrics(best.syncedLyrics) : null;
          const synced = parsedSynced && parsedSynced.length > 0 ? parsedSynced : null;
          const plain = best.plainLyrics || null;

          if (synced || plain) {
            const result: TrackLyrics = { synced, plain };
            lyricsCache.set(cacheKey, result);
            return result;
          }
        }
      }
    }
  } catch (err) {
    console.warn('LRCLIB search fallback error:', err);
  }

  return null;
}
