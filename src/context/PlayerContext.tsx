import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import * as VibeAudio from '../../modules/vibe-audio';
import {
  addTrackToPlaylist as dbAddTrackToPlaylist,
  clearRecentTracks as dbClearRecentTracks,
  createPlaylist as dbCreatePlaylist,
  deleteDownloadedTrack as dbDeleteDownloadedTrack,
  deletePlaylist as dbDeletePlaylist,
  getDownloadedTracks as dbGetDownloadedTracks,
  getCachedPlaylistsSync,
  getLikedTracks as dbGetLikedTracks,
  getPlaylists as dbGetPlaylists,
  getRecentTracks as dbGetRecentTracks,
  getSettings as dbGetSettings,
  preloadPlaylistTracksCache,
  recordRecentTrack as dbRecordRecentTrack,
  removeLikedTrack as dbRemoveLikedTrack,
  removeTrackFromPlaylist as dbRemoveTrackFromPlaylist,
  renamePlaylist as dbRenamePlaylist,
  reorderPlaylistTracks as dbReorderPlaylistTracks,
  saveDownloadedTrack as dbSaveDownloadedTrack,
  saveLikedTrack as dbSaveLikedTrack,
  updateSetting as dbUpdateSetting,
} from '../db/database';
import { BUILTIN_CRATE_DISCOVERIES, getRecommendations, invalidateStreamCache, resolveStream } from '../services/audioService';
import { addCloudSyncAppliedListener, scheduleBackgroundCloudSync } from '../services/cloudSyncService';
import { getTrackLyrics } from '../services/lyricsService';
import { AppSettings, DownloadedTrack, PlaybackState, Playlist, RecentTrack, Track } from '../types';
import { toFriendlyErrorMessage } from '../utils/errorMessages';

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
  likedTracks: Track[];
  isLiked: (videoId: string) => boolean;
  toggleLike: (track: Track, silent?: boolean) => Promise<void>;
  refreshLikedTracks: () => Promise<void>;
  downloadedTracks: DownloadedTrack[];
  downloadingIds: Set<string>;
  isTrackLoading: boolean;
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
  addMultipleToQueue: (tracks: Track[]) => void;
  removeFromQueue: (index: number) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  downloadTrack: (track: Track, silent?: boolean) => Promise<void>;
  removeDownload: (videoId: string) => Promise<void>;
  isDownloaded: (videoId: string) => boolean;
  isDownloading: (videoId: string) => boolean;
  getDownloadedTrack: (videoId: string) => DownloadedTrack | undefined;
  updateSettings: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => Promise<void>;
  refreshRecents: () => Promise<void>;
  clearRecentTracks: () => Promise<void>;
  refreshPlaylists: () => Promise<void>;
  createPlaylist: (name: string) => Promise<Playlist>;
  addTrackToPlaylist: (playlistId: string, track: Track) => Promise<boolean>;
  removeTrackFromPlaylist: (playlistTrackId: string) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  renamePlaylist: (playlistId: string, name: string) => Promise<void>;
  reorderPlaylistTracks: (playlistId: string, trackIdsInOrder: string[]) => Promise<void>;
  sleepTimerMode: 'off' | 'countdown' | 'end_of_track';
  sleepTimerRemainingSec: number;
  setSleepTimerMinutes: (minutes: number) => void;
  setSleepTimerEndOfTrack: () => void;
  cancelSleepTimer: () => void;
}

const defaultSettings: AppSettings = {
  keepPlayingOnClose: false,
  seekStep: 5,
  smartAudioMatch: true,
  loopEnabled: false,
  newYearTheme: true,
  pinLikedToHome: false,
  pinDownloadsToHome: false,
  pinnedPlaylistIds: [],
};

const MIN_VALID_AUDIO_BYTES = 16384;

function isLocalUri(uri?: string | null): boolean {
  if (!uri) return false;
  const trimmed = uri.trim();
  return trimmed.startsWith('file://') || trimmed.startsWith('/');
}

async function isValidLocalAudioFile(uri?: string | null): Promise<boolean> {
  if (!isLocalUri(uri)) return false;
  try {
    const info = await FileSystem.getInfoAsync(uri!.trim());
    if (!info.exists) return false;
    const size = (info as { size?: number }).size;
    return typeof size !== 'number' || size >= MIN_VALID_AUDIO_BYTES;
  } catch {
    return false;
  }
}

const defaultPlaybackState: PlaybackState = {
  isPlaying: false,
  positionMs: 0,
  durationMs: 0,
  currentTrack: null,
  queueIndex: 0,
  loopMode: false,
};

const PlayerContext = createContext<PlayerContextType | null>(null);

const DOWNLOADS_BASE_DIR = `${FileSystem.documentDirectory}vibe_downloads/`;
const AUDIO_DIR = `${DOWNLOADS_BASE_DIR}audio/`;
const COVERS_DIR = `${DOWNLOADS_BASE_DIR}covers/`;
const LYRICS_DIR = `${DOWNLOADS_BASE_DIR}lyrics/`;

async function ensureDownloadDirectories(): Promise<void> {
  try {
    const audioInfo = await FileSystem.getInfoAsync(AUDIO_DIR);
    if (!audioInfo.exists) {
      await FileSystem.makeDirectoryAsync(AUDIO_DIR, { intermediates: true });
    }
    const coversInfo = await FileSystem.getInfoAsync(COVERS_DIR);
    if (!coversInfo.exists) {
      await FileSystem.makeDirectoryAsync(COVERS_DIR, { intermediates: true });
    }
    const lyricsInfo = await FileSystem.getInfoAsync(LYRICS_DIR);
    if (!lyricsInfo.exists) {
      await FileSystem.makeDirectoryAsync(LYRICS_DIR, { intermediates: true });
    }
  } catch (e) {
    console.warn('Failed to ensure download directories', e);
  }
}

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [playbackState, setPlaybackState] = useState<PlaybackState>(defaultPlaybackState);
  const [queue, setQueue] = useState<Track[]>([]);
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);
  const [recents, setRecents] = useState<RecentTrack[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>(() => getCachedPlaylistsSync() || []);
  const [likedTracks, setLikedTracks] = useState<Track[]>([]);
  const [downloadedTracks, setDownloadedTracks] = useState<DownloadedTrack[]>([]);
  const [downloadingIds, setDownloadingIds] = useState<Set<string>>(new Set());
  const [isTrackLoading, setIsTrackLoading] = useState<boolean>(false);
  const [isNowPlayingExpanded, setIsNowPlayingExpanded] = useState<boolean>(false);
  const [activeToast, setActiveToast] = useState<ToastData | null>(null);
  const [sleepTimerMode, setSleepTimerMode] = useState<'off' | 'countdown' | 'end_of_track'>('off');
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState<number>(0);

  const sleepTimerModeRef = useRef<'off' | 'countdown' | 'end_of_track'>('off');
  sleepTimerModeRef.current = sleepTimerMode;

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueRef = useRef<Track[]>(queue);
  queueRef.current = queue;
  const recentsRef = useRef<RecentTrack[]>(recents);
  recentsRef.current = recents;
  const likedTracksRef = useRef<Track[]>(likedTracks);
  likedTracksRef.current = likedTracks;
  const playbackStateRef = useRef<PlaybackState>(playbackState);
  playbackStateRef.current = playbackState;
  const downloadedMapRef = useRef<Map<string, DownloadedTrack>>(new Map());
  const playRequestIdRef = useRef<number>(0);
  const expectedQueueIndexRef = useRef<number>(0);
  const expectedVideoIdRef = useRef<string>('');
  const loadingUntilRef = useRef<number>(0);
  const ignoreProgressUntilRef = useRef<number>(0);
  const userPausedRef = useRef<boolean>(false);
  const lastEndedRef = useRef<{ videoId: string; at: number }>({ videoId: '', at: 0 });
  const retriedVideoIdRef = useRef<string>('');
  const skipNextRef = useRef<(endedVideoId?: string) => Promise<void>>(async () => {});
  const playTrackRef = useRef<(track: Track, newQueue?: Track[], index?: number) => Promise<void>>(
    async () => {}
  );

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

  const refreshLikedTracks = useCallback(async () => {
    try {
      const items = await dbGetLikedTracks(500);
      setLikedTracks(items);
    } catch (e) {
      console.warn('Failed to load liked tracks', e);
    }
  }, []);

  const refreshPlaylists = useCallback(async () => {
    try {
      const [items] = await Promise.all([dbGetPlaylists(), refreshLikedTracks()]);
      setPlaylists(items);
    } catch (e) {
      console.warn('Failed to load playlists', e);
    }
  }, [refreshLikedTracks]);

  const refreshDownloadedTracks = useCallback(async () => {
    try {
      const items = await dbGetDownloadedTracks();
      const validItems: DownloadedTrack[] = [];
      const map = new Map<string, DownloadedTrack>();

      for (const item of items) {
        if (!item || !item.videoId) continue;
        try {
          if (item.localUri) {
            const validLocal = await isValidLocalAudioFile(item.localUri);
            if (validLocal) {
              validItems.push(item);
              map.set(item.videoId, item);
              continue;
            } else {
              // Clean up orphaned or corrupt partial download
              FileSystem.deleteAsync(item.localUri, { idempotent: true }).catch(() => {});
              dbDeleteDownloadedTrack(item.videoId).catch(() => {});
            }
          }
        } catch {
          // Keep item safely if file check throws
          validItems.push(item);
          map.set(item.videoId, item);
        }
      }

      setDownloadedTracks(validItems);
      downloadedMapRef.current = map;
    } catch (e) {
      console.warn('Failed to load downloaded tracks', e);
      setDownloadedTracks([]);
      downloadedMapRef.current = new Map();
    }
  }, []);

  // Initialize DB data, loaded settings, and offline directory
  useEffect(() => {
    async function loadInitialData() {
      try {
        const loadedSettings = await dbGetSettings();
        setSettings(loadedSettings);
        await VibeAudio.setKeepPlayingOnClose(loadedSettings.keepPlayingOnClose);
        await VibeAudio.setLoopMode(loadedSettings.loopEnabled);

        await Promise.all([
          refreshRecents(),
          refreshPlaylists(),
          refreshDownloadedTracks(),
          preloadPlaylistTracksCache(),
        ]);

        await ensureDownloadDirectories();

        const initialState = await VibeAudio.getPlaybackState();
        if (initialState) {
          setPlaybackState(initialState);
        }
      } catch (e) {
        console.warn('Error during initialization', e);
      }
    }
    loadInitialData();
    const unsubscribeSync = addCloudSyncAppliedListener(() => {
      refreshPlaylists().catch(() => {});
      refreshRecents().catch(() => {});
    });
    return () => {
      unsubscribeSync();
    };
  }, [refreshRecents, refreshPlaylists, refreshDownloadedTracks]);

  // Subscribe to native playback events
  useEffect(() => {
    const subState = VibeAudio.addPlaybackStateListener((newState) => {
      if (!newState || typeof newState !== 'object') return;
      const inStartupGrace = Date.now() < loadingUntilRef.current && !userPausedRef.current;
      const expectedId = expectedVideoIdRef.current;
      const incomingId = newState.currentTrack?.videoId || '';
      const awaitingTrackSwitch =
        inStartupGrace && Boolean(expectedId) && Boolean(incomingId) && incomingId !== expectedId;

      if (awaitingTrackSwitch) {
        return;
      }

      if (expectedId && incomingId === expectedId && (newState.isPlaying || (newState.positionMs || 0) > 50)) {
        loadingUntilRef.current = 0;
        setIsTrackLoading(false);
      } else if (newState.isPlaying && (newState.positionMs || 0) > 50) {
        setIsTrackLoading(false);
      }

      setPlaybackState((prev) => ({
        ...prev,
        ...newState,
        // Keep optimistic playing indicator during initial stream buffering unless user paused
        isPlaying: inStartupGrace ? true : Boolean(newState.isPlaying),
        currentTrack: newState.currentTrack ?? prev.currentTrack,
        queueIndex:
          inStartupGrace
            ? expectedQueueIndexRef.current
            : Number.isFinite(newState.queueIndex)
              ? newState.queueIndex
              : prev.queueIndex,
        positionMs:
          Date.now() < ignoreProgressUntilRef.current
            ? prev.positionMs
            : Number.isFinite(newState.positionMs)
              ? newState.positionMs
              : prev.positionMs,
        durationMs:
          Number.isFinite(newState.durationMs) && newState.durationMs > 0
            ? newState.durationMs
            : prev.durationMs,
      }));
    });

    const subEnded = VibeAudio.addTrackEndedListener((data) => {
      if (sleepTimerModeRef.current === 'end_of_track') {
        setSleepTimerMode('off');
        setSleepTimerRemainingSec(0);
        userPausedRef.current = true;
        loadingUntilRef.current = 0;
        VibeAudio.pause().catch(() => {});
        setPlaybackState((prev) => ({ ...prev, isPlaying: false }));
        showToast('Sleep timer ended — playback paused');
        return;
      }
      if (playbackStateRef.current.loopMode) return;
      const endedId = data?.videoId || '';
      const now = Date.now();
      if (endedId && lastEndedRef.current.videoId === endedId && now - lastEndedRef.current.at < 2500) {
        return;
      }
      lastEndedRef.current = { videoId: endedId, at: now };
      skipNextRef.current(endedId).catch((e) => console.warn('Auto skipNext error', e));
    });

    const subTransition = VibeAudio.addTrackTransitionListener((data) => {
      if (sleepTimerModeRef.current === 'end_of_track') {
        setSleepTimerMode('off');
        setSleepTimerRemainingSec(0);
        userPausedRef.current = true;
        loadingUntilRef.current = 0;
        VibeAudio.pause().catch(() => {});
        setPlaybackState((prev) => ({ ...prev, isPlaying: false }));
        showToast('Sleep timer ended — playback paused');
        return;
      }

      const curQueue = queueRef.current;
      let nextIdx = expectedQueueIndexRef.current + 1;
      if (curQueue[nextIdx]?.videoId !== data.track.videoId) {
        const foundIdx = curQueue.findIndex(
          (t, idx) => idx >= expectedQueueIndexRef.current && t.videoId === data.track.videoId
        );
        if (foundIdx !== -1) nextIdx = foundIdx;
      }
      const resolvedTrack = curQueue[nextIdx] || data.track;
      expectedQueueIndexRef.current = nextIdx;
      expectedVideoIdRef.current = resolvedTrack.videoId;
      loadingUntilRef.current = 0;
      setIsTrackLoading(false);
      setPlaybackState((prev) => ({
        ...prev,
        isPlaying: true,
        currentTrack: resolvedTrack,
        queueIndex: nextIdx,
        positionMs: 0,
        durationMs: (resolvedTrack.durationSec || prev.durationMs / 1000 || 180) * 1000,
      }));

      dbRecordRecentTrack(resolvedTrack)
        .then(() => {
          scheduleBackgroundCloudSync();
          return refreshRecents();
        })
        .catch(() => {});

      const upcomingNext = curQueue[nextIdx + 1];
      if (
        upcomingNext &&
        upcomingNext.videoId &&
        !upcomingNext.streamUrl &&
        !downloadedMapRef.current.has(upcomingNext.videoId)
      ) {
        const nextQuery = `${upcomingNext.artist || ''} - ${upcomingNext.title || ''}`;
        resolveStream(upcomingNext.videoId, nextQuery).catch(() => {});
      }
    });

    const subError = VibeAudio.addPlaybackErrorListener(async (data) => {
      const curTrack = playbackStateRef.current.currentTrack;
      if (curTrack && curTrack.videoId && retriedVideoIdRef.current !== curTrack.videoId) {
        const downloaded = downloadedMapRef.current.get(curTrack.videoId);
        if (downloaded?.localUri && (await isValidLocalAudioFile(downloaded.localUri))) {
          setIsTrackLoading(false);
          showToast(toFriendlyErrorMessage(data?.message, 'Could not play offline file'));
          return;
        }
        retriedVideoIdRef.current = curTrack.videoId;
        await invalidateStreamCache(curTrack.videoId);
        const cleanRetryTrack: Track = { ...curTrack, streamUrl: undefined };
        const curQueue = queueRef.current;
        const curIdx = expectedQueueIndexRef.current;
        playTrackRef.current(cleanRetryTrack, curQueue.length > 0 ? curQueue : [cleanRetryTrack], curIdx).catch(() => {});
        return;
      }
      setIsTrackLoading(false);
      showToast(toFriendlyErrorMessage(data?.message, 'Something went wrong playing this track'));
    });

    return () => {
      subState.remove();
      subEnded.remove();
      subTransition.remove();
      subError.remove();
    };
  }, [showToast, refreshRecents]);

  const playTrack = useCallback(
    async (track: Track, newQueue?: Track[], index: number = 0) => {
      if (!track || !track.videoId) return;
      const reqId = ++playRequestIdRef.current;
      userPausedRef.current = false;
      loadingUntilRef.current = Date.now() + 3500;
      setIsTrackLoading(true);
      if (retriedVideoIdRef.current !== track.videoId) {
        retriedVideoIdRef.current = '';
      }

      try {
        const filteredQueue =
          newQueue && newQueue.length > 0
            ? newQueue.filter((t) => Boolean(t && t.videoId))
            : [track];
        const tracksToSet = filteredQueue.length > 0 ? filteredQueue : [track];
        const targetIndex = newQueue
          ? Math.max(0, Math.min(index, tracksToSet.length - 1))
          : 0;

        expectedQueueIndexRef.current = targetIndex;
        expectedVideoIdRef.current = track.videoId;
        setQueue(tracksToSet);

        // Reflect tapped track immediately in UI before async stream resolution
        setPlaybackState((prev) => ({
          ...prev,
          isPlaying: true,
          currentTrack: track,
          queueIndex: targetIndex,
          positionMs: 0,
          durationMs: (track.durationSec || 180) * 1000,
        }));

        // Hydrate any downloaded tracks in queue with verified local file:// URIs so native preloading stays offline
        const hydratedQueue: Track[] = await Promise.all(
          tracksToSet.map(async (qTrack) => {
            const dl = downloadedMapRef.current.get(qTrack.videoId);
            if (dl?.localUri && (await isValidLocalAudioFile(dl.localUri))) {
              let localArt = qTrack.artworkUrl;
              if (dl.localArtworkUri) {
                try {
                  const artInfo = await FileSystem.getInfoAsync(dl.localArtworkUri);
                  if (artInfo.exists) {
                    localArt = dl.localArtworkUri;
                  }
                } catch {}
              }
              return {
                ...qTrack,
                streamUrl: dl.localUri,
                localUri: dl.localUri,
                artworkUrl: localArt,
              };
            }
            return qTrack;
          })
        );

        if (reqId !== playRequestIdRef.current) return;

        const targetTrack = hydratedQueue[targetIndex] || track;
        let streamUrl = targetTrack.streamUrl;
        let artworkUrl = targetTrack.artworkUrl;
        const isVerifiedLocalTarget = isLocalUri(streamUrl) && (await isValidLocalAudioFile(streamUrl));

        if (!isVerifiedLocalTarget) {
          if (
            !streamUrl ||
            isLocalUri(streamUrl) ||
            streamUrl.includes('localhost') ||
            streamUrl.includes('127.0.0.1') ||
            streamUrl.includes('192.168.')
          ) {
            const queryTerm = `${track.artist || ''} - ${track.title || ''}`;
            streamUrl = await Promise.race<string | undefined>([
              resolveStream(track.videoId, queryTerm).then((u) => u || undefined),
              new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 12000)),
            ]);
          }
        }

        // Abort if user tapped another song while stream resolution was in flight
        if (reqId !== playRequestIdRef.current) return;

        const preparedTrack: Track = {
          ...targetTrack,
          streamUrl,
          artworkUrl,
          localUri: isVerifiedLocalTarget ? streamUrl || undefined : targetTrack.localUri,
        };
        const updatedQueue = [...hydratedQueue];
        updatedQueue[targetIndex] = preparedTrack;
        setQueue(updatedQueue);

        // Update native queue and play
        if (updatedQueue.length > 1) {
          await VibeAudio.setQueue(updatedQueue, targetIndex);
        } else {
          await VibeAudio.playTrack(preparedTrack);
        }

        loadingUntilRef.current = isVerifiedLocalTarget ? Date.now() + 900 : Date.now() + 2500;
        setIsTrackLoading(false);
        setPlaybackState((prev) => ({
          ...prev,
          isPlaying: true,
          currentTrack: preparedTrack,
          queueIndex: targetIndex,
          positionMs: 0,
          durationMs: (preparedTrack.durationSec || 180) * 1000,
        }));

        // Background prefetch next track stream so Next/auto-advance starts instantaneously
        const nextTrack = updatedQueue[targetIndex + 1];
        if (
          nextTrack &&
          nextTrack.videoId &&
          !nextTrack.streamUrl &&
          !downloadedMapRef.current.has(nextTrack.videoId)
        ) {
          setTimeout(() => {
            if (reqId !== playRequestIdRef.current) return;
            const nextQuery = `${nextTrack.artist || ''} - ${nextTrack.title || ''}`;
            resolveStream(nextTrack.videoId, nextQuery).catch(() => {});
          }, 700);
        }

        // Record recents off the critical path
        dbRecordRecentTrack(track)
          .then(() => {
            scheduleBackgroundCloudSync();
            return refreshRecents();
          })
          .catch(() => {});
      } catch (e: any) {
        if (reqId === playRequestIdRef.current) {
          setIsTrackLoading(false);
        }
        console.warn('playTrack failed:', e);
        showToast(toFriendlyErrorMessage(e, 'Something went wrong playing this track'));
      }
    },
    [refreshRecents, showToast]
  );

  playTrackRef.current = playTrack;

  const togglePlayPause = useCallback(async () => {
    try {
      if (playbackState.isPlaying) {
        userPausedRef.current = true;
        loadingUntilRef.current = 0;
        await VibeAudio.pause();
        setPlaybackState((prev) => ({ ...prev, isPlaying: false }));
      } else {
        userPausedRef.current = false;
        await VibeAudio.play();
        setPlaybackState((prev) => ({ ...prev, isPlaying: true }));
      }
    } catch (e) {
      console.warn('togglePlayPause failed:', e);
    }
  }, [playbackState.isPlaying]);

  const seekTo = useCallback(async (positionMs: number) => {
    const safePos = Number.isFinite(positionMs) && positionMs >= 0 ? positionMs : 0;
    ignoreProgressUntilRef.current = Date.now() + 1200;
    setPlaybackState((prev) => ({ ...prev, positionMs: safePos }));
    try {
      await VibeAudio.seekTo(safePos);
    } catch (e) {
      console.warn('seekTo failed:', e);
    }
  }, []);

  const quickSeek = useCallback(
    async (direction: 'forward' | 'backward') => {
      const stepMs = (settings.seekStep || 5) * 1000;
      const currentPos = Number.isFinite(playbackState.positionMs) ? playbackState.positionMs : 0;
      const maxDur =
        Number.isFinite(playbackState.durationMs) && playbackState.durationMs > 0
          ? playbackState.durationMs
          : 10000;
      const targetPos =
        direction === 'forward'
          ? Math.min(currentPos + stepMs, maxDur)
          : Math.max(currentPos - stepMs, 0);

      await seekTo(targetPos);
    },
    [settings.seekStep, playbackState.positionMs, playbackState.durationMs, seekTo]
  );

  const isAdvancingRef = useRef(false);

  const skipNext = useCallback(async (endedVideoId?: string) => {
    if (endedVideoId && isAdvancingRef.current) return;
    isAdvancingRef.current = true;
    try {
      const curQueue = queueRef.current;
      const curState = playbackStateRef.current;
      // Prefer deterministic JS index or match endedVideoId so native queueIndex races cannot stall/skip
      let activeIdx = expectedQueueIndexRef.current;
      if (endedVideoId && curQueue[activeIdx]?.videoId !== endedVideoId) {
        const matchedIdx = curQueue.findIndex((t) => t.videoId === endedVideoId);
        if (matchedIdx !== -1) {
          activeIdx = matchedIdx;
        }
      }

      // 1. Advance to next queued song if available
      if (activeIdx + 1 < curQueue.length) {
        const nextIdx = activeIdx + 1;
        const nextTrack = curQueue[nextIdx];
        if (nextTrack) {
          await playTrack(nextTrack, curQueue, nextIdx);
          return;
        }
      }

      // 2. If loop mode is enabled, loop back to the first song in queue
      if (curState.loopMode && curQueue.length > 0) {
        await playTrack(curQueue[0], curQueue, 0);
        return;
      }

      // 3. Queue reached the end and Loop is OFF:
      // Show loading state immediately and fetch discovery recommendation with bounded timeout + offline fallback
      setIsTrackLoading(true);
      const existingVideoIds = new Set(curQueue.map((t) => t.videoId));
      const curId = curState.currentTrack?.videoId;
      if (curId) existingVideoIds.add(curId);

      let nextDiscovery: Track | undefined;
      try {
        const recs = await Promise.race<Track[]>([
          getRecommendations(undefined, curId),
          new Promise<Track[]>((resolve) => setTimeout(() => resolve([]), 4500)),
        ]);
        nextDiscovery = recs.find((t) => !existingVideoIds.has(t.videoId));
      } catch (e) {
        console.warn('Failed to auto-fetch next recommendation on queue end', e);
      }

      if (!nextDiscovery) {
        nextDiscovery =
          BUILTIN_CRATE_DISCOVERIES.find((t) => !existingVideoIds.has(t.videoId)) ||
          BUILTIN_CRATE_DISCOVERIES.find((t) => t.videoId !== curId);
      }

      if (nextDiscovery) {
        const updatedQueue = [...curQueue, nextDiscovery];
        const newIdx = curQueue.length;
        await playTrack(nextDiscovery, updatedQueue, newIdx);
        return;
      }

      // 4. Fallback: native module skip
      await VibeAudio.skipNext();
      setIsTrackLoading(false);
    } finally {
      setTimeout(() => {
        isAdvancingRef.current = false;
      }, 300);
    }
  }, [playTrack]);

  skipNextRef.current = skipNext;

  const clearRecentTracks = useCallback(async () => {
    await dbClearRecentTracks();
    await refreshRecents();
  }, [refreshRecents]);

  const skipPrevious = useCallback(async () => {
    try {
      const curState = playbackStateRef.current;
      const curQueue = queueRef.current;
      const activeIdx = expectedQueueIndexRef.current;

      if (curState.positionMs > 3000) {
        await seekTo(0);
        return;
      }

      if (activeIdx > 0 && curQueue[activeIdx - 1]) {
        const prevIdx = activeIdx - 1;
        await playTrack(curQueue[prevIdx], curQueue, prevIdx);
        return;
      }

      if (curQueue.length <= 1) {
        const curTrack = curState.currentTrack;
        const prevRecent = recentsRef.current.find(
          (r) => Boolean(r.videoId) && r.videoId !== curTrack?.videoId
        );
        if (prevRecent) {
          const prevTrack: Track = {
            videoId: prevRecent.videoId,
            title: prevRecent.title,
            artist: prevRecent.artist,
            artworkUrl: prevRecent.artworkUrl,
            durationSec: prevRecent.durationSec,
          };
          const newQueue = curTrack ? [prevTrack, curTrack] : [prevTrack];
          await playTrack(prevTrack, newQueue, 0);
          return;
        }
      }

      await seekTo(0);
    } catch (e) {
      console.warn('skipPrevious failed:', e);
    }
  }, [playTrack, seekTo]);

  const toggleLoop = useCallback(async () => {
    try {
      const nextLoop = !playbackState.loopMode;
      await VibeAudio.setLoopMode(nextLoop);
      await dbUpdateSetting('loopEnabled', nextLoop);
      setPlaybackState((prev) => ({ ...prev, loopMode: nextLoop }));
      setSettings((prev) => ({ ...prev, loopEnabled: nextLoop }));
    } catch (e) {
      console.warn('toggleLoop failed:', e);
    }
  }, [playbackState.loopMode]);

  const addToQueue = useCallback(
    (track: Track) => {
      if (!track || !track.videoId) return;
      const curQueue = queueRef.current;
      const curState = playbackStateRef.current;
      const dl = downloadedMapRef.current.get(track.videoId);
      const hydratedTrack: Track =
        dl?.localUri
          ? {
              ...track,
              streamUrl: dl.localUri,
              localUri: dl.localUri,
              artworkUrl: dl.localArtworkUri || track.artworkUrl,
            }
          : track;
      if (!curState.currentTrack || curQueue.length === 0) {
        playTrack(hydratedTrack, [hydratedTrack], 0);
        return;
      }
      const curIdx = Math.max(0, Math.min(curState.queueIndex, curQueue.length - 1));
      // Insert right after the currently playing song so it plays next!
      setQueue((prev) => {
        const idx = Math.max(0, Math.min(curIdx, prev.length - 1));
        const nextQueue = [...prev.slice(0, idx + 1), hydratedTrack, ...prev.slice(idx + 1)];
        VibeAudio.updateUpcomingQueue(nextQueue.slice(idx + 1)).catch(() => {});
        return nextQueue;
      });
    },
    [playTrack]
  );

  const addMultipleToQueue = useCallback(
    (tracks: Track[]) => {
      const valid = (tracks || [])
        .filter((t) => Boolean(t && t.videoId))
        .map((t) => {
          const dl = downloadedMapRef.current.get(t.videoId);
          return dl?.localUri
            ? {
                ...t,
                streamUrl: dl.localUri,
                localUri: dl.localUri,
                artworkUrl: dl.localArtworkUri || t.artworkUrl,
              }
            : t;
        });
      if (valid.length === 0) return;

      const curQueue = queueRef.current;
      const curState = playbackStateRef.current;
      if (!curState.currentTrack || curQueue.length === 0) {
        playTrack(valid[0], valid, 0);
        return;
      }

      setQueue((prev) => {
        const existing = new Set(prev.map((t) => t.videoId));
        const unique = valid.filter((t) => !existing.has(t.videoId));
        if (unique.length === 0) return prev;
        const nextQueue = [...prev, ...unique];
        const idx = Math.max(0, expectedQueueIndexRef.current);
        VibeAudio.updateUpcomingQueue(nextQueue.slice(idx + 1)).catch(() => {});
        return nextQueue;
      });
    },
    [playTrack]
  );

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => {
      const nextQueue = prev.filter((_, i) => i !== index);
      const idx = Math.max(0, expectedQueueIndexRef.current);
      VibeAudio.updateUpcomingQueue(nextQueue.slice(idx + 1)).catch(() => {});
      return nextQueue;
    });
  }, []);

  const reorderQueue = useCallback((fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    setQueue((prev) => {
      if (fromIndex < 0 || fromIndex >= prev.length || toIndex < 0 || toIndex >= prev.length) {
        return prev;
      }
      const updated = [...prev];
      const [moved] = updated.splice(fromIndex, 1);
      updated.splice(toIndex, 0, moved);
      const idx = Math.max(0, expectedQueueIndexRef.current);
      VibeAudio.updateUpcomingQueue(updated.slice(idx + 1)).catch(() => {});
      return updated;
    });
  }, []);

  const clearQueue = useCallback(() => {
    const curTrack = playbackStateRef.current.currentTrack;
    if (curTrack) {
      setQueue([curTrack]);
      setPlaybackState((prev) => ({ ...prev, queueIndex: 0 }));
      expectedQueueIndexRef.current = 0;
      VibeAudio.updateUpcomingQueue([]).catch(() => {});
    } else {
      setQueue([]);
      VibeAudio.updateUpcomingQueue([]).catch(() => {});
    }
  }, []);

  // Internal offline download (Spotify-style)
  const downloadTrack = useCallback(
    async (track: Track, silent: boolean = false) => {
      if (downloadingIds.has(track.videoId)) return;

      // 1. Immediately update UI state to "downloading" with a progress indicator
      setDownloadingIds((prev) => new Set(prev).add(track.videoId));
      if (!silent) {
        showToast(`Downloading "${track.title}"...`);
      }

      try {
        await ensureDownloadDirectories();

        const queryTerm = `${track.artist || ''} - ${track.title || ''}`;
        const safeFileId = String(track.videoId).replace(/[^a-zA-Z0-9_-]/g, '_');
        const localAudioPath = `${AUDIO_DIR}${safeFileId}.m4a`;

        // Prefer native OkHttp downloader when available in the native module
        let audioSaved = false;
        if (VibeAudio.hasNativeDownloader()) {
          audioSaved = await VibeAudio.downloadAudio(track.videoId, queryTerm, localAudioPath);
        }

        // Fallback JS downloader via expo-file-system with HTTP status & file size verification
        if (!audioSaved) {
          const freshStreamUrl = await VibeAudio.resolveAudioStream(track.videoId, queryTerm);
          if (!freshStreamUrl || freshStreamUrl.includes('localhost') || freshStreamUrl.includes('127.0.0.1')) {
            throw new Error('Offline download unavailable right now');
          }

          const headers = await VibeAudio.getStreamHeaders(freshStreamUrl);
          const audioResumable = FileSystem.createDownloadResumable(
            freshStreamUrl,
            localAudioPath,
            Object.keys(headers).length > 0 ? { headers } : undefined
          );
          const audioResult = await audioResumable.downloadAsync();
          if (!audioResult || !audioResult.uri || (audioResult.status && audioResult.status >= 400)) {
            await FileSystem.deleteAsync(localAudioPath, { idempotent: true }).catch(() => {});
            throw new Error('Download rejected by audio source');
          }
          const savedInfo = await FileSystem.getInfoAsync(localAudioPath);
          if (!savedInfo.exists || (typeof (savedInfo as any).size === 'number' && (savedInfo as any).size < 16384)) {
            await FileSystem.deleteAsync(localAudioPath, { idempotent: true }).catch(() => {});
            throw new Error('Downloaded file was incomplete');
          }
        }

        // Download thumbnail image to covers/${safeFileId}.jpg (skip mosaic.scdn.co)
        let localArtworkPath: string | undefined = undefined;
        let artCandidate = track.artworkUrl || '';
        if (artCandidate.toLowerCase().includes('mosaic.scdn.co')) {
          artCandidate =
            track.videoId.length === 11 && !track.videoId.startsWith('sp_')
              ? `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`
              : '';
        }
        if (artCandidate && (artCandidate.startsWith('http://') || artCandidate.startsWith('https://'))) {
          try {
            const coverPath = `${COVERS_DIR}${safeFileId}.jpg`;
            const coverResumable = FileSystem.createDownloadResumable(artCandidate, coverPath);
            const coverResult = await coverResumable.downloadAsync();
            if (coverResult && coverResult.uri && (!coverResult.status || coverResult.status < 400)) {
              localArtworkPath = coverResult.uri;
            }
          } catch (artErr) {
            console.warn('Failed to cache artwork locally, proceeding with audio', artErr);
          }
        }

        // Cache synced/plain lyrics locally so offline playback needs zero network calls
        let localLyricsPath: string | undefined = undefined;
        try {
          const fetchedLyrics = await getTrackLyrics(track.artist, track.title, track.durationSec);
          if (fetchedLyrics && (fetchedLyrics.synced?.length || fetchedLyrics.plain)) {
            const lrcPath = `${LYRICS_DIR}${safeFileId}.json`;
            await FileSystem.writeAsStringAsync(lrcPath, JSON.stringify(fetchedLyrics));
            localLyricsPath = lrcPath;
          }
        } catch (lrcErr) {
          console.warn('Failed to cache lyrics locally', lrcErr);
        }

        // 4. Persist track metadata, local_audio_uri, local_artwork_uri, local_lyrics_uri, and downloaded_at into SQLite
        const downloadedItem: DownloadedTrack = {
          videoId: track.videoId,
          title: track.title,
          artist: track.artist,
          artworkUrl: artCandidate,
          localUri: localAudioPath,
          localArtworkUri: localArtworkPath,
          localLyricsUri: localLyricsPath,
          durationSec: track.durationSec,
          downloadedAt: Date.now(),
        };

        await dbSaveDownloadedTrack(downloadedItem);
        await refreshDownloadedTracks();

        if (!silent) {
          showToast(`Saved "${track.title}" for offline listening`);
        }
      } catch (err: any) {
        console.error('Download error:', err);
        if (!silent) {
          showToast(toFriendlyErrorMessage(err, 'Couldn\'t download this track right now'));
        }
        throw err;
      } finally {
        setDownloadingIds((prev) => {
          const next = new Set(prev);
          next.delete(track.videoId);
          return next;
        });
      }
    },
    [downloadingIds, showToast, refreshDownloadedTracks]
  );

  const removeDownload = useCallback(
    async (videoId: string) => {
      try {
        const item = downloadedMapRef.current.get(videoId);
        if (item) {
          if (item.localUri) {
            try {
              await FileSystem.deleteAsync(item.localUri, { idempotent: true });
            } catch {}
          }
          if (item.localArtworkUri) {
            try {
              await FileSystem.deleteAsync(item.localArtworkUri, { idempotent: true });
            } catch {}
          }
          if (item.localLyricsUri) {
            try {
              await FileSystem.deleteAsync(item.localLyricsUri, { idempotent: true });
            } catch {}
          }
        }
        await dbDeleteDownloadedTrack(videoId);
        await refreshDownloadedTracks();
        showToast('Removed from offline downloads');
      } catch (e: any) {
        console.warn('Failed to remove download', e);
      }
    },
    [refreshDownloadedTracks, showToast]
  );

  const isDownloaded = useCallback((videoId: string) => {
    return downloadedMapRef.current.has(videoId);
  }, []);

  const isDownloading = useCallback(
    (videoId: string) => {
      return downloadingIds.has(videoId);
    },
    [downloadingIds]
  );

  const getDownloadedTrack = useCallback((videoId: string) => {
    return downloadedMapRef.current.get(videoId);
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
      } else if (
        key === 'pinnedPlaylistIds' ||
        key === 'pinLikedToHome' ||
        key === 'pinDownloadsToHome'
      ) {
        scheduleBackgroundCloudSync();
      }
    },
    []
  );

  const likedIdSet = useMemo(
    () => new Set(likedTracks.map((t) => t.videoId)),
    [likedTracks]
  );

  const isLiked = useCallback(
    (videoId: string) => likedIdSet.has(videoId),
    [likedIdSet]
  );

  const toggleLike = useCallback(
    async (track: Track, silent: boolean = false) => {
      if (!track?.videoId) return;
      const alreadyLiked = likedTracksRef.current.some((t) => t.videoId === track.videoId);
      if (alreadyLiked) {
        setLikedTracks((prev) => {
          const next = prev.filter((t) => t.videoId !== track.videoId);
          likedTracksRef.current = next;
          return next;
        });
        await dbRemoveLikedTrack(track.videoId).catch(() => {});
        if (!silent) showToast(`Removed "${track.title}" from Liked Songs`);
      } else {
        setLikedTracks((prev) => {
          if (prev.some((t) => t.videoId === track.videoId)) return prev;
          const next = [track, ...prev];
          likedTracksRef.current = next;
          return next;
        });
        await dbSaveLikedTrack(track).catch(() => {});
        if (!silent) showToast(`Added "${track.title}" to Liked Songs`);
      }
      scheduleBackgroundCloudSync();
    },
    [showToast]
  );

  const createPlaylist = useCallback(
    async (name: string): Promise<Playlist> => {
      const pl = await dbCreatePlaylist(name);
      await refreshPlaylists();
      scheduleBackgroundCloudSync();
      return pl;
    },
    [refreshPlaylists]
  );

  const addTrackToPlaylist = useCallback(
    async (playlistId: string, track: Track): Promise<boolean> => {
      const inserted = await dbAddTrackToPlaylist(playlistId, track);
      if (inserted) {
        await refreshPlaylists();
        scheduleBackgroundCloudSync();
      }
      return inserted;
    },
    [refreshPlaylists]
  );

  const removeTrackFromPlaylist = useCallback(
    async (playlistTrackId: string) => {
      await dbRemoveTrackFromPlaylist(playlistTrackId);
      await refreshPlaylists();
      scheduleBackgroundCloudSync();
    },
    [refreshPlaylists]
  );

  const deletePlaylist = useCallback(
    async (playlistId: string) => {
      await dbDeletePlaylist(playlistId);
      await refreshPlaylists();
      scheduleBackgroundCloudSync();
    },
    [refreshPlaylists]
  );

  const renamePlaylist = useCallback(
    async (playlistId: string, name: string) => {
      await dbRenamePlaylist(playlistId, name);
      await refreshPlaylists();
      scheduleBackgroundCloudSync();
    },
    [refreshPlaylists]
  );

  const reorderPlaylistTracks = useCallback(
    async (playlistId: string, trackIdsInOrder: string[]) => {
      await dbReorderPlaylistTracks(playlistId, trackIdsInOrder);
      await refreshPlaylists();
      scheduleBackgroundCloudSync();
    },
    [refreshPlaylists]
  );

  useEffect(() => {
    if (sleepTimerMode !== 'countdown') return;
    const timer = setInterval(() => {
      setSleepTimerRemainingSec((prev) => {
        if (prev <= 1) {
          setSleepTimerMode('off');
          userPausedRef.current = true;
          loadingUntilRef.current = 0;
          VibeAudio.pause().catch(() => {});
          setPlaybackState((p) => ({ ...p, isPlaying: false }));
          showToast('Sleep timer ended — playback paused');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [sleepTimerMode, showToast]);

  const setSleepTimerMinutes = useCallback(
    (minutes: number) => {
      const clamped = Math.round(minutes);
      if (!Number.isFinite(clamped) || clamped <= 0) {
        setSleepTimerMode('off');
        setSleepTimerRemainingSec(0);
        return;
      }
      setSleepTimerMode('countdown');
      setSleepTimerRemainingSec(clamped * 60);
      showToast(`Sleep timer set for ${clamped} min`);
    },
    [showToast]
  );

  const setSleepTimerEndOfTrack = useCallback(() => {
    setSleepTimerMode('end_of_track');
    setSleepTimerRemainingSec(0);
    VibeAudio.updateUpcomingQueue([]).catch(() => {});
    showToast('Playback will pause after this track');
  }, [showToast]);

  const cancelSleepTimer = useCallback(() => {
    setSleepTimerMode('off');
    setSleepTimerRemainingSec(0);
    const idx = Math.max(0, expectedQueueIndexRef.current);
    VibeAudio.updateUpcomingQueue(queueRef.current.slice(idx + 1)).catch(() => {});
    showToast('Sleep timer cancelled');
  }, [showToast]);

  return (
    <PlayerContext.Provider
      value={{
        playbackState,
        queue,
        settings,
        recents,
        playlists,
        likedTracks,
        isLiked,
        toggleLike,
        refreshLikedTracks,
        downloadedTracks,
        downloadingIds,
        isTrackLoading,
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
        addMultipleToQueue,
        removeFromQueue,
        reorderQueue,
        clearQueue,
        downloadTrack,
        removeDownload,
        isDownloaded,
        isDownloading,
        getDownloadedTrack,
        updateSettings,
        refreshRecents,
        clearRecentTracks,
        refreshPlaylists,
        createPlaylist,
        addTrackToPlaylist,
        removeTrackFromPlaylist,
        deletePlaylist,
        renamePlaylist,
        reorderPlaylistTracks,
        sleepTimerMode,
        sleepTimerRemainingSec,
        setSleepTimerMinutes,
        setSleepTimerEndOfTrack,
        cancelSleepTimer,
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
