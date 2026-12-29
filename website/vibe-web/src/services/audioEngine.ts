import { Track } from '../types';

export interface AudioEngineCallbacks {
  onTimeUpdate: (positionMs: number, durationMs: number) => void;
  onPlayStateChange: (isPlaying: boolean) => void;
  onLoadingChange: (isLoading: boolean) => void;
  onEnded: () => void;
  onError: (message: string) => void;
  onNext: () => void;
  onPrevious: () => void;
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

const resolvedIdCache = new Map<string, string>();
let ytApiPromise: Promise<YTGlobal> | null = null;

function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTGlobal>((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    let pollId = 0;
    let timeoutId = 0;

    const finish = (yt: YTGlobal) => {
      window.clearTimeout(timeoutId);
      window.clearInterval(pollId);
      resolve(yt);
    };

    const fail = (err: Error) => {
      window.clearTimeout(timeoutId);
      window.clearInterval(pollId);
      ytApiPromise = null;
      reject(err);
    };

    timeoutId = window.setTimeout(() => {
      fail(new Error('YouTube player API timed out'));
    }, 15000);

    pollId = window.setInterval(() => {
      if (window.YT?.Player) {
        finish(window.YT);
      }
    }, 100);

    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') {
        try {
          prevReady();
        } catch {}
      }
      if (window.YT?.Player) {
        finish(window.YT);
      } else {
        fail(new Error('YouTube player API unavailable'));
      }
    };

    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        fail(new Error('Failed to load YouTube player API'));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

async function resolveYouTubeVideoId(track: Track): Promise<string | null> {
  const raw = (track.videoId || '').trim();
  if (YT_ID_REGEX.test(raw)) {
    console.log('[vibe-yt] Direct YouTube videoId:', raw, `${track.artist} - ${track.title}`);
    return raw;
  }

  const cacheKey = `${raw}::${track.artist}::${track.title}`.toLowerCase();
  const cached = resolvedIdCache.get(cacheKey);
  if (cached) {
    console.log('[vibe-yt] Cached YouTube videoId:', cached, `${track.artist} - ${track.title}`);
    return cached;
  }

  const query = `${track.artist} ${track.title}`.trim();
  if (!query) return null;

  const searchUrl = `${INTERNAL_SEARCH_ENDPOINT}?q=${encodeURIComponent(query)}`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(searchUrl, { signal: controller.signal });
    if (!res.ok) {
      console.error('[vibe-yt] Search lookup failed:', res.status, searchUrl);
      return null;
    }
    const data = (await res.json()) as
      | { results?: Array<{ videoId?: string; id?: string }> }
      | Array<{ videoId?: string; id?: string }>;
    const list = Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : [];
    const primary = list[0];
    const directCandidate = String(primary?.videoId || primary?.id || '').trim();
    const firstValid = YT_ID_REGEX.test(directCandidate)
      ? directCandidate
      : list
          .map((item) => String(item?.videoId || item?.id || '').trim())
          .find((candidate) => YT_ID_REGEX.test(candidate)) || null;
    console.log('[vibe-yt] Search resolution:', {
      query,
      itemsCount: list.length,
      videoId: firstValid,
    });
    if (firstValid) {
      resolvedIdCache.set(cacheKey, firstValid);
    }
    return firstValid;
  } catch (err) {
    console.error('[vibe-yt] Failed to resolve videoId:', err);
    return null;
  } finally {
    window.clearTimeout(timer);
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
  private progressTimer: number | null = null;
  private volume = 1;
  private loop = false;

  private constructor() {}

  static getInstance(): AudioEngine {
    if (!AudioEngine.instance) {
      AudioEngine.instance = new AudioEngine();
    }
    return AudioEngine.instance;
  }

  setCallbacks(callbacks: AudioEngineCallbacks): void {
    this.callbacks = callbacks;
    this.registerMediaSessionHandlers();
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.player) {
      try {
        this.player.setVolume(Math.round(this.volume * 100));
        if (this.volume > 0) this.player.unMute();
      } catch {}
    }
  }

  setLoop(loop: boolean): void {
    this.loop = loop;
  }

  private ensurePlayer(): Promise<YTPlayerInstance> {
    if (this.player) return Promise.resolve(this.player);
    if (this.playerReadyPromise) return this.playerReadyPromise;

    this.playerReadyPromise = new Promise<YTPlayerInstance>((resolve, reject) => {
      loadYouTubeIframeApi()
        .then((YT) => {
          let host = document.getElementById('vibe-yt-player-host');
          if (!host) {
            host = document.createElement('div');
            host.id = 'vibe-yt-player-host';
            host.setAttribute('aria-hidden', 'true');
            host.style.position = 'fixed';
            host.style.left = '-9999px';
            host.style.bottom = '0';
            host.style.width = '1px';
            host.style.height = '1px';
            host.style.opacity = '0.01';
            host.style.pointerEvents = 'none';
            document.body.appendChild(host);
          }

          const mountEl = document.createElement('div');
          host.innerHTML = '';
          host.appendChild(mountEl);

          new YT.Player(mountEl, {
            width: 1,
            height: 1,
            playerVars: {
              autoplay: 1,
              controls: 0,
              disablekb: 1,
              fs: 0,
              modestbranding: 1,
              playsinline: 1,
              rel: 0,
              origin: window.location.origin,
            },
            events: {
              onReady: (event) => {
                this.player = event.target;
                try {
                  event.target.setVolume(Math.round(this.volume * 100));
                  if (this.volume > 0) event.target.unMute();
                } catch {}
                resolve(event.target);
              },
              onStateChange: (event) => {
                this.handleStateChange(event.data);
              },
              onError: (event) => {
                this.handlePlayerError(event.data);
              },
            },
          });
        })
        .catch((err) => {
          this.playerReadyPromise = null;
          reject(err);
        });
    });

    return this.playerReadyPromise;
  }

  private startProgressPolling(): void {
    if (this.progressTimer !== null) return;
    this.progressTimer = window.setInterval(() => {
      if (!this.player) return;
      try {
        const curSec = this.player.getCurrentTime();
        const durSec = this.player.getDuration();
        const posMs = Number.isFinite(curSec) && curSec >= 0 ? curSec * 1000 : 0;
        const durMs =
          Number.isFinite(durSec) && durSec > 0
            ? durSec * 1000
            : (this.currentTrack?.durationSec || 0) * 1000;
        this.callbacks?.onTimeUpdate(posMs, durMs);
        this.updateMediaSessionPosition(posMs, durMs);
      } catch {}
    }, 250);
  }

  private stopProgressPolling(): void {
    if (this.progressTimer !== null) {
      window.clearInterval(this.progressTimer);
      this.progressTimer = null;
    }
  }

  private handleStateChange(state: number): void {
    const YTState = window.YT?.PlayerState;
    console.log('[vibe-yt] Player state change:', state, { videoId: this.activeVideoId });
    if (!YTState) return;

    if (state === YTState.PLAYING) {
      this.callbacks?.onLoadingChange(false);
      this.callbacks?.onPlayStateChange(true);
      this.startProgressPolling();
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }
      return;
    }

    if (state === YTState.BUFFERING) {
      this.callbacks?.onLoadingChange(true);
      return;
    }

    if (state === YTState.CUED && this.player) {
      try {
        this.player.playVideo();
      } catch {}
      return;
    }

    if (state === YTState.PAUSED) {
      this.stopProgressPolling();
      this.callbacks?.onLoadingChange(false);
      this.callbacks?.onPlayStateChange(false);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused';
      }
      return;
    }

    if (state === YTState.ENDED) {
      this.stopProgressPolling();
      this.callbacks?.onLoadingChange(false);
      if (this.loop && this.player) {
        try {
          this.player.seekTo(0, true);
          this.player.playVideo();
          return;
        } catch {}
      }
      this.callbacks?.onEnded();
    }
  }

  private handlePlayerError(code: number): void {
    this.stopProgressPolling();
    this.callbacks?.onLoadingChange(false);
    this.callbacks?.onPlayStateChange(false);
    const message = describeYouTubeError(code);
    console.error('[vibe-yt] Player error:', { code, message, videoId: this.activeVideoId });
    this.callbacks?.onError(message);
  }

  private registerMediaSessionHandlers(): void {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {}
    };

    safeSet('play', () => {
      void this.resume();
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
      const curMs = (this.player?.getCurrentTime() || 0) * 1000;
      this.seekToMs(Math.max(0, curMs - offset));
    });
    safeSet('seekforward', (details) => {
      const offset = (details.seekOffset || 10) * 1000;
      const curMs = (this.player?.getCurrentTime() || 0) * 1000;
      this.seekToMs(curMs + offset);
    });
  }

  private updateMediaSessionMetadata(track: Track): void {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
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
      !('mediaSession' in navigator) ||
      typeof navigator.mediaSession.setPositionState !== 'function'
    ) {
      return;
    }
    if (!Number.isFinite(durMs) || durMs <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: durMs / 1000,
        playbackRate: 1,
        position: Math.min(durMs / 1000, Math.max(0, posMs / 1000)),
      });
    } catch {}
  }

  async loadAndPlay(track: Track): Promise<void> {
    const token = ++this.loadToken;
    this.stopProgressPolling();
    this.currentTrack = track;
    this.callbacks?.onLoadingChange(true);
    this.updateMediaSessionMetadata(track);

    const videoId = await resolveYouTubeVideoId(track);
    if (token !== this.loadToken) return;

    if (!videoId) {
      this.callbacks?.onLoadingChange(false);
      this.callbacks?.onPlayStateChange(false);
      this.callbacks?.onError('Could not find playable track');
      return;
    }

    this.activeVideoId = videoId;

    try {
      const player = await this.ensurePlayer();
      if (token !== this.loadToken) return;
      console.log('[vibe-yt] Loading videoId into YT.Player:', videoId);
      player.setVolume(Math.round(this.volume * 100));
      if (this.volume > 0) player.unMute();
      player.loadVideoById(videoId, 0);
      player.playVideo();
    } catch (err) {
      if (token !== this.loadToken) return;
      this.callbacks?.onLoadingChange(false);
      this.callbacks?.onPlayStateChange(false);
      const message = err instanceof Error ? err.message : 'Player failed to start';
      console.error('[vibe-yt] YT load failed:', err);
      this.callbacks?.onError(message);
    }
  }

  async resume(): Promise<void> {
    if (!this.activeVideoId && this.currentTrack) {
      await this.loadAndPlay(this.currentTrack);
      return;
    }
    if (this.player) {
      try {
        this.player.playVideo();
      } catch {}
    }
  }

  pause(): void {
    this.stopProgressPolling();
    if (this.player) {
      try {
        this.player.pauseVideo();
      } catch {}
    }
  }

  seekToMs(ms: number): void {
    const sec = Math.max(0, ms / 1000);
    if (!this.player) return;
    try {
      const durSec = this.player.getDuration();
      const target =
        Number.isFinite(durSec) && durSec > 0 ? Math.min(durSec, sec) : sec;
      this.player.seekTo(target, true);
      const durMs =
        Number.isFinite(durSec) && durSec > 0
          ? durSec * 1000
          : (this.currentTrack?.durationSec || 0) * 1000;
      this.callbacks?.onTimeUpdate(target * 1000, durMs);
    } catch {}
  }
}

export const audioEngine = AudioEngine.getInstance();
