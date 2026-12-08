import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import * as VibeAudio from '../../modules/vibe-audio';
import { addTrackToPlaylist, createPlaylist } from '../db/database';
import { Playlist, Track } from '../types';

export interface ParsedVibePlaylist {
  title?: string;
  createdAt?: string;
  tracks: Track[];
}

/**
 * Serializes playlist metadata and tracks into plain UTF-8 .vibe format.
 */
export function serializeVibePlaylist(
  playlistName: string,
  tracks: { videoId: string; title: string; artist: string; durationSec: number; artworkUrl?: string | null }[]
): string {
  const sanitizedTitle = (playlistName || 'Vibe Playlist').replace(/\|/g, '-').trim();
  const created = new Date().toISOString();
  const lines: string[] = [
    '#VIBE 1',
    `#TITLE: ${sanitizedTitle}`,
    `#CREATED: ${created}`,
  ];

  for (const t of tracks) {
    const cleanTitle = (t.title || 'Unknown Title').replace(/\|/g, '-').trim();
    const cleanArtist = (t.artist || 'Unknown Artist').replace(/\|/g, '-').trim();
    const duration = Math.max(t.durationSec || 0, 0);
    const art = (t.artworkUrl || '').trim();
    lines.push(`${t.videoId} | ${cleanTitle} | ${cleanArtist} | ${duration} | ${art}`);
  }

  return lines.join('\n') + '\n';
}

/**
 * Extracts 11-character YouTube videoId from a URL or raw ID string.
 */
function extractVideoId(str: string): string | null {
  const clean = str.trim();
  if (clean.includes('v=')) {
    const after = clean.substring(clean.indexOf('v=') + 2);
    const id = after.substring(0, 11);
    if (id.length === 11) return id;
  }
  if (clean.includes('youtu.be/')) {
    const after = clean.substring(clean.indexOf('youtu.be/') + 9);
    const id = after.substring(0, 11);
    if (id.length === 11) return id;
  }
  if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) {
    return clean;
  }
  if (clean.length > 0 && !clean.includes(' ')) {
    return clean;
  }
  return null;
}

/**
 * Parses raw .vibe file contents (either #VIBE text format or JSON schema) into structured title and track list.
 */
export function parseVibePlaylist(content: string): ParsedVibePlaylist {
  const trimmed = (content || '').trim();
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
            artworkUrl: sanitizeTrackArtwork(
              String(item?.artworkUrl ?? item?.artwork_url ?? ''),
              vid
            ),
          });
        }
        return {
          title: typeof parsedJson?.title === 'string'
            ? parsedJson.title
            : typeof parsedJson?.name === 'string'
              ? parsedJson.name
              : undefined,
          tracks,
        };
      }
    } catch {
      // Fall through to line-based #VIBE parser
    }
  }

  const lines = content.split(/\r?\n/);
  let title: string | undefined = undefined;
  let createdAt: string | undefined = undefined;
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
        const trackTitle = parts[1] || 'Unknown Track';
        const artist = parts[2] || 'Unknown Artist';
        const durationSec = parseInt(parts[3], 10) || 180;
        const artworkUrl = parts[4] || '';
        tracks.push({
          videoId,
          title: trackTitle,
          artist,
          durationSec,
          artworkUrl,
        });
      }
    } else {
      // Single-column fallback (bare videoId or YouTube URL)
      const videoId = extractVideoId(line);
      if (videoId) {
        tracks.push({
          videoId,
          title: `Track (${videoId})`,
          artist: 'Unknown Artist',
          durationSec: 180,
          artworkUrl: '',
        });
      }
    }
  }

  return { title, createdAt, tracks };
}

/**
 * Exports a playlist to a .vibe file in cacheDirectory and triggers sharing.
 */
export async function exportPlaylistAsVibe(
  playlistName: string,
  tracks: { videoId: string; title: string; artist: string; durationSec: number; artworkUrl?: string | null }[]
): Promise<void> {
  const content = serializeVibePlaylist(playlistName, tracks);
  const sanitizedFileName = playlistName
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .toLowerCase()
    .slice(0, 32) || 'playlist';

  const fileUri = `${FileSystem.cacheDirectory}${sanitizedFileName}.vibe`;

  await FileSystem.writeAsStringAsync(fileUri, content, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) {
    throw new Error('Sharing is not supported on this device');
  }

  await Sharing.shareAsync(fileUri, {
    mimeType: 'text/plain',
    dialogTitle: `Export "${playlistName}" as .vibe`,
    UTI: 'public.plain-text',
  });
}

/**
 * Prompts user to pick a .vibe document file and returns parsed tracks.
 */
export async function pickAndParseVibePlaylist(): Promise<ParsedVibePlaylist | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: '*/*',
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  const name = asset.name || '';

  if (!name.toLowerCase().endsWith('.vibe')) {
    throw new Error('Please select a valid .vibe playlist file (must end with .vibe)');
  }

  const content = await FileSystem.readAsStringAsync(asset.uri, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  return parseVibePlaylist(content);
}

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/\u00a0/g, ' ')
    .trim();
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

function findTrackListDeep(obj: unknown, depth: number = 0): any[] | null {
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

function isMosaicUrl(url: string | null | undefined): boolean {
  return typeof url === 'string' && url.toLowerCase().includes('mosaic.scdn.co');
}

function sanitizeTrackArtwork(url: string | null | undefined, videoId?: string): string {
  const clean = typeof url === 'string' ? url.trim() : '';
  if (clean && !isMosaicUrl(clean)) {
    return clean;
  }
  if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  }
  return '';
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

async function fetchSingleTrackViaEmbedOrOembed(
  trackId: string,
  fallbackCover: string
): Promise<Track | null> {
  try {
    const res = await fetch(`https://open.spotify.com/embed/track/${trackId}`, {
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    if (res.ok) {
      const html = await res.text();
      const match = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
      if (match?.[1]) {
        const json = JSON.parse(match[1]);
        const ent = json?.props?.pageProps?.state?.data?.entity;
        const title = (ent?.title || ent?.name || '').trim();
        if (title) {
          const artists = Array.isArray(ent?.artists)
            ? ent.artists.map((a: any) => a?.name).filter(Boolean).join(', ')
            : '';
          const artist = artists || (typeof ent?.subtitle === 'string' ? ent.subtitle : '') || 'Unknown Artist';
          const durMs = Number(ent?.duration) || 0;
          const art = ent?.coverArt?.sources?.[0]?.url || fallbackCover;
          return {
            videoId: `sp_${trackId}`,
            title: decodeHtmlEntities(title),
            artist: decodeHtmlEntities(artist),
            durationSec: durMs > 0 ? Math.round(durMs / 1000) : 180,
            artworkUrl: art,
          };
        }
      }
    }
  } catch {
    // Fall through to oEmbed
  }

  try {
    const oRes = await fetch(
      `https://open.spotify.com/oembed?url=https://open.spotify.com/track/${trackId}`
    );
    if (oRes.ok) {
      const oJson = await oRes.json();
      if (typeof oJson?.title === 'string' && oJson.title.trim()) {
        return {
          videoId: `sp_${trackId}`,
          title: decodeHtmlEntities(oJson.title),
          artist: 'Unknown Artist',
          durationSec: 180,
          artworkUrl: typeof oJson?.thumbnail_url === 'string' ? oJson.thumbnail_url : fallbackCover,
        };
      }
    }
  } catch {
    // Ignore single track failure
  }
  return null;
}

async function importViaWebPageFallback(
  target: { type: 'playlist' | 'album'; id: string }
): Promise<ParsedVibePlaylist | null> {
  const pageUrl = `https://open.spotify.com/${target.type}/${target.id}`;
  const res = await fetch(pageUrl, {
    headers: {
      'User-Agent': 'WhatsApp/2.23.20.0',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
  });
  if (!res.ok) return null;

  const html = await res.text();
  const titleMatch =
    html.match(/property=["']og:title["'][^>]*content=["']([^"']+)["']/i) ||
    html.match(/content=["']([^"']+)["'][^>]*property=["']og:title["']/i);
  const rawTitle = titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : 'Imported Playlist';
  const cleanTitle = rawTitle.replace(/^Listen to\s+/i, '').replace(/\s*\|\s*Spotify$/i, '').trim() || 'Imported Playlist';

  const fallbackCover = '';

  // 1. Parse SSR track rows if present (data-encore-id="listRow")
  const tracks: Track[] = [];
  const seenIds = new Set<string>();
  const rowChunks = html.split(/data-encore-id=["']listRow["']/i);

  for (let i = 1; i < rowChunks.length; i++) {
    const chunk = rowChunks[i].slice(0, 3500);
    const idMatch =
      chunk.match(/spotify:track:([a-zA-Z0-9]+)/i) ||
      chunk.match(/href=["']\/track\/([a-zA-Z0-9]+)["']/i);
    const trackId = idMatch?.[1];
    if (!trackId || seenIds.has(trackId)) continue;

    const ariaMatch = chunk.match(/aria-label=["']([^"']+)["']/i);
    const spanMatch = chunk.match(/data-encore-id=["']listRowTitle["'][^>]*>[\s\S]*?<span[^>]*>([^<]+)<\/span>/i);
    const rawTrackTitle = spanMatch?.[1] || ariaMatch?.[1] || '';
    const trackTitle = decodeHtmlEntities(rawTrackTitle);
    if (!trackTitle) continue;

    const artistMatches = Array.from(
      chunk.matchAll(/href=["']\/artist\/[^"']+["'][^>]*>([^<]+)<\/a>/gi)
    ).map((m) => decodeHtmlEntities(m[1]));
    const artist = artistMatches.length > 0 ? Array.from(new Set(artistMatches)).join(', ') : 'Unknown Artist';

    const artMatch = chunk.match(/<img[^>]+src=["'](https:\/\/[^"']+)["']/i);
    seenIds.add(trackId);
    tracks.push({
      videoId: `sp_${trackId}`,
      title: trackTitle,
      artist,
      durationSec: 180,
      artworkUrl: artMatch?.[1] || fallbackCover,
    });
  }

  if (tracks.length > 0) {
    return { title: cleanTitle, tracks };
  }

  // 2. Fallback: extract <meta name="music:song" ...> or /track/<id> links and hydrate
  const metaSongMatches = Array.from(
    html.matchAll(/content=["']https?:\/\/open\.spotify\.com\/track\/([a-zA-Z0-9]+)["']/gi)
  ).map((m) => m[1]);
  const linkMatches =
    metaSongMatches.length > 0
      ? metaSongMatches
      : Array.from(html.matchAll(/\/track\/([a-zA-Z0-9]{15,30})/g)).map((m) => m[1]);

  const uniqueTrackIds = Array.from(new Set(linkMatches)).slice(0, 50);
  if (uniqueTrackIds.length === 0) return null;

  const hydrated: Track[] = [];
  for (let i = 0; i < uniqueTrackIds.length; i += 6) {
    const batch = uniqueTrackIds.slice(i, i + 6);
    const resolved = await Promise.all(
      batch.map((tid) => fetchSingleTrackViaEmbedOrOembed(tid, fallbackCover))
    );
    for (const t of resolved) {
      if (t) hydrated.push(t);
    }
  }

  return hydrated.length > 0 ? { title: cleanTitle, tracks: hydrated } : null;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

/**
 * Resolves each imported track against YouTube Music (via VibeAudio.searchTracks)
 * in concurrent batches to fetch original per-song cover art and instant playback IDs.
 */
async function enrichTracksWithYouTubeArtwork(tracks: Track[]): Promise<Track[]> {
  if (tracks.length === 0) return tracks;

  const BATCH_SIZE = 6;
  const enriched = [...tracks];
  const seenVideoIds = new Set<string>();

  const resolveOne = async (track: Track): Promise<Track> => {
    const query =
      track.artist && track.artist !== 'Unknown Artist'
        ? `${track.title} ${track.artist}`
        : track.title;

    try {
      const results = await withTimeout(
        VibeAudio.searchTracks(query, true),
        4500,
        [] as Track[]
      );
      const best = results.find(
        (r) =>
          Boolean(r?.videoId) &&
          Boolean(r?.artworkUrl && r.artworkUrl.trim().length > 0)
      ) || results[0];

      if (best && best.videoId) {
        const resolvedId = seenVideoIds.has(best.videoId)
          ? track.videoId
          : best.videoId;
        seenVideoIds.add(resolvedId);
        return {
          ...track,
          videoId: resolvedId,
          artworkUrl: sanitizeTrackArtwork(best.artworkUrl, resolvedId) || track.artworkUrl,
          durationSec:
            best.durationSec && best.durationSec > 0
              ? best.durationSec
              : track.durationSec,
        };
      }
    } catch {
      // Fallback below
    }

    if (track.videoId.startsWith('sp_')) {
      const spId = track.videoId.slice(3);
      if (/^[a-zA-Z0-9]{15,30}$/.test(spId)) {
        const single = await withTimeout(
          fetchSingleTrackViaEmbedOrOembed(spId, ''),
          3500,
          null
        );
        const safeSingleArt = sanitizeTrackArtwork(single?.artworkUrl);
        if (safeSingleArt) {
          return { ...track, artworkUrl: safeSingleArt };
        }
      }
    }

    return {
      ...track,
      artworkUrl: sanitizeTrackArtwork(track.artworkUrl, track.videoId),
    };
  };

  for (let i = 0; i < enriched.length; i += BATCH_SIZE) {
    const batch = enriched.slice(i, i + BATCH_SIZE);
    const resolvedBatch = await Promise.all(batch.map(resolveOne));
    for (let j = 0; j < resolvedBatch.length; j++) {
      enriched[i + j] = resolvedBatch[j];
    }
  }

  return enriched;
}

/**
 * Imports tracks and metadata from a public playlist or album link without requiring login or API keys.
 */
export async function importPlaylistFromUrl(rawUrl: string): Promise<ParsedVibePlaylist> {
  const cleanedInput = (rawUrl || '').trim();
  if (!cleanedInput) {
    throw new Error('Please paste a playlist link');
  }

  // Extract embedded URL if the user pasted Spotify's "Share" message text along with the link
  const extractedUrlMatch = cleanedInput.match(/https?:\/\/[^\s]+/i);
  let targetUrl = extractedUrlMatch ? extractedUrlMatch[0] : cleanedInput;
  let target = extractEmbedTarget(targetUrl) || extractEmbedTarget(cleanedInput);

  // Follow redirects for short links (e.g. spotify.link/..., spoti.fi/...)
  if (!target && /^https?:\/\//i.test(targetUrl)) {
    try {
      const redirectRes = await fetch(targetUrl, {
        redirect: 'follow',
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
      });
      if (redirectRes.url) {
        targetUrl = redirectRes.url;
        target = extractEmbedTarget(targetUrl);
      }
      if (!target) {
        const redirectHtml = await redirectRes.text();
        target = extractEmbedTarget(redirectHtml);
      }
    } catch {
      // Handled below if target remains null
    }
  }

  if (!target) {
    throw new Error('Unsupported or invalid playlist link');
  }

  let basePlaylist: ParsedVibePlaylist | null = null;

  // Strategy 1: Embed endpoint (__NEXT_DATA__)
  try {
    const embedUrl = `https://open.spotify.com/embed/${target.type}/${target.id}`;
    const res = await fetch(embedUrl, {
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });

    if (res.ok) {
      const html = await res.text();
      const scriptMatch = html.match(
        /<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i
      );
      if (scriptMatch?.[1]) {
        const parsedJson = JSON.parse(scriptMatch[1]);
        const mapped = mapEmbedEntityToPlaylist(parsedJson, target);
        if (mapped && mapped.tracks.length > 0) {
          basePlaylist = mapped;
        }
      }
    }
  } catch {
    // Fall through to Strategy 2
  }

  // Strategy 2: Web Page SSR rows + OpenGraph music:song hydration
  if (!basePlaylist) {
    basePlaylist = await importViaWebPageFallback(target).catch(() => null);
  }

  if (!basePlaylist || basePlaylist.tracks.length === 0) {
    throw new Error('Could not find public tracks at this link (it may be private).');
  }

  const enrichedTracks = await enrichTracksWithYouTubeArtwork(basePlaylist.tracks);
  return {
    ...basePlaylist,
    tracks: enrichedTracks,
  };
}

/**
 * Parses raw .vibe text content, creates a playlist (or reuses title), and inserts deduplicated tracks.
 */
export async function importVibeTextContent(
  content: string,
  requireVibeHeader: boolean = true
): Promise<{ playlist: Playlist; addedCount: number } | null> {
  const trimmed = (content || '').trim();
  if (!trimmed) return null;
  if (requireVibeHeader && !trimmed.toUpperCase().startsWith('#VIBE')) {
    return null;
  }

  const parsed = parseVibePlaylist(trimmed);
  if (!parsed.tracks || parsed.tracks.length === 0) {
    return null;
  }

  const playlistName = parsed.title?.trim() || 'Imported .vibe Playlist';
  const playlist = await createPlaylist(playlistName);

  let addedCount = 0;
  for (const track of parsed.tracks) {
    const inserted = await addTrackToPlaylist(playlist.id, track);
    if (inserted) addedCount++;
  }

  return { playlist, addedCount };
}

export async function importResolvedVibePayload(
  payload: VibeAudio.IncomingVibeResolution | null | undefined
): Promise<{ playlist: Playlist; addedCount: number } | null> {
  if (!payload || !payload.isValidVibeFile || !payload.content) {
    return null;
  }

  const parsed = parseVibePlaylist(payload.content);
  if (!parsed.tracks || parsed.tracks.length === 0) {
    return null;
  }

  const fallbackName = payload.fileName
    ? payload.fileName.replace(/\.vibe$/i, '').trim()
    : '';
  const playlistName = parsed.title?.trim() || fallbackName || 'Imported .vibe Playlist';
  const playlist = await createPlaylist(playlistName);

  let addedCount = 0;
  for (const track of parsed.tracks) {
    const inserted = await addTrackToPlaylist(playlist.id, track);
    if (inserted) addedCount++;
  }

  return { playlist, addedCount };
}

/**
 * Handles cold/warm incoming content:// or file:// URIs from Android "Open with Vibe" / Share Sheet.
 * Explicitly ignores OAuth (vibe://auth-callback) and Expo Go (exp://) URLs.
 */
export async function importVibeFromIncomingUri(
  rawUrl: string | null | undefined
): Promise<{ playlist: Playlist; addedCount: number } | null> {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const lower = rawUrl.toLowerCase();

  // Ignore OAuth deep links, Expo Go URLs, and web links
  if (
    lower.startsWith('vibe://') ||
    lower.startsWith('exp://') ||
    lower.startsWith('http://') ||
    lower.startsWith('https://')
  ) {
    return null;
  }

  if (!lower.startsWith('content://') && !lower.startsWith('file://')) {
    return null;
  }

  const resolved = await VibeAudio.resolveIncomingUri(rawUrl);
  return importResolvedVibePayload(resolved);
}
