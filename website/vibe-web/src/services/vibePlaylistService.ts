import { Playlist, Track } from '../types';
import { sanitizeTrackArtwork } from '../utils/format';
import { searchTracks } from './streamService';

export interface ParsedVibePlaylist {
  title?: string;
  createdAt?: string;
  tracks: Track[];
}

interface VibeJsonSchema {
  version: number;
  title: string;
  createdAt: string;
  tracks: {
    videoId: string;
    title: string;
    artist: string;
    durationSec: number;
    artworkUrl: string;
  }[];
}

function extractVideoId(str: string): string | null {
  const clean = str.trim();
  if (clean.includes('v=')) {
    const id = clean.substring(clean.indexOf('v=') + 2).substring(0, 11);
    if (id.length === 11) return id;
  }
  if (clean.includes('youtu.be/')) {
    const id = clean.substring(clean.indexOf('youtu.be/') + 9).substring(0, 11);
    if (id.length === 11) return id;
  }
  if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) return clean;
  if (clean.length > 0 && !clean.includes(' ')) return clean;
  return null;
}

/**
 * Parses either .vibe JSON schema OR Android #VIBE 1 pipe-delimited text format.
 */
export function parseVibePlaylist(content: string): ParsedVibePlaylist {
  const trimmed = (content || '').trim();
  if (!trimmed) return { tracks: [] };

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsedJson = JSON.parse(trimmed);
      const rawTracks = Array.isArray(parsedJson)
        ? parsedJson
        : Array.isArray(parsedJson?.tracks)
          ? parsedJson.tracks
          : null;
      if (rawTracks) {
        const tracks: Track[] = [];
        for (const item of rawTracks) {
          const vid = String(item?.videoId || item?.video_id || item?.id || '').trim();
          const title = String(item?.title || '').trim();
          if (!vid && !title) continue;
          tracks.push({
            videoId: vid || `vibe_${tracks.length}`,
            title: title || 'Unknown Track',
            artist: String(item?.artist || 'Unknown Artist').trim(),
            durationSec: Number(item?.durationSec ?? item?.duration_sec) || 180,
            artworkUrl: sanitizeTrackArtwork(String(item?.artworkUrl ?? item?.artwork_url ?? ''), vid),
          });
        }
        return {
          title:
            typeof parsedJson?.title === 'string'
              ? parsedJson.title
              : typeof parsedJson?.name === 'string'
                ? parsedJson.name
                : undefined,
          createdAt: typeof parsedJson?.createdAt === 'string' ? parsedJson.createdAt : undefined,
          tracks,
        };
      }
    } catch {
      // Fall through to #VIBE 1 parser
    }
  }

  const lines = content.split(/\r?\n/);
  let title: string | undefined;
  let createdAt: string | undefined;
  const tracks: Track[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      if (line.toUpperCase().startsWith('#TITLE:')) {
        title = line.substring(7).trim();
      } else if (line.toUpperCase().startsWith('#CREATED:')) {
        createdAt = line.substring(9).trim();
      }
      continue;
    }

    if (line.includes('|')) {
      const parts = line.split('|').map((p) => p.trim());
      const videoId = extractVideoId(parts[0]);
      if (videoId) {
        tracks.push({
          videoId,
          title: parts[1] || 'Unknown Track',
          artist: parts[2] || 'Unknown Artist',
          durationSec: parseInt(parts[3], 10) || 180,
          artworkUrl: sanitizeTrackArtwork(parts[4] || '', videoId),
        });
      }
    } else {
      const videoId = extractVideoId(line);
      if (videoId) {
        tracks.push({
          videoId,
          title: `Track (${videoId})`,
          artist: 'Unknown Artist',
          durationSec: 180,
          artworkUrl: sanitizeTrackArtwork('', videoId),
        });
      }
    }
  }

  return { title, createdAt, tracks };
}

/**
 * Exports a playlist as .vibe JSON file (compatible with Android parseVibePlaylist).
 */
export function exportPlaylistAsVibeJson(playlist: Pick<Playlist, 'name' | 'tracks'>): void {
  const payload: VibeJsonSchema = {
    version: 1,
    title: playlist.name || 'Vibe Playlist',
    createdAt: new Date().toISOString(),
    tracks: playlist.tracks.map((t) => ({
      videoId: t.videoId,
      title: t.title,
      artist: t.artist,
      durationSec: Math.max(0, Math.round(t.durationSec || 0)),
      artworkUrl: t.artworkUrl || '',
    })),
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const safeName =
    (playlist.name || 'playlist')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .toLowerCase()
      .slice(0, 40) || 'playlist';

  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.vibe`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function readVibeFile(file: File): Promise<ParsedVibePlaylist> {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith('.vibe') && !lower.endsWith('.json')) {
    throw new Error('Please choose a .vibe playlist file');
  }
  const content = await file.text();
  const parsed = parseVibePlaylist(content);
  if (!parsed.title) {
    parsed.title = file.name.replace(/\.(vibe|json)$/i, '').trim() || 'Imported Playlist';
  }
  return parsed;
}

// ============================================================================
// Spotify / Public Playlist Link Import (ported from Android vibePlaylistService)
// ============================================================================

function decodeHtmlEntities(str: string): string {
  const el = document.createElement('textarea');
  el.innerHTML = str;
  return el.value.replace(/\u00a0/g, ' ').trim();
}

function extractEmbedTarget(input: string): { type: 'playlist' | 'album'; id: string } | null {
  const trimmed = input.trim();
  const uriMatch = trimmed.match(/spotify:(playlist|album):([a-zA-Z0-9]+)/i);
  if (uriMatch) {
    return { type: uriMatch[1].toLowerCase() as 'playlist' | 'album', id: uriMatch[2] };
  }
  const urlMatch = trimmed.match(/\/(playlist|album)\/([a-zA-Z0-9]+)/i);
  if (urlMatch) {
    return { type: urlMatch[1].toLowerCase() as 'playlist' | 'album', id: urlMatch[2] };
  }
  return null;
}

function findTrackListDeep(obj: unknown, depth = 0): unknown[] | null {
  if (!obj || typeof obj !== 'object' || depth > 8) return null;
  const record = obj as Record<string, unknown>;
  if (Array.isArray(record.trackList) && record.trackList.length > 0) {
    return record.trackList;
  }
  const tracksObj = record.tracks as Record<string, unknown> | undefined;
  if (tracksObj && Array.isArray(tracksObj.items) && tracksObj.items.length > 0) {
    return tracksObj.items;
  }
  for (const val of Object.values(record)) {
    if (val && typeof val === 'object') {
      const found = findTrackListDeep(val, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function mapEmbedEntityToPlaylist(
  parsedJson: any,
  target: { type: 'playlist' | 'album'; id: string }
): ParsedVibePlaylist | null {
  const entity = parsedJson?.props?.pageProps?.state?.data?.entity;
  const rawTrackList: any[] =
    (Array.isArray(entity?.trackList) && entity.trackList.length > 0
      ? entity.trackList
      : findTrackListDeep(parsedJson)) || [];

  if (rawTrackList.length === 0) return null;

  const title =
    typeof entity?.title === 'string' && entity.title.trim()
      ? entity.title.trim()
      : typeof entity?.name === 'string' && entity.name.trim()
        ? entity.name.trim()
        : 'Imported Playlist';

  const tracks: Track[] = [];
  for (let i = 0; i < rawTrackList.length; i++) {
    const rawItem = rawTrackList[i];
    const item = rawItem?.track && typeof rawItem.track === 'object' ? rawItem.track : rawItem;
    const trackTitle =
      typeof item?.title === 'string' && item.title.trim()
        ? item.title.trim()
        : typeof item?.name === 'string' && item.name.trim()
          ? item.name.trim()
          : '';
    if (!trackTitle) continue;

    let artist = '';
    if (typeof item?.subtitle === 'string' && item.subtitle.trim()) {
      artist = decodeHtmlEntities(item.subtitle);
    } else if (Array.isArray(item?.artists)) {
      artist = item.artists
        .map((a: any) => (typeof a?.name === 'string' ? a.name.trim() : ''))
        .filter(Boolean)
        .join(', ');
    }
    if (!artist) artist = 'Unknown Artist';

    const durationMs = Number(item?.duration ?? item?.duration_ms) || 0;
    const durationSec = durationMs > 0 ? Math.round(durationMs / 1000) : 180;

    const uriStr = typeof item?.uri === 'string' ? item.uri : '';
    const rawId =
      (uriStr.includes(':') ? uriStr.split(':').pop() || '' : '') ||
      (typeof item?.id === 'string' ? item.id : '');
    const videoId = rawId ? `sp_${rawId}` : `sp_${target.id}_${i}`;
    const itemArt = sanitizeTrackArtwork(
      typeof item?.album?.images?.[0]?.url === 'string' ? item.album.images[0].url : ''
    );

    tracks.push({
      videoId,
      title: decodeHtmlEntities(trackTitle),
      artist,
      durationSec,
      artworkUrl: itemArt,
    });
  }

  return tracks.length > 0 ? { title: decodeHtmlEntities(title), tracks } : null;
}

async function fetchHtmlViaCorsAwarePaths(targetUrl: string): Promise<string | null> {
  const candidates = [
    targetUrl,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
    `https://corsproxy.io/?${encodeURIComponent(targetUrl)}`,
  ];

  for (const url of candidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const text = await res.text();
        if (text && text.length > 100) return text;
      }
    } catch {
      // Try next path
    }
  }
  return null;
}

async function enrichTracksWithStudioArtwork(tracks: Track[]): Promise<Track[]> {
  if (tracks.length === 0) return tracks;
  const BATCH_SIZE = 5;
  const enriched = [...tracks];

  const resolveOne = async (track: Track): Promise<Track> => {
    if (track.artworkUrl && !track.artworkUrl.includes('mosaic.scdn.co')) {
      return track;
    }
    const query =
      track.artist && track.artist !== 'Unknown Artist'
        ? `${track.title} ${track.artist}`
        : track.title;
    try {
      const results = await searchTracks(query);
      const best = results.find((r) => Boolean(r.artworkUrl)) || results[0];
      if (best) {
        return {
          ...track,
          artworkUrl: sanitizeTrackArtwork(best.artworkUrl, best.videoId) || track.artworkUrl,
          durationSec: best.durationSec > 0 ? best.durationSec : track.durationSec,
        };
      }
    } catch {}
    return track;
  };

  for (let i = 0; i < enriched.length; i += BATCH_SIZE) {
    const batch = enriched.slice(i, i + BATCH_SIZE);
    const resolved = await Promise.all(batch.map(resolveOne));
    for (let j = 0; j < resolved.length; j++) {
      enriched[i + j] = resolved[j];
    }
  }
  return enriched;
}

export async function importPlaylistFromUrl(rawUrl: string): Promise<ParsedVibePlaylist> {
  const cleanedInput = (rawUrl || '').trim();
  if (!cleanedInput) {
    throw new Error('Please paste a playlist link');
  }

  const extractedUrlMatch = cleanedInput.match(/https?:\/\/[^\s]+/i);
  const targetUrl = extractedUrlMatch ? extractedUrlMatch[0] : cleanedInput;
  const target = extractEmbedTarget(targetUrl) || extractEmbedTarget(cleanedInput);

  if (!target) {
    throw new Error('Paste a valid Spotify playlist or album link (open.spotify.com/playlist/...)');
  }

  let basePlaylist: ParsedVibePlaylist | null = null;

  const embedHtml = await fetchHtmlViaCorsAwarePaths(
    `https://open.spotify.com/embed/${target.type}/${target.id}`
  );
  if (embedHtml) {
    const scriptMatch = embedHtml.match(
      /<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i
    );
    if (scriptMatch?.[1]) {
      try {
        const parsedJson = JSON.parse(scriptMatch[1]);
        basePlaylist = mapEmbedEntityToPlaylist(parsedJson, target);
      } catch {}
    }
  }

  if (!basePlaylist || basePlaylist.tracks.length === 0) {
    const pageHtml = await fetchHtmlViaCorsAwarePaths(
      `https://open.spotify.com/${target.type}/${target.id}`
    );
    if (pageHtml) {
      const titleMatch = pageHtml.match(/property=["']og:title["'][^>]*content=["']([^"']+)["']/i);
      const rawTitle = titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : 'Imported Playlist';
      const cleanTitle =
        rawTitle.replace(/^Listen to\s+/i, '').replace(/\s*\|\s*Spotify$/i, '').trim() ||
        'Imported Playlist';

      const trackIds = Array.from(
        new Set(
          Array.from(
            pageHtml.matchAll(/https?:\/\/open\.spotify\.com\/track\/([a-zA-Z0-9]+)/gi)
          ).map((m) => m[1])
        )
      ).slice(0, 30);

      if (trackIds.length > 0) {
        const hydrated: Track[] = [];
        for (let i = 0; i < trackIds.length; i += 5) {
          const chunk = trackIds.slice(i, i + 5);
          const items = await Promise.all(
            chunk.map(async (tid) => {
              try {
                const oRes = await fetch(
                  `https://open.spotify.com/oembed?url=https://open.spotify.com/track/${tid}`
                );
                if (!oRes.ok) return null;
                const oJson = await oRes.json();
                return {
                  videoId: `sp_${tid}`,
                  title: decodeHtmlEntities(String(oJson?.title || 'Unknown Track')),
                  artist: 'Spotify Track',
                  durationSec: 180,
                  artworkUrl: sanitizeTrackArtwork(oJson?.thumbnail_url || ''),
                } satisfies Track;
              } catch {
                return null;
              }
            })
          );
          for (const t of items) if (t) hydrated.push(t);
        }
        if (hydrated.length > 0) {
          basePlaylist = { title: cleanTitle, tracks: hydrated };
        }
      }
    }
  }

  if (!basePlaylist || basePlaylist.tracks.length === 0) {
    throw new Error('Could not find public tracks at this link (it may be private).');
  }

  const enriched = await enrichTracksWithStudioArtwork(basePlaylist.tracks);
  return { ...basePlaylist, tracks: enriched };
}
