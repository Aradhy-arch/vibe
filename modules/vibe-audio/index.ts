import { EventEmitter, requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';
import { createAudioPlayer, AudioPlayer } from 'expo-audio';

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

// Fallback audio player for Expo Go and development environments
let fallbackPlayer: AudioPlayer | null = null;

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
      const nativeResults = await VibeAudioNative.searchTracks(query, smartAudioMatch);
      if (nativeResults && nativeResults.length > 0) return nativeResults;
    } catch (e) {
      console.warn('Native search error, falling back to online search', e);
    }
  }

  // Live online music search when native NewPipeExtractor is not compiled (e.g., Expo Go)
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=30`
    );
    if (res.ok) {
      const data = await res.json();
      if (data.results && data.results.length > 0) {
        return data.results.map((item: any) => ({
          videoId: String(item.trackId || Math.random().toString(36).substring(7)),
          title: item.trackName || 'Unknown Title',
          artist: item.artistName || 'Unknown Artist',
          artworkUrl: item.artworkUrl100
            ? item.artworkUrl100.replace('100x100bb', '600x600bb')
            : 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&q=80',
          durationSec: Math.round((item.trackTimeMillis || 180000) / 1000),
          streamUrl: item.previewUrl || 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
        }));
      }
    }
  } catch (e) {
    console.warn('Online search fetch failed, checking local catalog', e);
  }

  // Fallback realistic catalog
  const mockCatalog: Track[] = [
    {
      videoId: 'mock_1',
      title: 'Midnight City',
      artist: 'M83',
      artworkUrl: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=600&q=80',
      durationSec: 243,
      streamUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/11/71/d6/1171d6ad-3c96-e027-2af6-58028426588c/mzaf_15137631797407745471.plus.aac.p.m4a',
    },
    {
      videoId: 'mock_2',
      title: 'Starboy',
      artist: 'The Weeknd, Daft Punk',
      artworkUrl: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=600&q=80',
      durationSec: 230,
      streamUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/11/71/d6/1171d6ad-3c96-e027-2af6-58028426588c/mzaf_15137631797407745471.plus.aac.p.m4a',
    },
    {
      videoId: 'mock_3',
      title: 'Resonance',
      artist: 'HOME',
      artworkUrl: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&q=80',
      durationSec: 212,
      streamUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/11/71/d6/1171d6ad-3c96-e027-2af6-58028426588c/mzaf_15137631797407745471.plus.aac.p.m4a',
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

  // In Expo Go, lookup track or fallback to demo stream
  try {
    const res = await fetch(`https://itunes.apple.com/lookup?id=${videoId}`);
    if (res.ok) {
      const data = await res.json();
      if (data.results && data.results[0]?.previewUrl) {
        return data.results[0].previewUrl;
      }
    }
  } catch (e) {
    console.warn('Fallback resolve error', e);
  }

  return 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/11/71/d6/1171d6ad-3c96-e027-2af6-58028426588c/mzaf_15137631797407745471.plus.aac.p.m4a';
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

  // Live online recommendations in Expo Go
  try {
    const terms = ['synthwave', 'indie', 'electronic', 'lofi', 'chillout'];
    const randomTerm = terms[Math.floor(Math.random() * terms.length)];
    const res = await fetch(
      `https://itunes.apple.com/search?term=${randomTerm}&entity=song&limit=15`
    );
    if (res.ok) {
      const data = await res.json();
      if (data.results && data.results.length > 0) {
        return data.results.map((item: any) => ({
          videoId: String(item.trackId || Math.random().toString(36).substring(7)),
          title: item.trackName || 'Unknown Title',
          artist: item.artistName || 'Unknown Artist',
          artworkUrl: item.artworkUrl100
            ? item.artworkUrl100.replace('100x100bb', '600x600bb')
            : 'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=600&q=80',
          durationSec: Math.round((item.trackTimeMillis || 180000) / 1000),
          streamUrl: item.previewUrl || 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/11/71/d6/1171d6ad-3c96-e027-2af6-58028426588c/mzaf_15137631797407745471.plus.aac.p.m4a',
        }));
      }
    }
  } catch (e) {
    console.warn('Online related tracks failed', e);
  }

  return [
    {
      videoId: 'rec_1',
      title: 'After Dark',
      artist: 'Mr.Kitty',
      artworkUrl: 'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=600&q=80',
      durationSec: 259,
      streamUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/11/71/d6/1171d6ad-3c96-e027-2af6-58028426588c/mzaf_15137631797407745471.plus.aac.p.m4a',
    },
    {
      videoId: 'rec_2',
      title: 'Chamber of Reflection',
      artist: 'Mac DeMarco',
      artworkUrl: 'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?w=600&q=80',
      durationSec: 231,
      streamUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/11/71/d6/1171d6ad-3c96-e027-2af6-58028426588c/mzaf_15137631797407745471.plus.aac.p.m4a',
    },
  ];
}

export async function playTrack(track: Track): Promise<void> {
  if (VibeAudioNative?.playTrack) {
    VibeAudioNative.playTrack(track);
  } else {
    // Play real audio in Expo Go via expo-audio
    const url = track.streamUrl || 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/11/71/d6/1171d6ad-3c96-e027-2af6-58028426588c/mzaf_15137631797407745471.plus.aac.p.m4a';
    try {
      if (!fallbackPlayer) {
        fallbackPlayer = createAudioPlayer(url);
        fallbackPlayer.addListener('playbackStatusUpdate', (status: any) => {
          mockState = {
            ...mockState,
            isPlaying: !!status.playing,
            positionMs: Math.round((status.currentTime || 0) * 1000),
            durationMs: Math.round((status.duration || 0) * 1000) || mockState.durationMs,
          };
          listeners.forEach((cb) => cb(mockState));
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
    fallbackPlayer?.seekTo(positionMs / 1000);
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
