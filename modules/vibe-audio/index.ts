import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, AudioPlayer } from 'expo-audio';
import Constants from 'expo-constants';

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
let fallbackPlayer: AudioPlayer | null = null;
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
  if (VibeAudioNative?.playTrack) {
    VibeAudioNative.playTrack(track);
  } else {
    // Ensure device audio mode is configured for playback (even in silent mode)
    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: true,
      });
    } catch {}

    // Play full audio stream in Expo Go via expo-audio
    const serverUrl = getStreamServerUrl();
    const url =
      track.streamUrl && track.streamUrl.startsWith('http')
        ? track.streamUrl
        : serverUrl
          ? `${serverUrl}/stream?q=${encodeURIComponent(`${track.artist} - ${track.title}`)}&v=${encodeURIComponent(track.videoId)}`
          : '';

    if (!url) {
      throw new Error('Native audio module unavailable and no dev stream server configured');
    }

    // Reset track ended guard for new track
    trackEndedFired = false;

    try {
      if (!fallbackPlayer) {
        fallbackPlayer = createAudioPlayer(url);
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
      currentTrack: track,
      positionMs: 0,
      durationMs: track.durationSec * 1000,
    };
    listeners.forEach((cb) => cb(mockState));
  }
}

export async function setQueue(tracks: Track[], startIndex: number = 0): Promise<void> {
  if (VibeAudioNative?.setQueue) {
    VibeAudioNative.setQueue(tracks, startIndex);
  } else {
    const cur = tracks[startIndex] || null;
    if (cur) {
      await playTrack(cur);
    }
  }
}

export async function play(): Promise<void> {
  if (VibeAudioNative?.play) {
    VibeAudioNative.play();
  } else {
    fallbackPlayer?.play();
    mockState = { ...mockState, isPlaying: true };
    listeners.forEach((cb) => cb(mockState));
  }
}

export async function pause(): Promise<void> {
  if (VibeAudioNative?.pause) {
    VibeAudioNative.pause();
  } else {
    fallbackPlayer?.pause();
    mockState = { ...mockState, isPlaying: false };
    listeners.forEach((cb) => cb(mockState));
  }
}

export async function seekTo(positionMs: number): Promise<void> {
  if (VibeAudioNative?.seekTo) {
    VibeAudioNative.seekTo(positionMs);
  } else {
    if (fallbackPlayer) {
      try {
        await fallbackPlayer.seekTo(positionMs / 1000);
      } catch (e) {
        console.warn('Seek error', e);
      }
    }
    mockState = { ...mockState, positionMs };
    listeners.forEach((cb) => cb(mockState));
  }
}

export async function skipNext(): Promise<void> {
  if (VibeAudioNative?.skipNext) {
    VibeAudioNative.skipNext();
  } else {
    trackEndedListeners.forEach((cb) => cb({ videoId: mockState.currentTrack?.videoId || '' }));
  }
}

export async function skipPrevious(): Promise<void> {
  if (VibeAudioNative?.skipPrevious) {
    VibeAudioNative.skipPrevious();
  }
}

export async function setLoopMode(enabled: boolean): Promise<void> {
  if (VibeAudioNative?.setLoopMode) {
    VibeAudioNative.setLoopMode(enabled);
  } else {
    if (fallbackPlayer) {
      fallbackPlayer.loop = enabled;
    }
    mockState = { ...mockState, loopMode: enabled };
    listeners.forEach((cb) => cb(mockState));
  }
}

export async function setKeepPlayingOnClose(enabled: boolean): Promise<void> {
  if (VibeAudioNative?.setKeepPlayingOnClose) {
    VibeAudioNative.setKeepPlayingOnClose(enabled);
  }
}

export async function setRecommendedTrack(track: Track): Promise<void> {
  if (VibeAudioNative?.setRecommendedTrack) {
    VibeAudioNative.setRecommendedTrack(track);
  }
}

export async function getPlaybackState(): Promise<PlaybackState> {
  if (VibeAudioNative?.getPlaybackState) {
    return await VibeAudioNative.getPlaybackState();
  }
  return mockState;
}

export function addPlaybackStateListener(listener: (state: PlaybackState) => void): Subscription {
  if (nativeEventEmitter) {
    return nativeEventEmitter.addListener('onPlaybackStateChanged', listener);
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
