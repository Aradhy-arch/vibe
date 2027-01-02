import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { audioEngine } from '../services/audioEngine';
import {
  applySnapshotLocally,
  inspectCloudConflict,
  isCloudSyncBusy,
  mergeSnapshots,
  pushSnapshotToCloud,
  signInWithGoogleOAuth,
  signOutFromCloud,
  syncWithCloud,
} from '../services/cloudSyncService';
import {
  clearCloudConflictResolved,
  clearDismissedTracksLocally,
  clearStoredRecentTracks,
  dismissTrackLocally,
  getCloudConflictResolved,
  isOnboardingDone,
  loadDisplayName,
  loadDownloadedTracks,
  loadLastSyncedAt,
  loadLikedTracks,
  loadNewYearTheme,
  loadPinnedPlaylistIds,
  loadPlaylists,
  loadQueueState,
  loadRecentTracks,
  loadSeekStep,
  loadSmartAudioMatch,
  loadVolume,
  markCloudConflictResolved,
  markOnboardingDone,
  recordSwipePreferenceLocally,
  restoreLargeCollectionsFromIdbIfEmpty,
  saveDisplayName,
  saveDownloadedTracks,
  saveLikedTracks,
  saveNewYearTheme,
  saveOnboardingPrefsLocally,
  savePinnedPlaylistIds,
  savePlaylists,
  saveQueueState,
  saveRecentTracks,
  saveSeekStep,
  saveSmartAudioMatch,
  saveVolume,
  seedPreferenceWeightsLocally,
  undismissTrackLocally,
} from '../services/storage';
import { buildProxyStreamUrl, getRecommendations } from '../services/streamService';
import { supabase } from '../services/supabaseClient';
import {
  ActiveTab,
  CloudBackupSnapshot,
  CloudSyncStatus,
  DOWNLOADS_PLAYLIST_ID,
  DownloadedTrack,
  LIKED_PLAYLIST_ID,
  LikedTrack,
  PlaybackProgressState,
  PlaybackState,
  Playlist,
  RecentTrack,
  SeekStep,
  SleepTimerMode,
  ToastData,
  Track,
} from '../types';
import { toFriendlyErrorMessage } from '../utils/errorMessages';
import { getActiveEvent } from '../utils/eventCycler';

export type NowPlayingPanel = 'art' | 'lyrics' | 'queue';

export interface NavRestorePayload {
  tab: ActiveTab;
  playlistId: string | null;
  nowPlaying: boolean;
  settings: boolean;
  lyrics: boolean;
  queue: boolean;
}

interface OnboardingCompletionPayload {
  displayName: string;
  preferredLanguages: string[];
  preferredArtists: string[];
  preferredGenres: string[];
}

interface PlayerContextValue {
  hasCompletedOnboarding: boolean;
  completeOnboarding: (payload: OnboardingCompletionPayload) => void;
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  selectedPlaylistId: string | null;
  openPlaylist: (id: string | null) => void;
  restoreNavState: (state: NavRestorePayload) => void;
  playback: PlaybackState;
  playlists: Playlist[];
  likedTracks: LikedTrack[];
  downloadedTracks: DownloadedTrack[];
  pinnedPlaylistIds: string[];
  recentTracks: RecentTrack[];
  newYearTheme: boolean;
  toggleNewYearTheme: () => void;
  seekStep: SeekStep;
  setSeekStep: (step: SeekStep) => void;
  smartAudioMatch: boolean;
  toggleSmartAudioMatch: () => void;
  displayName: string;
  setDisplayName: (name: string) => void;
  cloudUser: { id: string; email: string | null } | null;
  lastSyncedAt: string | null;
  isSyncing: boolean;
  cloudSyncStatus: CloudSyncStatus;
  cloudConflict: { userId: string; local: CloudBackupSnapshot; cloud: CloudBackupSnapshot } | null;
  resolveCloudConflictMerge: (chosenName: string) => Promise<void>;
  resolveCloudConflictUseCloud: () => Promise<void>;
  cancelCloudConflict: () => Promise<void>;
  isNowPlayingOpen: boolean;
  setNowPlayingOpen: (open: boolean) => void;
  nowPlayingPanel: NowPlayingPanel;
  setNowPlayingPanel: (panel: NowPlayingPanel) => void;
  isLyricsOpen: boolean;
  setLyricsOpen: (open: boolean) => void;
  isQueueOpen: boolean;
  setQueueOpen: (open: boolean) => void;
  isSettingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  toastData: ToastData | null;
  showToast: (msg: string, actionLabel?: string, onAction?: () => void) => void;
  hideToast: () => void;
  playTrack: (track: Track, queueList?: Track[], index?: number) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  playNext: () => Promise<void>;
  playPrevious: () => Promise<void>;
  seekToMs: (ms: number) => void;
  quickSeek: (direction: 'forward' | 'backward') => void;
  setVolume: (vol: number) => void;
  toggleLoop: () => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  sleepTimerMode: SleepTimerMode;
  sleepTimerRemainingSec: number;
  setSleepTimerMinutes: (minutes: number) => void;
  setSleepTimerEndOfTrack: () => void;
  cancelSleepTimer: () => void;
  isLiked: (videoId: string) => boolean;
  toggleLike: (track: Track, silent?: boolean) => void;
  isDownloaded: (videoId: string) => boolean;
  downloadTrack: (track: Track, silent?: boolean) => void;
  removeDownload: (videoId: string) => void;
  isPlaylistPinned: (id: string) => boolean;
  togglePinPlaylist: (id: string) => void;
  recordSwipe: (track: Track, isPositive: boolean, dismiss: boolean) => void;
  undoSwipeDismiss: (videoId: string) => void;
  clearRecentTracks: () => void;
  resetDismissedRecommendations: () => void;
  createPlaylist: (name: string, initialTracks?: Track[]) => Playlist;
  renamePlaylist: (id: string, name: string) => void;
  deletePlaylist: (id: string) => void;
  addTrackToPlaylist: (playlistId: string, track: Track) => boolean;
  removeTrackFromPlaylist: (playlistId: string, videoId: string) => void;
  reorderPlaylistTracks: (playlistId: string, fromIndex: number, toIndex: number) => void;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  triggerCloudSync: (mode?: 'merge' | 'push' | 'pull', silent?: boolean) => Promise<void>;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);
const PlaybackProgressContext = createContext<PlaybackProgressState>({
  positionMs: 0,
  durationMs: 0,
});

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialQueue = useMemo(() => loadQueueState(), []);
  const initialVol = useMemo(() => loadVolume(), []);

  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean>(() =>
    isOnboardingDone()
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);

  const [playlists, setPlaylists] = useState<Playlist[]>(() => loadPlaylists());
  const [likedTracks, setLikedTracks] = useState<LikedTrack[]>(() => loadLikedTracks());
  const [downloadedTracks, setDownloadedTracks] = useState<DownloadedTrack[]>(() =>
    loadDownloadedTracks()
  );
  const [pinnedPlaylistIds, setPinnedPlaylistIds] = useState<string[]>(() =>
    loadPinnedPlaylistIds()
  );
  const [recentTracks, setRecentTracks] = useState<RecentTrack[]>(() => loadRecentTracks());

  const [newYearTheme, setNewYearTheme] = useState<boolean>(() => loadNewYearTheme());
  const [seekStep, setSeekStepState] = useState<SeekStep>(() => loadSeekStep());
  const [smartAudioMatch, setSmartAudioMatchState] = useState<boolean>(() =>
    loadSmartAudioMatch()
  );
  const [displayName, setDisplayNameState] = useState<string>(() => loadDisplayName());
  const [cloudUser, setCloudUser] = useState<{ id: string; email: string | null } | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => loadLastSyncedAt());
  const [isSyncing, setIsSyncing] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>(() =>
    loadLastSyncedAt() ? 'synced' : 'idle'
  );
  const [cloudConflict, setCloudConflict] = useState<{
    userId: string;
    local: CloudBackupSnapshot;
    cloud: CloudBackupSnapshot;
  } | null>(null);

  const [isNowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [nowPlayingPanel, setNowPlayingPanel] = useState<NowPlayingPanel>('art');
  const [isLyricsOpen, setLyricsOpen] = useState(false);
  const [isQueueOpen, setQueueOpen] = useState(false);
  const [isSettingsOpen, setSettingsOpen] = useState(false);
  const [toastData, setToastData] = useState<ToastData | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [sleepTimerMode, setSleepTimerMode] = useState<SleepTimerMode>('off');
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState<number>(0);
  const sleepTimerModeRef = useRef<SleepTimerMode>('off');
  sleepTimerModeRef.current = sleepTimerMode;
  const sleepRemainingRef = useRef<number>(0);

  const [progress, setProgress] = useState<PlaybackProgressState>(() => ({
    positionMs: 0,
    durationMs: (initialQueue.currentTrack?.durationSec || 0) * 1000,
  }));
  const progressRef = useRef<PlaybackProgressState>(progress);
  progressRef.current = progress;

  const [playback, setPlayback] = useState<PlaybackState>(() => ({
    isPlaying: false,
    isLoading: false,
    currentTrack: initialQueue.currentTrack,
    queue: initialQueue.queue,
    queueIndex: initialQueue.queueIndex,
    volume: initialVol,
    loopMode: false,
    errorMessage: null,
  }));

  const playbackRef = useRef(playback);
  playbackRef.current = playback;
  const syncTimerRef = useRef<number | null>(null);
  const checkedConflictUserRef = useRef<string | null>(null);

  const updateCloudUser = useCallback((next: { id: string; email: string | null } | null) => {
    setCloudUser((prev) => {
      if (prev === null && next === null) return prev;
      if (prev && next && prev.id === next.id && prev.email === next.email) return prev;
      return next;
    });
  }, []);

  const hideToast = useCallback(() => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToastData(null);
  }, []);

  const showToast = useCallback((message: string, actionLabel?: string, onAction?: () => void) => {
    setToastData({ message, actionLabel, onAction });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastData(null);
    }, 3800);
  }, []);

  useEffect(() => {
    const activeEvent = getActiveEvent();
    const themeAttr = newYearTheme && activeEvent.id === 'new_year' ? 'new-year' : 'mocha';
    const eventAttr = newYearTheme ? activeEvent.id : 'default';
    document.documentElement.setAttribute('data-theme', themeAttr);
    document.documentElement.setAttribute('data-event', eventAttr);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', '#11111B');
    }
  }, [newYearTheme]);

  // IndexedDB fallback hydration only if localStorage was empty (never overwrites populated data)
  useEffect(() => {
    let active = true;
    void restoreLargeCollectionsFromIdbIfEmpty().then((restored) => {
      if (!active) return;
      if (restored.playlists && restored.playlists.length > 0) {
        setPlaylists((prev) => (prev.length === 0 ? restored.playlists! : prev));
      }
      if (restored.likedTracks && restored.likedTracks.length > 0) {
        setLikedTracks((prev) => (prev.length === 0 ? restored.likedTracks! : prev));
      }
      if (restored.downloadedTracks && restored.downloadedTracks.length > 0) {
        setDownloadedTracks((prev) => (prev.length === 0 ? restored.downloadedTracks! : prev));
      }
      if (restored.recentTracks && restored.recentTracks.length > 0) {
        setRecentTracks((prev) => (prev.length === 0 ? restored.recentTracks! : prev));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    audioEngine.setVolume(initialVol);
  }, [initialVol]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      audioEngine.destroy();
    };
  }, []);

  useEffect(() => {
    if (sleepTimerMode !== 'countdown') return;
    const interval = window.setInterval(() => {
      const next = sleepRemainingRef.current - 1;
      sleepRemainingRef.current = Math.max(0, next);
      if (next <= 0) {
        window.clearInterval(interval);
        audioEngine.pause();
        setSleepTimerRemainingSec(0);
        setSleepTimerMode('off');
        showToast('Sleep timer ended — playback paused');
      } else {
        setSleepTimerRemainingSec(next);
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [sleepTimerMode, showToast]);

  const setSleepTimerMinutes = useCallback(
    (minutes: number) => {
      const clamped = Math.max(1, Math.min(480, Math.round(minutes)));
      const secs = clamped * 60;
      sleepRemainingRef.current = secs;
      setSleepTimerMode('countdown');
      setSleepTimerRemainingSec(secs);
      showToast(`Sleep timer set for ${clamped} min`);
    },
    [showToast]
  );

  const setSleepTimerEndOfTrack = useCallback(() => {
    sleepRemainingRef.current = 0;
    setSleepTimerMode('end_of_track');
    setSleepTimerRemainingSec(0);
    showToast('Playback will pause after this track');
  }, [showToast]);

  const cancelSleepTimer = useCallback(() => {
    sleepRemainingRef.current = 0;
    setSleepTimerMode('off');
    setSleepTimerRemainingSec(0);
    showToast('Sleep timer turned off');
  }, [showToast]);

  const completeOnboarding = useCallback((payload: OnboardingCompletionPayload) => {
    const cleanName = payload.displayName.trim();
    if (cleanName) {
      saveDisplayName(cleanName);
      setDisplayNameState(cleanName);
    }
    saveOnboardingPrefsLocally({
      hasCompletedOnboarding: true,
      preferredLanguages: payload.preferredLanguages,
      preferredArtists: payload.preferredArtists,
      preferredGenres: payload.preferredGenres,
    });
    seedPreferenceWeightsLocally(payload.preferredArtists, payload.preferredGenres);
    markOnboardingDone();
    setHasCompletedOnboarding(true);
  }, []);

  const recordRecent = useCallback((track: Track) => {
    setRecentTracks((prev) => {
      const next: RecentTrack[] = [
        { ...track, playedAt: Date.now() },
        ...prev.filter((t) => t.videoId !== track.videoId),
      ].slice(0, 30);
      saveRecentTracks(next);
      return next;
    });
  }, []);

  const playTrack = useCallback(
    async (track: Track, queueList?: Track[], index?: number) => {
      const nextQueue = queueList && queueList.length > 0 ? queueList : [track];
      const nextIndex =
        typeof index === 'number' && index >= 0 && index < nextQueue.length ? index : 0;

      const nextDurMs = (track.durationSec || 0) * 1000;
      progressRef.current = { positionMs: 0, durationMs: nextDurMs };
      setProgress({ positionMs: 0, durationMs: nextDurMs });

      setPlayback((prev) => ({
        ...prev,
        currentTrack: track,
        queue: nextQueue,
        queueIndex: nextIndex,
        errorMessage: null,
      }));
      saveQueueState(nextQueue, nextIndex, track);
      recordRecent(track);
      try {
        await audioEngine.loadAndPlay(track);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Couldn't play this track";
        setPlayback((prev) => ({
          ...prev,
          isLoading: false,
          isPlaying: false,
          errorMessage: msg,
        }));
        showToast(msg);
      }
    },
    [recordRecent, showToast]
  );

  const playNext = useCallback(async () => {
    const { queue, queueIndex, loopMode, currentTrack } = playbackRef.current;
    if (queue.length === 0) return;

    if (queueIndex + 1 < queue.length) {
      const nextIdx = queueIndex + 1;
      await playTrack(queue[nextIdx], queue, nextIdx);
      return;
    }

    if (loopMode && queue.length > 0) {
      await playTrack(queue[0], queue, 0);
      return;
    }

    const excluded = new Set(queue.map((t) => t.videoId));
    if (currentTrack?.videoId) excluded.add(currentTrack.videoId);
    const recs = await getRecommendations(currentTrack?.videoId, excluded);
    const nextRec = recs[0];
    if (nextRec) {
      const updatedQueue = [...queue, nextRec];
      await playTrack(nextRec, updatedQueue, queue.length);
    } else if (currentTrack) {
      audioEngine.pause();
      setPlayback((prev) => (prev.isPlaying ? { ...prev, isPlaying: false } : prev));
    }
  }, [playTrack]);

  const playPrevious = useCallback(async () => {
    const { queue, queueIndex, currentTrack } = playbackRef.current;
    if (progressRef.current.positionMs > 3000) {
      audioEngine.seekToMs(0);
      return;
    }
    if (queueIndex > 0 && queue[queueIndex - 1]) {
      const prevIdx = queueIndex - 1;
      await playTrack(queue[prevIdx], queue, prevIdx);
      return;
    }
    if (queue.length <= 1) {
      const prevRecent = loadRecentTracks().find((r) => r.videoId !== currentTrack?.videoId);
      if (prevRecent) {
        const newQueue = currentTrack ? [prevRecent, currentTrack] : [prevRecent];
        await playTrack(prevRecent, newQueue, 0);
        return;
      }
    }
    audioEngine.seekToMs(0);
  }, [playTrack]);

  const playNextRef = useRef(playNext);
  playNextRef.current = playNext;
  const playPreviousRef = useRef(playPrevious);
  playPreviousRef.current = playPrevious;
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  useEffect(() => {
    audioEngine.setCallbacks({
      onTimeUpdate: (positionMs, durationMs) => {
        setProgress((prev) => {
          if (prev.positionMs === positionMs && prev.durationMs === durationMs) {
            return prev;
          }
          const next = { positionMs, durationMs };
          progressRef.current = next;
          return next;
        });
      },
      onPlayStateChange: (isPlaying) => {
        setPlayback((prev) => (prev.isPlaying === isPlaying ? prev : { ...prev, isPlaying }));
      },
      onLoadingChange: (isLoading) => {
        setPlayback((prev) => (prev.isLoading === isLoading ? prev : { ...prev, isLoading }));
      },
      onEnded: () => {
        if (sleepTimerModeRef.current === 'end_of_track') {
          sleepRemainingRef.current = 0;
          setSleepTimerMode('off');
          setSleepTimerRemainingSec(0);
          audioEngine.pause();
          setPlayback((prev) => (prev.isPlaying ? { ...prev, isPlaying: false } : prev));
          showToastRef.current('Sleep timer ended — playback paused');
          return;
        }
        const { loopMode, queue } = playbackRef.current;
        if (loopMode && queue.length === 1) {
          audioEngine.seekToMs(0);
          void audioEngine.play(playbackRef.current.currentTrack || undefined);
        } else {
          void playNextRef.current();
        }
      },
      onError: (msg) => {
        const displayError =
          msg && msg.trim().length > 0 && msg.trim().length <= 64
            ? msg.trim()
            : toFriendlyErrorMessage(
                msg,
                "Couldn't play this track right now. Please try again."
              );
        setPlayback((prev) =>
          prev.errorMessage === displayError ? prev : { ...prev, errorMessage: displayError }
        );
        showToastRef.current(displayError);
      },
      onNext: () => {
        void playNextRef.current();
      },
      onPrevious: () => {
        void playPreviousRef.current();
      },
      getFallbackTrack: () => playbackRef.current.currentTrack,
    });
  }, []);

  const togglePlayPause = useCallback(async () => {
    const { currentTrack, isPlaying } = playbackRef.current;
    try {
      await audioEngine.togglePlay(currentTrack || undefined, isPlaying);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Playback control failed';
      setPlayback((prev) => ({
        ...prev,
        isLoading: false,
        isPlaying: false,
        errorMessage: msg,
      }));
      showToast(msg);
    }
  }, [showToast]);

  const seekToMs = useCallback((ms: number) => {
    audioEngine.seekToMs(ms);
    setProgress((prev) => {
      const next = { ...prev, positionMs: ms };
      progressRef.current = next;
      return next;
    });
  }, []);

  const quickSeek = useCallback(
    (direction: 'forward' | 'backward') => {
      const { positionMs, durationMs } = progressRef.current;
      const stepMs = seekStep * 1000;
      const maxDur = Math.max(durationMs, 10000);
      const target =
        direction === 'forward'
          ? Math.min(positionMs + stepMs, maxDur)
          : Math.max(positionMs - stepMs, 0);
      seekToMs(target);
    },
    [seekStep, seekToMs]
  );

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.min(1, Math.max(0, vol));
    audioEngine.setVolume(clamped);
    saveVolume(clamped);
    setPlayback((prev) => (prev.volume === clamped ? prev : { ...prev, volume: clamped }));
  }, []);

  const toggleLoop = useCallback(() => {
    setPlayback((prev) => {
      const next = !prev.loopMode;
      audioEngine.setLoop(next && prev.queue.length <= 1);
      return { ...prev, loopMode: next };
    });
  }, []);

  const addToQueue = useCallback(
    (track: Track) => {
      const cur = playbackRef.current;
      if (!cur.currentTrack || cur.queue.length === 0) {
        void playTrack(track, [track], 0);
        showToast(`Playing "${track.title}"`);
        return;
      }
      setPlayback((prev) => {
        const idx = Math.max(0, Math.min(prev.queueIndex, prev.queue.length - 1));
        const nextQueue = [...prev.queue.slice(0, idx + 1), track, ...prev.queue.slice(idx + 1)];
        saveQueueState(nextQueue, idx, prev.currentTrack);
        return { ...prev, queue: nextQueue };
      });
      showToast(`Added "${track.title}" to Up Next`);
    },
    [playTrack, showToast]
  );

  const removeFromQueue = useCallback((index: number) => {
    setPlayback((prev) => {
      const nextQueue = prev.queue.filter((_, i) => i !== index);
      let nextIndex = prev.queueIndex;
      if (index < prev.queueIndex) nextIndex = Math.max(0, nextIndex - 1);
      else if (index === prev.queueIndex) nextIndex = Math.min(nextIndex, nextQueue.length - 1);
      if (nextQueue.length === 0) nextIndex = -1;
      const nextCurrent = nextIndex >= 0 ? nextQueue[nextIndex] : null;
      saveQueueState(nextQueue, nextIndex, nextCurrent);
      return { ...prev, queue: nextQueue, queueIndex: nextIndex, currentTrack: nextCurrent };
    });
  }, []);

  const reorderQueue = useCallback((fromIndex: number, toIndex: number) => {
    setPlayback((prev) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.queue.length ||
        toIndex >= prev.queue.length ||
        fromIndex === toIndex
      ) {
        return prev;
      }
      const nextQueue = [...prev.queue];
      const [moved] = nextQueue.splice(fromIndex, 1);
      nextQueue.splice(toIndex, 0, moved);
      let nextIndex = prev.queueIndex;
      if (fromIndex === prev.queueIndex) {
        nextIndex = toIndex;
      } else if (fromIndex < prev.queueIndex && toIndex >= prev.queueIndex) {
        nextIndex = Math.max(0, prev.queueIndex - 1);
      } else if (fromIndex > prev.queueIndex && toIndex <= prev.queueIndex) {
        nextIndex = prev.queueIndex + 1;
      }
      saveQueueState(nextQueue, nextIndex, prev.currentTrack);
      return { ...prev, queue: nextQueue, queueIndex: nextIndex };
    });
  }, []);

  const clearQueue = useCallback(() => {
    setPlayback((prev) => {
      const nextQueue = prev.currentTrack ? [prev.currentTrack] : [];
      const nextIndex = prev.currentTrack ? 0 : -1;
      saveQueueState(nextQueue, nextIndex, prev.currentTrack);
      return { ...prev, queue: nextQueue, queueIndex: nextIndex };
    });
    showToast('Cleared upcoming queue');
  }, [showToast]);

  const cloudUserIdRef = useRef<string | null>(null);
  cloudUserIdRef.current = cloudUser?.id || null;

  const scheduleCloudSync = useCallback(() => {
    if (!cloudUserIdRef.current) return;
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(async () => {
      if (!cloudUserIdRef.current) return;
      if (isCloudSyncBusy()) {
        scheduleCloudSync();
        return;
      }
      setCloudSyncStatus('syncing');
      try {
        const res = await syncWithCloud('push');
        setLastSyncedAt(res.syncedAt);
        setCloudSyncStatus('synced');
      } catch {
        setCloudSyncStatus('error');
      }
    }, 1500);
  }, []);

  const triggerCloudSync = useCallback(
    async (mode: 'merge' | 'push' | 'pull' = 'merge', silent = false) => {
      setIsSyncing(true);
      setCloudSyncStatus('syncing');
      try {
        const res = await syncWithCloud(mode);
        setPlaylists((prev) =>
          res.playlists.length > 0 || prev.length === 0 ? res.playlists : prev
        );
        setLikedTracks((prev) =>
          res.likedTracks.length > 0 || prev.length === 0 ? res.likedTracks : prev
        );
        if (res.recentTracks.length > 0) {
          setRecentTracks(res.recentTracks);
        }
        if (res.pinnedPlaylistIds.length > 0) {
          setPinnedPlaylistIds((prev) =>
            Array.from(new Set([...prev, ...res.pinnedPlaylistIds]))
          );
        }
        if (res.displayName) setDisplayNameState(res.displayName);
        setLastSyncedAt(res.syncedAt);
        setCloudSyncStatus('synced');
        updateCloudUser({ id: res.userId, email: res.email });
        if (!silent) showToast('Cloud Save synced');
      } catch (err) {
        setCloudSyncStatus('error');
        if (!silent) {
          showToast(toFriendlyErrorMessage(err, 'Cloud sync failed. Please try again.'));
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [showToast, updateCloudUser]
  );

  const handleSignedInSession = useCallback(
    async (userId: string, email: string | null) => {
      updateCloudUser({ id: userId, email });
      if (checkedConflictUserRef.current === userId) return;
      checkedConflictUserRef.current = userId;
      try {
        const res = await inspectCloudConflict(userId);
        if (res.status === 'conflict') {
          setCloudConflict({ userId, local: res.local, cloud: res.cloud });
          return;
        }
        if (res.status === 'already_synced') {
          setLastSyncedAt(res.syncedAt);
          setCloudSyncStatus('synced');
          return;
        }
        if (res.status === 'already_resolved') {
          setCloudSyncStatus(loadLastSyncedAt() ? 'synced' : 'idle');
          return;
        }
        markCloudConflictResolved(
          userId,
          res.status === 'restore_cloud' ? (res.cloud.updated_at ?? null) : null
        );
        await triggerCloudSync('merge', true);
      } catch {
        checkedConflictUserRef.current = null;
      }
    },
    [triggerCloudSync, updateCloudUser]
  );

  const resolveCloudConflictMerge = useCallback(
    async (chosenName: string) => {
      if (!cloudConflict) return;
      setIsSyncing(true);
      setCloudSyncStatus('syncing');
      try {
        const merged = mergeSnapshots(cloudConflict.local, cloudConflict.cloud, chosenName);
        const nowIso = await pushSnapshotToCloud(cloudConflict.userId, merged);
        const applied = applySnapshotLocally(merged, nowIso, { allowEmptyOverwrite: true });
        setPlaylists(applied.playlists);
        setLikedTracks(applied.likedTracks);
        if (applied.recentTracks.length > 0) setRecentTracks(applied.recentTracks);
        setPinnedPlaylistIds(applied.pinnedPlaylistIds);
        if (applied.displayName) setDisplayNameState(applied.displayName);
        setLastSyncedAt(nowIso);
        setCloudSyncStatus('synced');
        markCloudConflictResolved(cloudConflict.userId, nowIso);
        setCloudConflict(null);
        markOnboardingDone();
        setHasCompletedOnboarding(true);
        showToast('Profiles merged & synced');
      } finally {
        setIsSyncing(false);
      }
    },
    [cloudConflict, showToast]
  );

  const resolveCloudConflictUseCloud = useCallback(async () => {
    if (!cloudConflict) return;
    setIsSyncing(true);
    setCloudSyncStatus('syncing');
    try {
      const nowIso = cloudConflict.cloud.updated_at || new Date().toISOString();
      const applied = applySnapshotLocally(cloudConflict.cloud, nowIso, {
        allowEmptyOverwrite: true,
      });
      setPlaylists(applied.playlists);
      setLikedTracks(applied.likedTracks);
      if (applied.recentTracks.length > 0) setRecentTracks(applied.recentTracks);
      setPinnedPlaylistIds(applied.pinnedPlaylistIds);
      if (applied.displayName) setDisplayNameState(applied.displayName);
      setLastSyncedAt(nowIso);
      setCloudSyncStatus('synced');
      markCloudConflictResolved(cloudConflict.userId, cloudConflict.cloud.updated_at ?? nowIso);
      setCloudConflict(null);
      markOnboardingDone();
      setHasCompletedOnboarding(true);
      showToast('Cloud backup restored');
    } finally {
      setIsSyncing(false);
    }
  }, [cloudConflict, showToast]);

  const cancelCloudConflict = useCallback(async () => {
    if (cloudConflict) {
      markCloudConflictResolved(cloudConflict.userId, cloudConflict.cloud.updated_at ?? null);
    }
    setCloudConflict(null);
  }, [cloudConflict]);

  useEffect(() => {
    if (!supabase) return;
    let mounted = true;

    const stripOAuthUrlHash = () => {
      if (typeof window === 'undefined') return;
      const hash = window.location.hash || '';
      if (
        hash.includes('access_token=') ||
        hash.includes('refresh_token=') ||
        hash.includes('expires_in=') ||
        hash.includes('error_description=')
      ) {
        window.history.replaceState(
          window.history.state,
          '',
          window.location.pathname + window.location.search
        );
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      stripOAuthUrlHash();
      const user = data?.session?.user;
      if (user) {
        updateCloudUser({ id: user.id, email: user.email ?? null });
        if (!loadDisplayName() && user.user_metadata?.full_name) {
          const name = String(user.user_metadata.full_name).split(' ')[0];
          saveDisplayName(name);
          setDisplayNameState(name);
        }
        if (getCloudConflictResolved(user.id)) {
          checkedConflictUserRef.current = user.id;
          window.setTimeout(() => {
            if (mounted) void triggerCloudSync('merge', true);
          }, 0);
        } else {
          window.setTimeout(() => {
            if (mounted) void handleSignedInSession(user.id, user.email ?? null);
          }, 0);
        }
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      stripOAuthUrlHash();
      if (event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') {
        if (session?.user) {
          updateCloudUser({ id: session.user.id, email: session.user.email ?? null });
        }
        return;
      }
      if (session?.user) {
        if (event === 'SIGNED_IN') {
          void handleSignedInSession(session.user.id, session.user.email ?? null);
        } else {
          updateCloudUser({ id: session.user.id, email: session.user.email ?? null });
        }
      } else {
        checkedConflictUserRef.current = null;
        setCloudConflict(null);
        updateCloudUser(null);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [handleSignedInSession, triggerCloudSync, updateCloudUser]);

  const likedIdSet = useMemo(() => new Set(likedTracks.map((t) => t.videoId)), [likedTracks]);
  const downloadedIdSet = useMemo(
    () => new Set(downloadedTracks.map((t) => t.videoId)),
    [downloadedTracks]
  );
  const pinnedIdSet = useMemo(() => new Set(pinnedPlaylistIds), [pinnedPlaylistIds]);

  const isLiked = useCallback((videoId: string) => likedIdSet.has(videoId), [likedIdSet]);

  const toggleLike = useCallback(
    (track: Track, silent = false) => {
      setLikedTracks((prev) => {
        const exists = prev.some((t) => t.videoId === track.videoId);
        const next = exists
          ? prev.filter((t) => t.videoId !== track.videoId)
          : [{ ...track, likedAt: Date.now() }, ...prev];
        saveLikedTracks(next);
        if (!silent) {
          showToast(exists ? `Removed "${track.title}" from Liked` : `Liked "${track.title}"`);
        }
        return next;
      });
      scheduleCloudSync();
    },
    [scheduleCloudSync, showToast]
  );

  const isDownloaded = useCallback((videoId: string) => downloadedIdSet.has(videoId), [downloadedIdSet]);

  const downloadTrack = useCallback(
    (track: Track, silent = false) => {
      setDownloadedTracks((prev) => {
        const exists = prev.some((t) => t.videoId === track.videoId);
        if (exists) return prev;
        const next: DownloadedTrack[] = [{ ...track, downloadedAt: Date.now() }, ...prev];
        saveDownloadedTracks(next);
        if (!silent) {
          showToast(`Saved "${track.title}" to Downloads`);
        }
        return next;
      });

      // Best-effort background cache of proxy audio stream when Cache Storage is available
      const proxyUrl = buildProxyStreamUrl(track);
      if (proxyUrl && typeof caches !== 'undefined') {
        void caches
          .open('vibe-audio-downloads')
          .then((cache) => cache.add(proxyUrl).catch(() => {}))
          .catch(() => {});
      }
    },
    [showToast]
  );

  const removeDownload = useCallback(
    (videoId: string) => {
      setDownloadedTracks((prev) => {
        const target = prev.find((t) => t.videoId === videoId);
        const next = prev.filter((t) => t.videoId !== videoId);
        saveDownloadedTracks(next);
        if (target) {
          showToast(`Removed "${target.title}" from Downloads`);
        }
        return next;
      });
    },
    [showToast]
  );

  const isPlaylistPinned = useCallback((id: string) => pinnedIdSet.has(id), [pinnedIdSet]);

  const togglePinPlaylist = useCallback(
    (id: string) => {
      if (id === LIKED_PLAYLIST_ID || id === DOWNLOADS_PLAYLIST_ID) return;
      setPinnedPlaylistIds((prev) => {
        const exists = prev.includes(id);
        const next = exists ? prev.filter((x) => x !== id) : [id, ...prev];
        savePinnedPlaylistIds(next);
        showToast(exists ? 'Unpinned playlist from Home' : 'Pinned playlist to Home');
        return next;
      });
      scheduleCloudSync();
    },
    [scheduleCloudSync, showToast]
  );

  const recordSwipe = useCallback(
    (track: Track, isPositive: boolean, dismiss: boolean) => {
      recordSwipePreferenceLocally(track.artist, track.genre, isPositive);
      if (dismiss) dismissTrackLocally(track.videoId);
      scheduleCloudSync();
    },
    [scheduleCloudSync]
  );

  const undoSwipeDismiss = useCallback(
    (videoId: string) => {
      undismissTrackLocally(videoId);
      scheduleCloudSync();
    },
    [scheduleCloudSync]
  );

  const clearRecentTracks = useCallback(() => {
    clearStoredRecentTracks();
    setRecentTracks([]);
    showToast('Cleared recently played songs');
  }, [showToast]);

  const resetDismissedRecommendations = useCallback(() => {
    clearDismissedTracksLocally();
    scheduleCloudSync();
    showToast('Reset dismissed track history');
  }, [scheduleCloudSync, showToast]);

  const createPlaylist = useCallback(
    (name: string, initialTracks: Track[] = []): Playlist => {
      const cleanName = name.trim() || 'Untitled Playlist';
      const newPl: Playlist = {
        id: `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        createdAt: Date.now(),
        tracks: initialTracks,
      };
      setPlaylists((prev) => {
        const next = [newPl, ...prev];
        savePlaylists(next);
        return next;
      });
      scheduleCloudSync();
      return newPl;
    },
    [scheduleCloudSync]
  );

  const renamePlaylist = useCallback(
    (id: string, name: string) => {
      const clean = name.trim();
      if (!clean) return;
      setPlaylists((prev) => {
        const next = prev.map((pl) => (pl.id === id ? { ...pl, name: clean } : pl));
        savePlaylists(next);
        return next;
      });
      scheduleCloudSync();
    },
    [scheduleCloudSync]
  );

  const deletePlaylist = useCallback(
    (id: string) => {
      setPlaylists((prev) => {
        const next = prev.filter((pl) => pl.id !== id);
        savePlaylists(next);
        return next;
      });
      setPinnedPlaylistIds((prev) => {
        if (!prev.includes(id)) return prev;
        const next = prev.filter((pid) => pid !== id);
        savePinnedPlaylistIds(next);
        return next;
      });
      setSelectedPlaylistId((cur) => (cur === id ? null : cur));
      scheduleCloudSync();
      showToast('Playlist deleted');
    },
    [scheduleCloudSync, showToast]
  );

  const addTrackToPlaylist = useCallback(
    (playlistId: string, track: Track): boolean => {
      let added = false;
      setPlaylists((prev) => {
        const next = prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          if (pl.tracks.some((t) => t.videoId === track.videoId)) return pl;
          added = true;
          return { ...pl, tracks: [...pl.tracks, track] };
        });
        savePlaylists(next);
        return next;
      });
      if (added) scheduleCloudSync();
      return added;
    },
    [scheduleCloudSync]
  );

  const removeTrackFromPlaylist = useCallback(
    (playlistId: string, videoId: string) => {
      setPlaylists((prev) => {
        const next = prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          return { ...pl, tracks: pl.tracks.filter((t) => t.videoId !== videoId) };
        });
        savePlaylists(next);
        return next;
      });
      scheduleCloudSync();
      showToast('Removed track from playlist');
    },
    [scheduleCloudSync, showToast]
  );

  const reorderPlaylistTracks = useCallback(
    (playlistId: string, fromIndex: number, toIndex: number) => {
      setPlaylists((prev) => {
        const next = prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          if (
            fromIndex < 0 ||
            toIndex < 0 ||
            fromIndex >= pl.tracks.length ||
            toIndex >= pl.tracks.length ||
            fromIndex === toIndex
          ) {
            return pl;
          }
          const copy = [...pl.tracks];
          const [moved] = copy.splice(fromIndex, 1);
          copy.splice(toIndex, 0, moved);
          return { ...pl, tracks: copy };
        });
        savePlaylists(next);
        return next;
      });
      scheduleCloudSync();
    },
    [scheduleCloudSync]
  );

  const toggleNewYearTheme = useCallback(() => {
    setNewYearTheme((prev) => {
      const next = !prev;
      saveNewYearTheme(next);
      const activeEvent = getActiveEvent();
      showToast(
        next
          ? activeEvent.badgeLabel
            ? `${activeEvent.badgeLabel} theme enabled`
            : 'Seasonal theme enabled'
          : 'Classic Mocha restored'
      );
      return next;
    });
  }, [showToast]);

  const setSeekStep = useCallback((step: SeekStep) => {
    saveSeekStep(step);
    setSeekStepState(step);
  }, []);

  const toggleSmartAudioMatch = useCallback(() => {
    setSmartAudioMatchState((prev) => {
      const next = !prev;
      saveSmartAudioMatch(next);
      return next;
    });
  }, []);

  const setDisplayName = useCallback(
    (name: string) => {
      saveDisplayName(name);
      setDisplayNameState(name.trim());
      scheduleCloudSync();
    },
    [scheduleCloudSync]
  );

  const openPlaylist = useCallback((id: string | null) => {
    setSelectedPlaylistId(id);
    if (id) setActiveTab('library');
  }, []);

  const selectTab = useCallback((tab: ActiveTab) => {
    setActiveTab(tab);
    if (tab !== 'library') setSelectedPlaylistId(null);
  }, []);

  const restoreNavState = useCallback((state: NavRestorePayload) => {
    const normalizedTab = state.playlistId ? 'library' : state.tab;
    setActiveTab(normalizedTab);
    setSelectedPlaylistId(state.playlistId);
    setNowPlayingOpen(state.nowPlaying);
    setSettingsOpen(state.settings);
    setLyricsOpen(state.lyrics);
    setQueueOpen(state.queue);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithGoogleOAuth();
    } catch (err) {
      showToast(toFriendlyErrorMessage(err, 'Could not sign in right now.'));
    }
  }, [showToast]);

  const signOut = useCallback(async () => {
    const uid = cloudUser?.id;
    await signOutFromCloud();
    if (uid) clearCloudConflictResolved(uid);
    checkedConflictUserRef.current = null;
    setCloudConflict(null);
    updateCloudUser(null);
    setLastSyncedAt(null);
    setCloudSyncStatus('idle');
    showToast('Signed out — local data kept');
  }, [cloudUser?.id, showToast, updateCloudUser]);

  const contextValue = useMemo<PlayerContextValue>(
    () => ({
      hasCompletedOnboarding,
      completeOnboarding,
      activeTab,
      setActiveTab: selectTab,
      selectedPlaylistId,
      openPlaylist,
      restoreNavState,
      playback,
      playlists,
      likedTracks,
      downloadedTracks,
      pinnedPlaylistIds,
      recentTracks,
      newYearTheme,
      toggleNewYearTheme,
      seekStep,
      setSeekStep,
      smartAudioMatch,
      toggleSmartAudioMatch,
      displayName,
      setDisplayName,
      cloudUser,
      lastSyncedAt,
      isSyncing,
      cloudSyncStatus,
      cloudConflict,
      resolveCloudConflictMerge,
      resolveCloudConflictUseCloud,
      cancelCloudConflict,
      isNowPlayingOpen,
      setNowPlayingOpen,
      nowPlayingPanel,
      setNowPlayingPanel,
      isLyricsOpen,
      setLyricsOpen,
      isQueueOpen,
      setQueueOpen,
      isSettingsOpen,
      setSettingsOpen,
      toastData,
      showToast,
      hideToast,
      playTrack,
      togglePlayPause,
      playNext,
      playPrevious,
      seekToMs,
      quickSeek,
      setVolume,
      toggleLoop,
      addToQueue,
      removeFromQueue,
      reorderQueue,
      clearQueue,
      sleepTimerMode,
      sleepTimerRemainingSec,
      setSleepTimerMinutes,
      setSleepTimerEndOfTrack,
      cancelSleepTimer,
      isLiked,
      toggleLike,
      isDownloaded,
      downloadTrack,
      removeDownload,
      isPlaylistPinned,
      togglePinPlaylist,
      recordSwipe,
      undoSwipeDismiss,
      clearRecentTracks,
      resetDismissedRecommendations,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      reorderPlaylistTracks,
      signInWithGoogle,
      signOut,
      triggerCloudSync,
    }),
    [
      hasCompletedOnboarding,
      completeOnboarding,
      activeTab,
      selectTab,
      selectedPlaylistId,
      openPlaylist,
      restoreNavState,
      playback,
      playlists,
      likedTracks,
      downloadedTracks,
      pinnedPlaylistIds,
      recentTracks,
      newYearTheme,
      toggleNewYearTheme,
      seekStep,
      setSeekStep,
      smartAudioMatch,
      toggleSmartAudioMatch,
      displayName,
      setDisplayName,
      cloudUser,
      lastSyncedAt,
      isSyncing,
      cloudSyncStatus,
      cloudConflict,
      resolveCloudConflictMerge,
      resolveCloudConflictUseCloud,
      cancelCloudConflict,
      isNowPlayingOpen,
      nowPlayingPanel,
      isLyricsOpen,
      isQueueOpen,
      isSettingsOpen,
      toastData,
      showToast,
      hideToast,
      playTrack,
      togglePlayPause,
      playNext,
      playPrevious,
      seekToMs,
      quickSeek,
      setVolume,
      toggleLoop,
      addToQueue,
      removeFromQueue,
      reorderQueue,
      clearQueue,
      sleepTimerMode,
      sleepTimerRemainingSec,
      setSleepTimerMinutes,
      setSleepTimerEndOfTrack,
      cancelSleepTimer,
      isLiked,
      toggleLike,
      isDownloaded,
      downloadTrack,
      removeDownload,
      isPlaylistPinned,
      togglePinPlaylist,
      recordSwipe,
      undoSwipeDismiss,
      clearRecentTracks,
      resetDismissedRecommendations,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      reorderPlaylistTracks,
      signInWithGoogle,
      signOut,
      triggerCloudSync,
    ]
  );

  return (
    <PlayerContext.Provider value={contextValue}>
      <PlaybackProgressContext.Provider value={progress}>
        {children}
      </PlaybackProgressContext.Provider>
    </PlayerContext.Provider>
  );
};

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}

export function usePlaybackProgress(): PlaybackProgressState {
  return useContext(PlaybackProgressContext);
}
