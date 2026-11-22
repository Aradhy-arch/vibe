import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { PlaylistTrack, Track } from '../types';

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
 * Parses raw .vibe file contents into structured title and track list.
 */
export function parseVibePlaylist(content: string): ParsedVibePlaylist {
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
