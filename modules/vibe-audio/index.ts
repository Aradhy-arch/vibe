import { EventEmitter, requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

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

try {
  if (Platform.OS === 'android') {
    VibeAudioNative = requireNativeModule('VibeAudio');
    nativeEventEmitter = new EventEmitter(VibeAudioNative);
  }
} catch {
  // Graceful fallback for non-native environments or preliminary type checks
  VibeAudioNative = null;
}

// Fallback mock player state for non-android environments or simulation
let mockState: PlaybackState = {
  isPlaying: false,
  positionMs: 0,
  durationMs: 210000,
  currentTrack: null,
  queueIndex: 0,
  loopMode: false,
};

const listeners = new Set<(state: PlaybackState) => void>();

export async function searchTracks(query: string, smartAudioMatch: boolean = true): Promise<Track[]> {
  if (VibeAudioNative?.searchTracks) {
    try {
      return await VibeAudioNative.searchTracks(query, smartAudioMatch);
    } catch (e) {
      console.warn('Native search error, returning fallback results', e);
    }
  }

  // Fallback realistic music catalog for dev/test
  const mockCatalog: Track[] = [
    {
      videoId: 'mock_1',
      title: 'Midnight City',
      artist: 'M83',
      artworkUrl: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=600&q=80',
      durationSec: 243,
    },
    {
      videoId: 'mock_2',
      title: 'Starboy',
      artist: 'The Weeknd, Daft Punk',
      artworkUrl: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=600&q=80',
      durationSec: 230,
    },
    {
      videoId: 'mock_3',
      title: 'Resonance',
      artist: 'HOME',
      artworkUrl: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&q=80',
      durationSec: 212,
    },
    {
      videoId: 'mock_4',
      title: 'Instant Crush',
      artist: 'Daft Punk, Julian Casablancas',
      artworkUrl: 'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=600&q=80',
      durationSec: 337,
    },
  ];

  return mockCatalog.filter(
    (t) =>
      t.title.toLowerCase().includes(query.toLowerCase()) ||
      t.artist.toLowerCase().includes(query.toLowerCase())
  );
}

export async function resolveAudioStream(videoId: string): Promise<string | null> {
  if (VibeAudioNative?.resolveAudioStream) {
    return await VibeAudioNative.resolveAudioStream(videoId);
  }
  return 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3';
}

export async function getRelatedTracks(videoId: string): Promise<Track[]> {
  if (VibeAudioNative?.getRelatedTracks) {
    try {
      const results = await VibeAudioNative.getRelatedTracks(videoId);
      if (results && results.length > 0) return results;
    } catch (e) {
      console.warn('Native getRelatedTracks error, returning seeds', e);
    }
  }

  return [
    {
      videoId: 'rec_1',
      title: 'After Dark',
      artist: 'Mr.Kitty',
      artworkUrl: 'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=600&q=80',
      durationSec: 259,
    },
    {
      videoId: 'rec_2',
      title: 'Chamber of Reflection',
      artist: 'Mac DeMarco',
      artworkUrl: 'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?w=600&q=80',
      durationSec: 231,
    },
    {
      videoId: 'rec_3',
      title: 'Space Song',
      artist: 'Beach House',
      artworkUrl: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&q=80',
      durationSec: 320,
    },
    {
      videoId: 'rec_4',
      title: 'Sunset Lover',
      artist: 'Petit Biscuit',
      artworkUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&q=80',
      durationSec: 237,
    },
  ];
}

export async function playTrack(track: Track): Promise<void> {
  if (VibeAudioNative?.playTrack) {
    VibeAudioNative.playTrack(track);
  } else {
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
    mockState = {
      ...mockState,
      isPlaying: true,
      currentTrack: cur,
      queueIndex: startIndex,
      positionMs: 0,
      durationMs: (cur?.durationSec || 180) * 1000,
    };
    listeners.forEach((cb) => cb(mockState));
  }
}

export async function play(): Promise<void> {
  if (VibeAudioNative?.play) {
    VibeAudioNative.play();
  } else {
    mockState = { ...mockState, isPlaying: true };
    listeners.forEach((cb) => cb(mockState));
  }
}

export async function pause(): Promise<void> {
  if (VibeAudioNative?.pause) {
    VibeAudioNative.pause();
  } else {
    mockState = { ...mockState, isPlaying: false };
    listeners.forEach((cb) => cb(mockState));
  }
}

export async function seekTo(positionMs: number): Promise<void> {
  if (VibeAudioNative?.seekTo) {
    VibeAudioNative.seekTo(positionMs);
  } else {
    mockState = { ...mockState, positionMs };
    listeners.forEach((cb) => cb(mockState));
  }
}

export async function skipNext(): Promise<void> {
  if (VibeAudioNative?.skipNext) {
    VibeAudioNative.skipNext();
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
    mockState = { ...mockState, loopMode: enabled };
    listeners.forEach((cb) => cb(mockState));
  }
}

export async function setKeepPlayingOnClose(enabled: boolean): Promise<void> {
  if (VibeAudioNative?.setKeepPlayingOnClose) {
    VibeAudioNative.setKeepPlayingOnClose(enabled);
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
  return { remove: () => {} };
}

export function addErrorListener(listener: (data: { message: string }) => void): Subscription {
  if (nativeEventEmitter) {
    return nativeEventEmitter.addListener('onError', listener);
  }
  return { remove: () => {} };
}
