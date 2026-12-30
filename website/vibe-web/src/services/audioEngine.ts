import { Track } from '../types';

export interface AudioEngineCallbacks {
  onTimeUpdate: (positionMs: number, durationMs: number) => void;
  onPlayStateChange: (isPlaying: boolean) => void;
  onLoadingChange: (isLoading: boolean) => void;
  onEnded: () => void;
  onError: (message: string) => void;
  onNext: () => void;
  onPrevious: () => void;
  getFallbackTrack?: () => Track | null;
}

interface YTPlayerInstance {
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy?: () => void;
}

interface YTPlayerEvent {
  target: YTPlayerInstance;
  data: number;
}

interface YTGlobal {
  Player: new (
    element: HTMLElement | string,
    options: {
      width?: number | string;
      height?: number | string;
      host?: string;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: YTPlayerEvent) => void;
        onStateChange?: (event: YTPlayerEvent) => void;
        onError?: (event: YTPlayerEvent) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YT_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const INTERNAL_SEARCH_ENDPOINT = `${(import.meta.env.VITE_STREAM_API_URL || '/api').trim().replace(/\/+$/, '')}/search`;
const YT_API_READY_TIMEOUT_MS = 12000;
const YT_PLAYER_READY_TIMEOUT_MS = 12000;
const PLAYBACK_START_TIMEOUT_MS = 14000;
const PROGRESS_POLL_INTERVAL_MS = 320;
const PROGRESS_MIN_DELTA_MS = 280;

const resolvedIdCache = new Map<string, string>();
let ytApiPromise: Promise<YTGlobal> | null = null;

function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window !== 'undefined' && window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTGlobal>((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    let settled = false;
    let pollId = 0;
    let timeoutId = 0;

    const cleanup = () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(pollId);
    };

    const finish = (yt: YTGlobal) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(yt);
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      ytApiPromise = null;
      reject(err);
    };

    timeoutId = window.setTimeout(() => {
      fail(new Error('YouTube player API timed out'));
    }, YT_API_READY_TIMEOUT_MS);

    pollId = window.setInterval(() => {
      if (window.YT?.Player) {
        finish(window.YT);
      }
    }, 100);

    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') {
        try {
          prevReady();
        } catch {
          // Ignore previous handler error
        }
      }
      if (window.YT?.Player) {
        finish(window.YT);
      } else {
        fail(new Error('YouTube player API unavailable'));
      }
    };

    if (!window.YT?.Player) {
      const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
      if (!existing) {
        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;
        script.onerror = () => {
          fail(new Error('Failed to load YouTube player script'));
        };
        document.head.appendChild(script);
      }
    }
  });

  return ytApiPromise;
}

function extractYouTubeId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (YT_ID_REGEX.test(trimmed)) return trimmed;
  const match = trimmed.match(/(?:v=|\/watch\?v=|youtu\.be\/|\/embed\/)([a-zA-Z0-9_-]{11})/);
  return match?.[1] || null;
}

function buildCleanSearchQuery(artist: string, title: string): string {
  const cleanPart = (text: string) =>
    (text || '')
      .replace(/\((?:feat\.?|ft\.?|with|explicit|deluxe|remaster(?:ed)?|\d{4}[^)]*|single|album|version|radio edit)[^)]*\)/gi, ' ')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/&amp;|&/g, ' ')
      .replace(/[-–—/|•,.;:!?'"()[\]{}]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const cleanArtist = cleanPart(artist);
  const cleanTitle = cleanPart(title);
  return `${cleanArtist} ${cleanTitle}`.trim() || `${artist} ${title}`.trim();
}

interface SearchApiItem {
  id?: string;
  videoId?: string;
  title?: string;
  artist?: string;
}

function pickBestSearchMatch(items: SearchApiItem[], track: Track): string | null {
  const candidates = items
    .map((item) => ({
      vid: extractYouTubeId(item?.videoId) || extractYouTubeId(item?.id),
      title: (item?.title || '').toLowerCase(),
      artist: (item?.artist || '').toLowerCase(),
    }))
    .filter((c): c is { vid: string; title: string; artist: string } => Boolean(c.vid));

  if (candidates.length === 0) return null;

  const titleTokens = track.title
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  const artistTokens = track.artist
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  let bestVid = candidates[0].vid;
  let bestScore = -1;

  for (const cand of candidates) {
    let score = 0;
    const combined = `${cand.artist} ${cand.title}`;
    for (const token of titleTokens) {
      if (cand.title.includes(token)) score += 3;
      else if (combined.includes(token)) score += 1;
    }
    for (const token of artistTokens) {
      if (cand.artist.includes(token) || cand.title.includes(token)) score += 2;
    }
    if (score > bestScore) {
      bestScore = score;
      bestVid = cand.vid;
    }
  }

  return bestVid;
}

function getImmediateVideoId(track: Track): string | null {
  const direct = extractYouTubeId(track.videoId);
  if (direct) return direct;
  const raw = (track.videoId || '').trim();
  const cacheKey = `${raw}::${track.artist}::${track.title}`.toLowerCase();
  return resolvedIdCache.get(cacheKey) || null;
}

async function resolveYouTubeVideoId(track: Track, externalSignal?: AbortSignal): Promise<string> {
  const immediate = getImmediateVideoId(track);
  if (immediate) return immediate;

  const raw = (track.videoId || '').trim();
  const cacheKey = `${raw}::${track.artist}::${track.title}`.toLowerCase();
  const query = buildCleanSearchQuery(track.artist, track.title);
  if (!query) {
    throw new Error('Track has no title or artist to search');
  }

  const searchUrl = `${INTERNAL_SEARCH_ENDPOINT}?q=${encodeURIComponent(query)}`;
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 10000);

  try {
    const res = await fetch(searchUrl, { signal: controller.signal });
    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      throw new Error(`Search failed (${res.status})${bodyText ? `: ${bodyText.slice(0, 80)}` : ''}`);
    }

    const data = (await res.json()) as
      | { results?: SearchApiItem[] }
      | SearchApiItem[];
    const list = Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : [];
    const matched = pickBestSearchMatch(list, track);

    if (!matched) {
      throw new Error('No playable match found for this track');
    }

    resolvedIdCache.set(cacheKey, matched);
    return matched;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(timedOut ? 'Track lookup timed out' : 'Track lookup cancelled');
    }
    throw err instanceof Error ? err : new Error('Failed to resolve playable track');
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

function describeYouTubeError(code: number): string {
  switch (code) {
    case 2:
      return 'Invalid video ID';
    case 5:
      return 'Player error (5)';
    case 100:
      return 'Track unavailable (100)';
    case 101:
    case 150:
      return 'Playback blocked by owner (150)';
    default:
      return `Playback error (${code})`;
  }
}

class AudioEngine {
  private static instance: AudioEngine | null = null;
  private player: YTPlayerInstance | null = null;
  private playerReadyPromise: Promise<YTPlayerInstance> | null = null;
  private callbacks: AudioEngineCallbacks | null = null;
  private currentTrack: Track | null = null;
  private activeVideoId: string | null = null;
  private loadToken = 0;
  private searchAbortController: AbortController | null = null;
  private progressTimer: number | null = null;
  private loadWatchdogTimer: number | null = null;
  private lastEmittedPosMs = -1;
  private lastEmittedDurMs = -1;
  private isPlayingState = false;
  private mediaSessionRegistered = false;
  private visibilityBound = false;
  private volume = 1;
  private loop = false;

  private constructor() {}

  static getInstance(): AudioEngine {
    if (!AudioEngine.instance) {
      AudioEngine.instance = new AudioEngine();
    }
    return AudioEngine.instance;
  }

  private handleVisibilityChange = (): void => {
    // Never pause or destroy YT.Player when tab becomes hidden.
    // On return to visible, resync position and playback state cleanly.
    if (document.visibilityState !== 'visible') return;
    this.syncFromPlayer();
  };

  setCallbacks(callbacks: AudioEngineCallbacks): void {
    this.callbacks = callbacks;
    this.registerMediaSessionHandlers();
    if (typeof document !== 'undefined' && !this.visibilityBound) {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
      this.visibilityBound = true;
    }
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      void this.ensurePlayer().catch(() => {
        // Pre-warm failure is retried when user hits play
      });
    }
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.player) {
      try {
        this.player.setVolume(Math.round(this.volume * 100));
        if (this.volume > 0) this.player.unMute();
      } catch {
        // Ignore player volume errors before ready
      }
    }
  }

  setLoop(loop: boolean): void {
    this.loop = loop;
  }

  private disposeCurrentPlayer(): void {
    if (this.player) {
      try {
        this.player.destroy?.();
      } catch {
        // Ignore destroy errors
      }
      this.player = null;
    }
  }

  private ensurePlayer(): Promise<YTPlayerInstance> {
    if (this.player) return Promise.resolve(this.player);
    if (this.playerReadyPromise) return this.playerReadyPromise;

    this.playerReadyPromise = new Promise<YTPlayerInstance>((resolve, reject) => {
      let settled = false;
      let createdInstance: YTPlayerInstance | null = null;

      const readyTimeout = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        this.playerReadyPromise = null;
        try {
          createdInstance?.destroy?.();
        } catch {
          // Ignore
        }
        reject(new Error('YouTube player initialization timed out'));
      }, YT_PLAYER_READY_TIMEOUT_MS);

      loadYouTubeIframeApi()
        .then((YT) => {
          if (settled) return;
          let host = document.getElementById('vibe-yt-player-host');
          if (!host) {
            host = document.createElement('div');
            host.id = 'vibe-yt-player-host';
            host.setAttribute('aria-hidden', 'true');
            host.style.position = 'fixed';
            host.style.bottom = '0';
            host.style.right = '0';
            host.style.width = '1px';
            host.style.height = '1px';
            host.style.opacity = '0.01';
            host.style.pointerEvents = 'none';
            host.style.overflow = 'hidden';
            document.body.appendChild(host);
          }

          this.disposeCurrentPlayer();
          const mountEl = document.createElement('div');
          host.innerHTML = '';
          host.appendChild(mountEl);

          createdInstance = new YT.Player(mountEl, {
            width: 1,
            height: 1,
            host: 'https://www.youtube.com',
            playerVars: {
              autoplay: 1,
              controls: 0,
              disablekb: 1,
              enablejsapi: 1,
              fs: 0,
              modestbranding: 1,
              playsinline: 1,
              rel: 0,
              origin: window.location.origin,
              widget_referrer: window.location.origin,
            },
            events: {
              onReady: (event) => {
                if (settled) {
                  try {
                    event.target.destroy?.();
                  } catch {
                    // Ignore
                  }
                  return;
                }
                settled = true;
                window.clearTimeout(readyTimeout);
                this.player = event.target;
                try {
                  event.target.setVolume(Math.round(this.volume * 100));
                  if (this.volume > 0) event.target.unMute();
                } catch {
                  // Ignore initial volume error
                }
                resolve(event.target);
              },
              onStateChange: (event) => {
                if (this.player && event.target !== this.player) return;
                this.handleStateChange(event.data);
              },
              onError: (event) => {
                if (this.player && event.target !== this.player) return;
                this.handlePlayerError(event.data);
              },
            },
          });
        })
        .catch((err) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(readyTimeout);
          this.playerReadyPromise = null;
          reject(err instanceof Error ? err : new Error('YouTube player failed to load'));
        });
    });

    return this.playerReadyPromise;
  }

  private clearLoadWatchdog(): void {
    if (this.loadWatchdogTimer !== null) {
      window.clearTimeout(this.loadWatchdogTimer);
      this.loadWatchdogTimer = null;
    }
  }

  private abortPendingSearch(): void {
    if (this.searchAbortController) {
      this.searchAbortController.abort();
      this.searchAbortController = null;
    }
  }

  private startLoadWatchdog(token: number): void {
    this.clearLoadWatchdog();
    this.loadWatchdogTimer = window.setTimeout(() => {
      this.loadWatchdogTimer = null;
      if (token !== this.loadToken) return;
      const YTState = window.YT?.PlayerState;
      const state = this.player?.getPlayerState?.();
      if (YTState && state === YTState.PLAYING) {
        this.syncFromPlayer();
        return;
      }
      this.abortPendingSearch();
      this.stopProgressPolling();
      this.isPlayingState = false;
      this.callbacks?.onLoadingChange(false);
      this.callbacks?.onPlayStateChange(false);
      this.setMediaSessionPlaybackState('paused');
      this.callbacks?.onError('Playback timed out — try again');
    }, PLAYBACK_START_TIMEOUT_MS);
  }

  private emitCurrentProgress(force = false): void {
    if (!this.player) return;
    const curSec = this.player.getCurrentTime?.();
    const durSec = this.player.getDuration?.();
    const posMs = Number.isFinite(curSec) && curSec >= 0 ? Math.round(curSec * 1000) : 0;
    const durMs =
      Number.isFinite(durSec) && durSec > 0
        ? Math.round(durSec * 1000)
        : (this.currentTrack?.durationSec || 0) * 1000;

    if (
      force ||
      Math.abs(posMs - this.lastEmittedPosMs) >= PROGRESS_MIN_DELTA_MS ||
      Math.abs(durMs - this.lastEmittedDurMs) >= 500
    ) {
      this.lastEmittedPosMs = posMs;
      this.lastEmittedDurMs = durMs;
      this.callbacks?.onTimeUpdate(posMs, durMs);
      this.updateMediaSessionPosition(posMs, durMs);
    }
  }

  private startProgressPolling(): void {
    if (this.progressTimer !== null) return;
    this.progressTimer = window.setInterval(() => {
      if (!this.player) {
        this.stopProgressPolling();
        return;
      }
      try {
        const YTState = window.YT?.PlayerState;
        const playerState = this.player.getPlayerState?.();
        if (
          YTState &&
          typeof playerState === 'number' &&
          playerState !== YTState.PLAYING &&
          playerState !== YTState.BUFFERING
        ) {
          this.stopProgressPolling();
          return;
        }
        this.emitCurrentProgress(false);
      } catch {
        this.stopProgressPolling();
      }
    }, PROGRESS_POLL_INTERVAL_MS);
  }

  private stopProgressPolling(): void {
    if (this.progressTimer !== null) {
      window.clearInterval(this.progressTimer);
      this.progressTimer = null;
    }
  }

  private syncFromPlayer(): void {
    if (!this.player || !this.activeVideoId) return;
    const YTState = window.YT?.PlayerState;
    if (!YTState) return;
    try {
      const state = this.player.getPlayerState?.();
      this.emitCurrentProgress(true);

      if (state === YTState.PLAYING) {
        this.clearLoadWatchdog();
        this.isPlayingState = true;
        this.callbacks?.onLoadingChange(false);
        this.callbacks?.onPlayStateChange(true);
        this.setMediaSessionPlaybackState('playing');
        this.startProgressPolling();
      } else if (state === YTState.PAUSED || state === YTState.CUED) {
        this.stopProgressPolling();
        this.isPlayingState = false;
        this.callbacks?.onLoadingChange(false);
        this.callbacks?.onPlayStateChange(false);
        this.setMediaSessionPlaybackState('paused');
      } else if (state === YTState.BUFFERING) {
        this.callbacks?.onLoadingChange(true);
      } else if (state === YTState.ENDED) {
        this.stopProgressPolling();
        this.isPlayingState = false;
        this.callbacks?.onLoadingChange(false);
        this.callbacks?.onPlayStateChange(false);
        this.setMediaSessionPlaybackState('none');
      }
    } catch {
      // Ignore transient iframe sync errors
    }
  }

  destroy(): void {
    ++this.loadToken;
    this.abortPendingSearch();
    this.stopProgressPolling();
    this.clearLoadWatchdog();
    if (typeof document !== 'undefined' && this.visibilityBound) {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      this.visibilityBound = false;
    }
  }

  private handleStateChange(state: number): void {
    const YTState = window.YT?.PlayerState;
    if (!YTState) return;

    if (state === YTState.PLAYING) {
      this.clearLoadWatchdog();
      this.isPlayingState = true;
      this.callbacks?.onLoadingChange(false);
      this.callbacks?.onPlayStateChange(true);
      this.setMediaSessionPlaybackState('playing');
      this.emitCurrentProgress(true);
      this.startProgressPolling();
      return;
    }

    if (state === YTState.BUFFERING) {
      this.callbacks?.onLoadingChange(true);
      return;
    }

    if (state === YTState.CUED && this.player) {
      try {
        this.player.playVideo();
      } catch {
        this.clearLoadWatchdog();
        this.callbacks?.onLoadingChange(false);
      }
      return;
    }

    if (state === YTState.PAUSED) {
      this.clearLoadWatchdog();
      this.stopProgressPolling();
      this.isPlayingState = false;
      this.callbacks?.onLoadingChange(false);
      this.callbacks?.onPlayStateChange(false);
      this.setMediaSessionPlaybackState('paused');
      this.emitCurrentProgress(true);
      return;
    }

    if (state === YTState.ENDED) {
      this.clearLoadWatchdog();
      this.stopProgressPolling();
      this.isPlayingState = false;
      this.callbacks?.onLoadingChange(false);
      if (this.loop && this.player) {
        try {
          this.player.seekTo(0, true);
          this.player.playVideo();
          return;
        } catch {
          this.callbacks?.onError('Failed to restart track loop');
          return;
        }
      }
      this.setMediaSessionPlaybackState('none');
      this.callbacks?.onEnded();
    }
  }

  private handlePlayerError(code: number): void {
    this.clearLoadWatchdog();
    this.stopProgressPolling();
    this.isPlayingState = false;
    this.callbacks?.onLoadingChange(false);
    this.callbacks?.onPlayStateChange(false);
    this.setMediaSessionPlaybackState('paused');
    this.callbacks?.onError(describeYouTubeError(code));
  }

  private setMediaSessionPlaybackState(state: MediaSessionPlaybackState): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = state;
    } catch {
      // Ignore
    }
  }

  private registerMediaSessionHandlers(): void {
    if (
      this.mediaSessionRegistered ||
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator)
    ) {
      return;
    }
    this.mediaSessionRegistered = true;
    const ms = navigator.mediaSession;
    const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Unsupported action in this browser
      }
    };

    safeSet('play', () => {
      const target = this.currentTrack || this.callbacks?.getFallbackTrack?.() || undefined;
      void this.play(target);
    });
    safeSet('pause', () => {
      this.pause();
    });
    safeSet('nexttrack', () => {
      this.callbacks?.onNext();
    });
    safeSet('previoustrack', () => {
      this.callbacks?.onPrevious();
    });
    safeSet('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        this.seekToMs(details.seekTime * 1000);
      }
    });
    safeSet('seekbackward', (details) => {
      const offset = (details.seekOffset || 10) * 1000;
      const curMs = (this.player?.getCurrentTime?.() || 0) * 1000;
      this.seekToMs(Math.max(0, curMs - offset));
    });
    safeSet('seekforward', (details) => {
      const offset = (details.seekOffset || 10) * 1000;
      const curMs = (this.player?.getCurrentTime?.() || 0) * 1000;
      this.seekToMs(curMs + offset);
    });
  }

  private updateMediaSessionMetadata(track: Track): void {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof MediaMetadata === 'undefined'
    ) {
      return;
    }
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: 'Vibe',
      artwork: track.artworkUrl
        ? [
            { src: track.artworkUrl, sizes: '300x300', type: 'image/jpeg' },
            { src: track.artworkUrl, sizes: '600x600', type: 'image/jpeg' },
          ]
        : [],
    });
  }

  private updateMediaSessionPosition(posMs: number, durMs: number): void {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof navigator.mediaSession.setPositionState !== 'function'
    ) {
      return;
    }
    if (!Number.isFinite(durMs) || durMs <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: durMs / 1000,
        playbackRate: this.isPlayingState ? 1 : 0,
        position: Math.min(durMs / 1000, Math.max(0, posMs / 1000)),
      });
    } catch {
      // Ignore invalid position state errors
    }
  }

  private startVideoOnPlayer(player: YTPlayerInstance, videoId: string): void {
    player.setVolume(Math.round(this.volume * 100));
    if (this.volume > 0) player.unMute();
    player.loadVideoById(videoId, 0);
    player.playVideo();
  }

  async loadAndPlay(track: Track): Promise<void> {
    const token = ++this.loadToken;
    this.abortPendingSearch();
    this.stopProgressPolling();
    this.clearLoadWatchdog();
    this.lastEmittedPosMs = -1;
    this.lastEmittedDurMs = -1;
    this.isPlayingState = false;
    this.currentTrack = track;
    this.activeVideoId = null;
    this.updateMediaSessionMetadata(track);

    const immediateId = getImmediateVideoId(track);

    // Preserve user gesture synchronously whenever YT.Player and videoId are already ready
    if (this.player && immediateId) {
      this.activeVideoId = immediateId;
      this.callbacks?.onLoadingChange(true);
      this.startLoadWatchdog(token);
      try {
        this.startVideoOnPlayer(this.player, immediateId);
      } catch (err) {
        this.clearLoadWatchdog();
        this.callbacks?.onLoadingChange(false);
        this.callbacks?.onPlayStateChange(false);
        const message = err instanceof Error ? err.message : 'Failed to start playback';
        this.callbacks?.onError(message);
      }
      return;
    }

    const abortController = new AbortController();
    this.searchAbortController = abortController;
    this.callbacks?.onLoadingChange(true);
    this.startLoadWatchdog(token);

    try {
      const [player, videoId] = await Promise.all([
        this.ensurePlayer(),
        resolveYouTubeVideoId(track, abortController.signal),
      ]);

      if (token !== this.loadToken || abortController.signal.aborted) return;

      this.activeVideoId = videoId;
      this.startVideoOnPlayer(player, videoId);
    } catch (err) {
      if (token !== this.loadToken || abortController.signal.aborted) return;
      this.clearLoadWatchdog();
      this.callbacks?.onLoadingChange(false);
      this.callbacks?.onPlayStateChange(false);
      const message = err instanceof Error ? err.message : 'Player failed to start';
      this.callbacks?.onError(message);
    } finally {
      if (this.searchAbortController === abortController) {
        this.searchAbortController = null;
      }
    }
  }

  async play(fallbackTrack?: Track): Promise<void> {
    if (this.player && this.activeVideoId) {
      try {
        if (this.currentTrack) {
          this.updateMediaSessionMetadata(this.currentTrack);
        }
        this.player.setVolume(Math.round(this.volume * 100));
        if (this.volume > 0) this.player.unMute();
        this.player.playVideo();
        return;
      } catch {
        // Fall through to full reload
      }
    }

    const target = this.currentTrack || fallbackTrack;
    if (target) {
      await this.loadAndPlay(target);
      return;
    }

    this.callbacks?.onError('Pick a track to play');
  }

  pause(): void {
    ++this.loadToken;
    this.abortPendingSearch();
    this.clearLoadWatchdog();
    this.stopProgressPolling();
    this.isPlayingState = false;
    this.callbacks?.onLoadingChange(false);
    this.callbacks?.onPlayStateChange(false);
    this.setMediaSessionPlaybackState('paused');
    if (this.player) {
      try {
        this.player.pauseVideo();
      } catch {
        this.callbacks?.onError('Failed to pause playback');
      }
    }
  }

  async togglePlay(fallbackTrack?: Track, currentlyPlaying?: boolean): Promise<void> {
    const YTState = window.YT?.PlayerState;
    const playerState = this.player?.getPlayerState?.();
    const isActuallyPlaying =
      YTState && typeof playerState === 'number'
        ? playerState === YTState.PLAYING
        : Boolean(currentlyPlaying);

    if (isActuallyPlaying) {
      this.pause();
    } else {
      await this.play(fallbackTrack);
    }
  }

  seekToMs(ms: number): void {
    const sec = Math.max(0, ms / 1000);
    if (!this.player) return;
    try {
      const durSec = this.player.getDuration();
      const target = Number.isFinite(durSec) && durSec > 0 ? Math.min(durSec, sec) : sec;
      this.player.seekTo(target, true);
      const posMs = Math.round(target * 1000);
      const durMs =
        Number.isFinite(durSec) && durSec > 0
          ? Math.round(durSec * 1000)
          : (this.currentTrack?.durationSec || 0) * 1000;
      this.lastEmittedPosMs = posMs;
      this.lastEmittedDurMs = durMs;
      this.callbacks?.onTimeUpdate(posMs, durMs);
      this.updateMediaSessionPosition(posMs, durMs);
    } catch {
      this.callbacks?.onError('Seek failed');
    }
  }
}

export const audioEngine = AudioEngine.getInstance();
