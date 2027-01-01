import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import Constants from 'expo-constants';

function getExpoAudio(): any {
  try {
    return require('expo-audio');
  } catch {
    return null;
  }
}

export interface Subscription {
  remove: () => void;
}

export interface Track {
  videoId: string;
  title: string;
  artist: string;
  artworkUrl: string;
  durationSec: number;
  streamUrl?: string | null;
}

export interface PlaybackState {
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  currentTrack: Track | null;
  queueIndex: number;
  loopMode: boolean;
}

function sanitizeTrack(track: Track): Track {
  const safeDuration = Number(track?.durationSec);
  const rawStream =
    typeof track?.streamUrl === 'string' && track.streamUrl.length > 0
      ? track.streamUrl
      : typeof (track as any)?.localUri === 'string' && (track as any).localUri.length > 0
        ? (track as any).localUri
        : null;
  return {
    videoId: String(track?.videoId || '').trim(),
    title: String(track?.title || 'Unknown Track'),
    artist: String(track?.artist || 'Unknown Artist'),
    artworkUrl: typeof track?.artworkUrl === 'string' ? track.artworkUrl : '',
    durationSec: Number.isFinite(safeDuration) && safeDuration > 0 ? Math.round(safeDuration) : 0,
    streamUrl: rawStream,
  };
}

function sanitizePlaybackState(raw: any): PlaybackState {
  const pos = Number(raw?.positionMs);
  const dur = Number(raw?.durationMs);
  const qIdx = Number(raw?.queueIndex);
  return {
    isPlaying: Boolean(raw?.isPlaying),
    positionMs: Number.isFinite(pos) && pos >= 0 ? pos : 0,
    durationMs: Number.isFinite(dur) && dur >= 0 ? dur : 0,
    currentTrack: raw?.currentTrack && raw.currentTrack.videoId ? sanitizeTrack(raw.currentTrack) : null,
    queueIndex: Number.isFinite(qIdx) && qIdx >= 0 ? Math.floor(qIdx) : 0,
    loopMode: Boolean(raw?.loopMode),
  };
}

let VibeAudioNative: any = null;
let nativeEventEmitter: any = null;

if (Platform.OS === 'android') {
  VibeAudioNative = requireOptionalNativeModule('VibeAudio');
  if (VibeAudioNative) {
    // As of Expo SDK 52+, native modules extend EventEmitter directly
    nativeEventEmitter = VibeAudioNative;
  }
}

// Fallback audio player for Expo Go
let fallbackPlayer: any = null;
let lastStatusEmitTime = 0;
let lastPlayingState = false;
let trackEndedFired = false;

let mockState: PlaybackState = {
  isPlaying: false,
  positionMs: 0,
  durationMs: 210000,
  currentTrack: null,
  queueIndex: 0,
  loopMode: false,
};

const listeners = new Set<(state: PlaybackState) => void>();
const trackEndedListeners = new Set<(data: { videoId: string }) => void>();
export function getStreamServerUrl(): string | null {
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as any).manifest2?.extra?.expoGo?.debuggerHost ||
    '';
  if (!hostUri) {
    return null;
  }
  const host = hostUri.split(':')[0];
  const port = process.env.EXPO_PUBLIC_STREAM_PORT || 8089;
  return `http://${host}:${port}`;
}

export async function getTrendingTracks(): Promise<Track[]> {
  const serverUrl = getStreamServerUrl();
  if (!serverUrl) return [];
  try {
    const res = await fetch(`${serverUrl}/trending`);
    if (res.ok) {
      const data: Track[] = await res.json();
      if (data && data.length > 0) {
        return data.filter((t) => t.durationSec >= 60 && t.durationSec <= 600);
      }
    }
  } catch (e) {
    console.warn('Failed to fetch trending from stream server', e);
  }
  return [];
}

export async function searchTracks(query: string, smartAudioMatch: boolean = true): Promise<Track[]> {
  if (VibeAudioNative?.searchTracks) {
    try {
      const nativeResults = await VibeAudioNative.searchTracks(query, Boolean(smartAudioMatch));
      if (nativeResults && nativeResults.length > 0) {
        return nativeResults.filter((t: Track) => t.durationSec >= 60 && t.durationSec <= 600);
      }
    } catch (e) {
      console.warn('Native search error', e);
    }
  }

  const serverUrl = getStreamServerUrl();

  // 1. Query full songs via local dev stream resolver (Expo Go dev only)
  if (serverUrl) {
    try {
      const res = await fetch(`${serverUrl}/search?q=${encodeURIComponent(query)}`);
      if (res.ok) {
        const data: Track[] = await res.json();
        if (data && data.length > 0) {
          return data.filter((t) => t.durationSec >= 60 && t.durationSec <= 600);
        }
      }
    } catch (e) {
      console.warn('Stream server search unreachable, falling back', e);
    }
  }

  // 2. Secondary fallback directly to iTunes Music (no localhost streamUrl when in standalone APK!)
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=25`
    );
    if (res.ok) {
      const data = await res.json();
      if (data.results && data.results.length > 0) {
        return data.results
          .map((item: any) => {
            const sec = Math.round((item.trackTimeMillis || 180000) / 1000);
            let art = item.artworkUrl100
              ? item.artworkUrl100.replace('100x100bb', '600x600bb')
              : '';
            if (art.startsWith('//')) art = `https:${art}`;

            return {
              videoId: `itunes_${item.trackId}`,
              title: item.trackName || 'Unknown Title',
              artist: item.artistName || 'Unknown Artist',
              artworkUrl: art,
              durationSec: sec,
              streamUrl: serverUrl
                ? `${serverUrl}/stream?q=${encodeURIComponent(`${item.artistName} - ${item.trackName}`)}`
                : undefined,
            };
          })
          .filter((t: Track) => t.durationSec >= 60 && t.durationSec <= 600);
      }
    }
  } catch (e) {
    console.warn('Secondary fallback failed', e);
  }

  return [];
}

export async function resolveAudioStream(videoId: string, query?: string): Promise<string | null> {
  if (VibeAudioNative?.resolveAudioStream) {
    try {
      return await VibeAudioNative.resolveAudioStream(videoId, query || '');
    } catch (e) {
      console.warn('Native resolveAudioStream failed', e);
      return null;
    }
  }

  const serverUrl = getStreamServerUrl();
  if (!serverUrl) {
    return null;
  }

  const qParam = query ? `&q=${encodeURIComponent(query)}` : '';
  return `${serverUrl}/stream?v=${encodeURIComponent(videoId)}${qParam}`;
}

export async function getStreamHeaders(url: string): Promise<Record<string, string>> {
  if (VibeAudioNative?.getStreamHeaders) {
    try {
      return VibeAudioNative.getStreamHeaders(url) || {};
    } catch (e) {
      console.warn('Native getStreamHeaders failed', e);
    }
  }
  return {};
}

export async function downloadAudio(
  videoId: string,
  query: string,
  destPath: string
): Promise<boolean> {
  if (VibeAudioNative?.downloadAudio) {
    try {
      return Boolean(await VibeAudioNative.downloadAudio(String(videoId || ''), String(query || ''), String(destPath || '')));
    } catch (e) {
      console.warn('Native downloadAudio failed', e);
    }
  }
  return false;
}

export function hasNativeDownloader(): boolean {
  return Boolean(VibeAudioNative?.downloadAudio);
}

export async function getRelatedTracks(videoId: string): Promise<Track[]> {
  if (VibeAudioNative?.getRelatedTracks) {
    try {
      const results = await VibeAudioNative.getRelatedTracks(videoId);
      if (results && results.length > 0) {
        return results.filter((t: Track) => t.durationSec >= 60 && t.durationSec <= 600);
      }
    } catch (e) {
      console.warn('Native getRelatedTracks error, returning fresh discoveries', e);
    }
  }

  const trending = await getTrendingTracks();
  if (trending.length > 0) return trending;

  const serverUrl = getStreamServerUrl();
  return [
    {
      videoId: 'OZRYzH0Q0pU',
      title: 'Show Me How',
      artist: 'Men I Trust',
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/cf/57/39/cf5739e6-332a-e64c-bed0-b763893c0517/artwork.jpg/600x600bb.jpg',
      durationSec: 215,
      streamUrl: serverUrl ? `${serverUrl}/stream?v=OZRYzH0Q0pU` : undefined,
    },
  ];
}

export async function playTrack(track: Track): Promise<void> {
  if (!track || !track.videoId) return;
  const cleanTrack = sanitizeTrack(track);

  if (VibeAudioNative?.playTrack) {
    try {
      VibeAudioNative.playTrack(cleanTrack);
    } catch (e) {
      console.warn('Native playTrack error', e);
    }
  } else {
    const expoAudio = getExpoAudio();
    if (!expoAudio) {
      throw new Error('Native audio module unavailable and expo-audio fallback could not be loaded');
    }

    // Ensure device audio mode is configured for playback (even in silent mode)
    try {
      await expoAudio.setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: true,
      });
    } catch {}

    // Play full audio stream in Expo Go via expo-audio
    const serverUrl = getStreamServerUrl();
    const url =
      cleanTrack.streamUrl && cleanTrack.streamUrl.startsWith('http')
        ? cleanTrack.streamUrl
        : serverUrl
          ? `${serverUrl}/stream?q=${encodeURIComponent(`${cleanTrack.artist} - ${cleanTrack.title}`)}&v=${encodeURIComponent(cleanTrack.videoId)}`
          : '';

    if (!url) {
      throw new Error('Native audio module unavailable and no dev stream server configured');
    }

    // Reset track ended guard for new track
    trackEndedFired = false;

    try {
      if (!fallbackPlayer) {
        fallbackPlayer = expoAudio.createAudioPlayer(url);
        fallbackPlayer.addListener('playbackStatusUpdate', (status: any) => {
          const now = Date.now();
          const isPlaying = !!status.playing;
          const posMs = Math.round((status.currentTime || 0) * 1000);
          const durMs = Math.round((status.duration || 0) * 1000) || mockState.durationMs;

          // Single-fire auto track completion detection
          if (status.didJustFinish && !trackEndedFired) {
            trackEndedFired = true;
            if (!mockState.loopMode) {
              trackEndedListeners.forEach((cb) => cb({ videoId: mockState.currentTrack?.videoId || '' }));
            }
          }

          if (isPlaying !== lastPlayingState || now - lastStatusEmitTime >= 800) {
            lastStatusEmitTime = now;
            lastPlayingState = isPlaying;
            mockState = {
              ...mockState,
              isPlaying,
              positionMs: posMs,
              durationMs: durMs,
            };
            listeners.forEach((cb) => cb(mockState));
          }
        });
      } else {
        fallbackPlayer.replace(url);
      }
      fallbackPlayer.play();
    } catch (e) {
      console.warn('Expo Go AudioPlayer play error', e);
    }

    mockState = {
      ...mockState,
      isPlaying: true,
      currentTrack: cleanTrack,
      positionMs: 0,
      durationMs: cleanTrack.durationSec * 1000,
    };
    listeners.forEach((cb) => cb(mockState));
  }
}

export async function setQueue(tracks: Track[], startIndex: number = 0): Promise<void> {
  const validTracks = (Array.isArray(tracks) ? tracks : [])
    .filter((t) => Boolean(t && t.videoId))
    .map(sanitizeTrack);
  if (validTracks.length === 0) return;

  const safeStartIndex = Math.max(0, Math.min(Math.floor(Number(startIndex) || 0), validTracks.length - 1));

  if (VibeAudioNative?.setQueue) {
    try {
      VibeAudioNative.setQueue(validTracks, safeStartIndex);
    } catch (e) {
      console.warn('Native setQueue error', e);
    }
  } else {
    const cur = validTracks[safeStartIndex] || null;
    if (cur) {
      await playTrack(cur);
    }
  }
}

export async function play(): Promise<void> {
  if (VibeAudioNative?.play) {
    try {
      VibeAudioNative.play();
    } catch (e) {
      console.warn('Native play error', e);
    }
  } else {
    fallbackPlayer?.play();
    mockState = { ...mockState, isPlaying: true };
    listeners.forEach((cb) => cb(mockState));
  }
}

export async function pause(): Promise<void> {
  if (VibeAudioNative?.pause) {
    try {
      VibeAudioNative.pause();
    } catch (e) {
      console.warn('Native pause error', e);
    }
  } else {
    fallbackPlayer?.pause();
    mockState = { ...mockState, isPlaying: false };
    listeners.forEach((cb) => cb(mockState));
  }
}

export async function seekTo(positionMs: number): Promise<void> {
  const safePos = Number.isFinite(Number(positionMs)) ? Math.max(0, Math.round(Number(positionMs))) : 0;
  if (VibeAudioNative?.seekTo) {
    try {
      VibeAudioNative.seekTo(safePos);
    } catch (e) {
      console.warn('Native seekTo error', e);
    }
  } else {
    if (fallbackPlayer) {
      try {
        await fallbackPlayer.seekTo(safePos / 1000);
      } catch (e) {
        console.warn('Seek error', e);
      }
    }
    mockState = { ...mockState, positionMs: safePos };
    listeners.forEach((cb) => cb(mockState));
  }
}

export async function skipNext(): Promise<void> {
  if (VibeAudioNative?.skipNext) {
    try {
      VibeAudioNative.skipNext();
    } catch (e) {
      console.warn('Native skipNext error', e);
    }
  } else {
    trackEndedListeners.forEach((cb) => cb({ videoId: mockState.currentTrack?.videoId || '' }));
  }
}

export async function skipPrevious(): Promise<void> {
  if (VibeAudioNative?.skipPrevious) {
    try {
      VibeAudioNative.skipPrevious();
    } catch (e) {
      console.warn('Native skipPrevious error', e);
    }
  }
}

export async function setLoopMode(enabled: boolean): Promise<void> {
  if (VibeAudioNative?.setLoopMode) {
    try {
      VibeAudioNative.setLoopMode(Boolean(enabled));
    } catch (e) {
      console.warn('Native setLoopMode error', e);
    }
  } else {
    if (fallbackPlayer) {
      fallbackPlayer.loop = Boolean(enabled);
    }
    mockState = { ...mockState, loopMode: Boolean(enabled) };
    listeners.forEach((cb) => cb(mockState));
  }
}

export async function setNextTrack(track: Track): Promise<void> {
  if (!track || !track.videoId) return;
  if (VibeAudioNative?.setNextTrack) {
    try {
      VibeAudioNative.setNextTrack(sanitizeTrack(track));
    } catch (e) {
      console.warn('Native setNextTrack error', e);
    }
  }
}

export async function updateUpcomingQueue(upcomingTracks: Track[]): Promise<void> {
  const sanitized = (upcomingTracks || []).filter((t) => Boolean(t && t.videoId)).map(sanitizeTrack);
  if (VibeAudioNative?.updateUpcomingQueue) {
    try {
      VibeAudioNative.updateUpcomingQueue(sanitized);
    } catch (e) {
      console.warn('Native updateUpcomingQueue error', e);
    }
  }
}

export async function setKeepPlayingOnClose(enabled: boolean): Promise<void> {
  if (VibeAudioNative?.setKeepPlayingOnClose) {
    try {
      VibeAudioNative.setKeepPlayingOnClose(Boolean(enabled));
    } catch (e) {
      console.warn('Native setKeepPlayingOnClose error', e);
    }
  }
}

export async function setRecommendedTrack(track: Track): Promise<void> {
  if (!track || !track.videoId) return;
  if (VibeAudioNative?.setRecommendedTrack) {
    try {
      VibeAudioNative.setRecommendedTrack(sanitizeTrack(track));
    } catch (e) {
      console.warn('Native setRecommendedTrack error', e);
    }
  }
}

export async function getPlaybackState(): Promise<PlaybackState> {
  if (VibeAudioNative?.getPlaybackState) {
    try {
      const raw = await VibeAudioNative.getPlaybackState();
      return sanitizePlaybackState(raw);
    } catch (e) {
      console.warn('Native getPlaybackState error', e);
    }
  }
  return mockState;
}

export function addPlaybackStateListener(listener: (state: PlaybackState) => void): Subscription {
  if (nativeEventEmitter) {
    return nativeEventEmitter.addListener('onPlaybackStateChanged', (raw: any) => {
      listener(sanitizePlaybackState(raw));
    });
  }
  listeners.add(listener);
  return {
    remove: () => {
      listeners.delete(listener);
    },
  };
}

export function addTrackEndedListener(listener: (data: { videoId: string }) => void): Subscription {
  if (nativeEventEmitter) {
    return nativeEventEmitter.addListener('onTrackEnded', listener);
  }
  trackEndedListeners.add(listener);
  return {
    remove: () => {
      trackEndedListeners.delete(listener);
    },
  };
}

export function addPlaybackErrorListener(listener: (data: { message: string }) => void): Subscription {
  if (nativeEventEmitter) {
    return nativeEventEmitter.addListener('onPlaybackError', listener);
  }
  return {
    remove: () => {},
  };
}

export async function readContentUriText(uri: string): Promise<string | null> {
  if (VibeAudioNative?.readContentUriText) {
    try {
      return await VibeAudioNative.readContentUriText(uri);
    } catch (e) {
      console.warn('Native readContentUriText error', e);
    }
  }
  try {
    const FileSystem = require('expo-file-system/legacy');
    return await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.UTF8,
    });
  } catch {
    return null;
  }
}

export interface IncomingVibeResolution {
  fileName: string;
  content: string | null;
  isValidVibeFile: boolean;
  uri?: string;
}

export function addTrackTransitionListener(
  listener: (data: { track: Track; queueIndex: number }) => void
): Subscription {
  if (nativeEventEmitter) {
    return nativeEventEmitter.addListener('onTrackTransition', (raw: any) => {
      if (raw?.track && raw.track.videoId) {
        listener({
          track: sanitizeTrack(raw.track),
          queueIndex: Number.isFinite(Number(raw.queueIndex)) ? Number(raw.queueIndex) : 0,
        });
      }
    });
  }
  return {
    remove: () => {},
  };
}

export function addIncomingShareListener(
  listener: (data: IncomingVibeResolution) => void
): Subscription {
  if (nativeEventEmitter) {
    return nativeEventEmitter.addListener('onIncomingVibeShare', (raw: any) => {
      if (raw && typeof raw === 'object') {
        listener({
          fileName: String(raw.fileName || ''),
          content: typeof raw.content === 'string' ? raw.content : null,
          isValidVibeFile: Boolean(raw.isValidVibeFile),
          uri: typeof raw.uri === 'string' ? raw.uri : undefined,
        });
      }
    });
  }
  return {
    remove: () => {},
  };
}

export async function resolveIncomingUri(uri: string): Promise<IncomingVibeResolution | null> {
  if (!uri) return null;
  if (VibeAudioNative?.resolveIncomingUri) {
    try {
      const raw = await VibeAudioNative.resolveIncomingUri(uri);
      if (raw && typeof raw === 'object') {
        return {
          fileName: String(raw.fileName || ''),
          content: typeof raw.content === 'string' ? raw.content : null,
          isValidVibeFile: Boolean(raw.isValidVibeFile),
          uri: typeof raw.uri === 'string' ? raw.uri : uri,
        };
      }
    } catch (e) {
      console.warn('Native resolveIncomingUri error', e);
    }
  }
  const content = await readContentUriText(uri);
  const cleanName = uri.split('?')[0].split('/').pop() || '';
  const trimmed = (content || '').trim();
  const isValidVibeFile =
    cleanName.toLowerCase().endsWith('.vibe') ||
    trimmed.toUpperCase().startsWith('#VIBE') ||
    (trimmed.startsWith('{') && trimmed.includes('"tracks"'));
  return {
    fileName: cleanName,
    content,
    isValidVibeFile,
    uri,
  };
}

export async function consumePendingShareIntent(): Promise<IncomingVibeResolution | null> {
  if (VibeAudioNative?.consumePendingShareIntent) {
    try {
      const raw = await VibeAudioNative.consumePendingShareIntent();
      if (raw && typeof raw === 'object') {
        return {
          fileName: String(raw.fileName || ''),
          content: typeof raw.content === 'string' ? raw.content : null,
          isValidVibeFile: Boolean(raw.isValidVibeFile),
          uri: typeof raw.uri === 'string' ? raw.uri : undefined,
        };
      }
    } catch (e) {
      console.warn('Native consumePendingShareIntent error', e);
    }
  }
  return null;
}

export function getPendingSharedVibeContent(): Promise<string | null> {
  if (VibeAudioNative?.getPendingSharedVibeContent) {
    try {
      return VibeAudioNative.getPendingSharedVibeContent();
    } catch (e) {
      console.warn('Native getPendingSharedVibeContent error', e);
    }
  }
  return Promise.resolve(null);
}

export interface DownloadProgressEvent {
  videoId: string;
  status: 'queued' | 'downloading' | 'done' | 'failed';
  error?: string | null;
}

export function enqueueBackgroundDownload(videoId: string, query: string, destPath: string): void {
  if (VibeAudioNative?.enqueueBackgroundDownload) {
    try {
      VibeAudioNative.enqueueBackgroundDownload(videoId, query, destPath);
    } catch (e) {
      console.warn('Native enqueueBackgroundDownload error', e);
    }
  }
}

export function cancelBackgroundDownload(videoId: string): void {
  if (VibeAudioNative?.cancelBackgroundDownload) {
    try {
      VibeAudioNative.cancelBackgroundDownload(videoId);
    } catch (e) {
      console.warn('Native cancelBackgroundDownload error', e);
    }
  }
}

export function cancelAllBackgroundDownloads(): void {
  if (VibeAudioNative?.cancelAllBackgroundDownloads) {
    try {
      VibeAudioNative.cancelAllBackgroundDownloads();
    } catch (e) {
      console.warn('Native cancelAllBackgroundDownloads error', e);
    }
  }
}

export function addDownloadProgressListener(
  listener: (event: DownloadProgressEvent) => void
): Subscription {
  if (nativeEventEmitter) {
    return nativeEventEmitter.addListener('onDownloadProgress', (raw: any) => {
      if (raw && raw.videoId) {
        listener({
          videoId: String(raw.videoId),
          status: raw.status || 'queued',
          error: raw.error ?? null,
        });
      }
    });
  }
  return { remove: () => {} };
}

export type ApkInstallResult = 'launched' | 'permission_required' | 'unsupported' | 'failed';

export function getNativeAppVersion(): string | null {
  if (Platform.OS !== 'android' || typeof VibeAudioNative?.getAppVersion !== 'function') {
    return null;
  }
  try {
    const v = VibeAudioNative.getAppVersion();
    return typeof v === 'string' && v.trim().length > 0 ? v.trim() : null;
  } catch {
    return null;
  }
}

export function hasNativeApkInstaller(): boolean {
  return Platform.OS === 'android' && typeof VibeAudioNative?.installApk === 'function';
}

export async function installApk(filePath: string): Promise<ApkInstallResult> {
  if (Platform.OS !== 'android' || typeof VibeAudioNative?.installApk !== 'function') {
    return 'unsupported';
  }
  try {
    const res = await VibeAudioNative.installApk(String(filePath || ''));
    if (res === 'launched' || res === 'permission_required' || res === 'failed') {
      return res;
    }
    return 'failed';
  } catch (e) {
    console.warn('Native installApk failed', e);
    return 'failed';
  }
}
