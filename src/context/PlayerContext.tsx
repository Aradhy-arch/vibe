import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import * as VibeAudio from '../../modules/vibe-audio';
import {
  addTrackToPlaylist as dbAddTrackToPlaylist,
  createPlaylist as dbCreatePlaylist,
  deletePlaylist as dbDeletePlaylist,
  getPlaylists as dbGetPlaylists,
  getRecentTracks as dbGetRecentTracks,
  getSettings as dbGetSettings,
  recordRecentTrack as dbRecordRecentTrack,
  removeTrackFromPlaylist as dbRemoveTrackFromPlaylist,
  renamePlaylist as dbRenamePlaylist,
  updateSetting as dbUpdateSetting,
} from '../db/database';
import { resolveStream } from '../services/audioService';
import { AppSettings, PlaybackState, Playlist, RecentTrack, Track } from '../types';

interface ToastData {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface PlayerContextType {
  playbackState: PlaybackState;
  queue: Track[];
  settings: AppSettings;
  recents: RecentTrack[];
  playlists: Playlist[];
  isNowPlayingExpanded: boolean;
  activeToast: ToastData | null;
  setIsNowPlayingExpanded: (expanded: boolean) => void;
  showToast: (message: string, actionLabel?: string, onAction?: () => void) => void;
  hideToast: () => void;
  playTrack: (track: Track, newQueue?: Track[], index?: number) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  seekTo: (positionMs: number) => Promise<void>;
  quickSeek: (direction: 'forward' | 'backward') => Promise<void>;
  skipNext: () => Promise<void>;
  skipPrevious: () => Promise<void>;
  toggleLoop: () => Promise<void>;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  updateSettings: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => Promise<void>;
  refreshRecents: () => Promise<void>;
  refreshPlaylists: () => Promise<void>;
  createPlaylist: (name: string) => Promise<Playlist>;
  addTrackToPlaylist: (playlistId: string, track: Track) => Promise<void>;
  removeTrackFromPlaylist: (playlistTrackId: string) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  renamePlaylist: (playlistId: string, name: string) => Promise<void>;
}

const defaultSettings: AppSettings = {
  keepPlayingOnClose: true,
  seekStep: 5,
  smartAudioMatch: true,
  loopEnabled: false,
};

const defaultPlaybackState: PlaybackState = {
  isPlaying: false,
  positionMs: 0,
  durationMs: 0,
  currentTrack: null,
  queueIndex: 0,
  loopMode: false,
};

const PlayerContext = createContext<PlayerContextType | null>(null);

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [playbackState, setPlaybackState] = useState<PlaybackState>(defaultPlaybackState);
  const [queue, setQueue] = useState<Track[]>([]);
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);
  const [recents, setRecents] = useState<RecentTrack[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [isNowPlayingExpanded, setIsNowPlayingExpanded] = useState<boolean>(false);
  const [activeToast, setActiveToast] = useState<ToastData | null>(null);

  const toastTimerRef = useRef<NodeJS.Timeout | null>(null);
  const positionTimerRef = useRef<NodeJS.Timeout | null>(null);

  const showToast = useCallback((message: string, actionLabel?: string, onAction?: () => void) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setActiveToast({ message, actionLabel, onAction });
    toastTimerRef.current = setTimeout(() => {
      setActiveToast(null);
    }, 3800);
  }, []);

  const hideToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setActiveToast(null);
  }, []);

  const refreshRecents = useCallback(async () => {
    try {
      const items = await dbGetRecentTracks(15);
      setRecents(items);
    } catch (e) {
      console.warn('Failed to load recents', e);
    }
  }, []);

  const refreshPlaylists = useCallback(async () => {
    try {
      const items = await dbGetPlaylists();
      setPlaylists(items);
    } catch (e) {
      console.warn('Failed to load playlists', e);
    }
  }, []);

  // Initialize DB data and load persisted settings
  useEffect(() => {
    async function loadInitialData() {
      try {
        const loadedSettings = await dbGetSettings();
        setSettings(loadedSettings);
        await VibeAudio.setKeepPlayingOnClose(loadedSettings.keepPlayingOnClose);
        await VibeAudio.setLoopMode(loadedSettings.loopEnabled);

        await Promise.all([refreshRecents(), refreshPlaylists()]);

        const initialState = await VibeAudio.getPlaybackState();
        if (initialState) {
          setPlaybackState(initialState);
        }
      } catch (e) {
        console.warn('Error during initialization', e);
      }
    }
    loadInitialData();
  }, [refreshRecents, refreshPlaylists]);

  // Subscribe to native playback events
  useEffect(() => {
    const subState = VibeAudio.addPlaybackStateListener((newState) => {
      setPlaybackState((prev) => ({
        ...prev,
        ...newState,
      }));
    });

    const subEnded = VibeAudio.addTrackEndedListener(() => {
      // Handled in native service or queue progression
    });

    return () => {
      subState.remove();
      subEnded.remove();
    };
  }, []);

  // Smooth position progression ticker when playing
  useEffect(() => {
    if (playbackState.isPlaying) {
      positionTimerRef.current = setInterval(() => {
        setPlaybackState((prev) => {
          if (!prev.isPlaying || prev.durationMs <= 0) return prev;
          const nextPos = Math.min(prev.positionMs + 1000, prev.durationMs);
          return { ...prev, positionMs: nextPos };
        });
      }, 1000);
    } else if (positionTimerRef.current) {
      clearInterval(positionTimerRef.current);
    }

    return () => {
      if (positionTimerRef.current) {
        clearInterval(positionTimerRef.current);
      }
    };
  }, [playbackState.isPlaying]);

  const playTrack = useCallback(
    async (track: Track, newQueue?: Track[], index: number = 0) => {
      const tracksToSet = newQueue && newQueue.length > 0 ? newQueue : [track];
      const targetIndex = newQueue ? index : 0;

      setQueue(tracksToSet);

      // Pre-resolve stream URL if needed
      let streamUrl = track.streamUrl;
      if (!streamUrl) {
        streamUrl = await resolveStream(track.videoId);
      }

      const preparedTrack: Track = { ...track, streamUrl };

      // Update native queue and play
      if (tracksToSet.length > 1) {
        await VibeAudio.setQueue(tracksToSet, targetIndex);
      } else {
        await VibeAudio.playTrack(preparedTrack);
      }

      setPlaybackState((prev) => ({
        ...prev,
        isPlaying: true,
        currentTrack: preparedTrack,
        queueIndex: targetIndex,
        positionMs: 0,
        durationMs: (preparedTrack.durationSec || 180) * 1000,
      }));

      // Record in recent tracks SQLite table
      await dbRecordRecentTrack(track);
      await refreshRecents();
    },
    [refreshRecents]
  );

  const togglePlayPause = useCallback(async () => {
    if (playbackState.isPlaying) {
      await VibeAudio.pause();
      setPlaybackState((prev) => ({ ...prev, isPlaying: false }));
    } else {
      await VibeAudio.play();
      setPlaybackState((prev) => ({ ...prev, isPlaying: true }));
    }
  }, [playbackState.isPlaying]);

  const seekTo = useCallback(async (positionMs: number) => {
    await VibeAudio.seekTo(positionMs);
    setPlaybackState((prev) => ({ ...prev, positionMs }));
  }, []);

  const quickSeek = useCallback(
    async (direction: 'forward' | 'backward') => {
      const stepMs = settings.seekStep * 1000;
      const currentPos = playbackState.positionMs;
      const maxDur = playbackState.durationMs || 10000;
      const targetPos =
        direction === 'forward'
          ? Math.min(currentPos + stepMs, maxDur)
          : Math.max(currentPos - stepMs, 0);

      await seekTo(targetPos);
    },
    [settings.seekStep, playbackState.positionMs, playbackState.durationMs, seekTo]
  );

  const skipNext = useCallback(async () => {
    if (playbackState.queueIndex + 1 < queue.length) {
      const nextIdx = playbackState.queueIndex + 1;
      const nextTrack = queue[nextIdx];
      await playTrack(nextTrack, queue, nextIdx);
    } else if (playbackState.loopMode && queue.length > 0) {
      await playTrack(queue[0], queue, 0);
    } else {
      await VibeAudio.skipNext();
    }
  }, [playbackState.queueIndex, playbackState.loopMode, queue, playTrack]);

  const skipPrevious = useCallback(async () => {
    if (playbackState.positionMs > 3000) {
      await seekTo(0);
      return;
    }
    if (playbackState.queueIndex > 0) {
      const prevIdx = playbackState.queueIndex - 1;
      const prevTrack = queue[prevIdx];
      await playTrack(prevTrack, queue, prevIdx);
    } else {
      await seekTo(0);
    }
  }, [playbackState.positionMs, playbackState.queueIndex, queue, playTrack, seekTo]);

  const toggleLoop = useCallback(async () => {
    const nextLoop = !playbackState.loopMode;
    await VibeAudio.setLoopMode(nextLoop);
    await dbUpdateSetting('loopEnabled', nextLoop);
    setPlaybackState((prev) => ({ ...prev, loopMode: nextLoop }));
    setSettings((prev) => ({ ...prev, loopEnabled: nextLoop }));
  }, [playbackState.loopMode]);

  const addToQueue = useCallback(
    (track: Track) => {
      setQueue((prev) => {
        const nextQueue = [...prev, track];
        // If queue was empty and not playing, start playing track
        if (prev.length === 0 && !playbackState.currentTrack) {
          playTrack(track, nextQueue, 0);
        }
        return nextQueue;
      });
    },
    [playbackState.currentTrack, playTrack]
  );

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const updateSettings = useCallback(
    async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
      await dbUpdateSetting(key, value);
      setSettings((prev) => ({ ...prev, [key]: value }));

      if (key === 'keepPlayingOnClose') {
        await VibeAudio.setKeepPlayingOnClose(value as boolean);
      } else if (key === 'loopEnabled') {
        await VibeAudio.setLoopMode(value as boolean);
        setPlaybackState((prev) => ({ ...prev, loopMode: value as boolean }));
      }
    },
    []
  );

  const createPlaylist = useCallback(
    async (name: string): Promise<Playlist> => {
      const pl = await dbCreatePlaylist(name);
      await refreshPlaylists();
      return pl;
    },
    [refreshPlaylists]
  );

  const addTrackToPlaylist = useCallback(
    async (playlistId: string, track: Track) => {
      await dbAddTrackToPlaylist(playlistId, track);
      await refreshPlaylists();
    },
    [refreshPlaylists]
  );

  const removeTrackFromPlaylist = useCallback(
    async (playlistTrackId: string) => {
      await dbRemoveTrackFromPlaylist(playlistTrackId);
      await refreshPlaylists();
    },
    [refreshPlaylists]
  );

  const deletePlaylist = useCallback(
    async (playlistId: string) => {
      await dbDeletePlaylist(playlistId);
      await refreshPlaylists();
    },
    [refreshPlaylists]
  );

  const renamePlaylist = useCallback(
    async (playlistId: string, name: string) => {
      await dbRenamePlaylist(playlistId, name);
      await refreshPlaylists();
    },
    [refreshPlaylists]
  );

  return (
    <PlayerContext.Provider
      value={{
        playbackState,
        queue,
        settings,
        recents,
        playlists,
        isNowPlayingExpanded,
        activeToast,
        setIsNowPlayingExpanded,
        showToast,
        hideToast,
        playTrack,
        togglePlayPause,
        seekTo,
        quickSeek,
        skipNext,
        skipPrevious,
        toggleLoop,
        addToQueue,
        removeFromQueue,
        updateSettings,
        refreshRecents,
        refreshPlaylists,
        createPlaylist,
        addTrackToPlaylist,
        removeTrackFromPlaylist,
        deletePlaylist,
        renamePlaylist,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
};

export function usePlayer(): PlayerContextType {
  const context = useContext(PlayerContext);
  if (!context) {
    throw new Error('usePlayer must be used within a PlayerProvider');
  }
  return context;
}
