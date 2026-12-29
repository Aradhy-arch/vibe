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
        } catch (err) {
          console.error('[vibe-yt] Previous onYouTubeIframeAPIReady error:', err);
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
  duration?: number;
  durationSec?: number;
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

async function resolveYouTubeVideoId(track: Track): Promise<string> {
  const immediate = getImmediateVideoId(track);
  if (immediate) {
    console.log('[vibe-yt] Using immediate videoId:', immediate, `${track.artist} - ${track.title}`);
    return immediate;
  }

  const raw = (track.videoId || '').trim();
  const cacheKey = `${raw}::${track.artist}::${track.title}`.toLowerCase();
  const query = buildCleanSearchQuery(track.artist, track.title);
  if (!query) {
    throw new Error('Track has no title or artist to search');
  }

  const searchUrl = `${INTERNAL_SEARCH_ENDPOINT}?q=${encodeURIComponent(query)}`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(searchUrl, { signal: controller.signal });
    if (!res.ok) {
      const bodyText = await res.text().catch((err) => {
        console.error('[vibe-yt] Failed to read error response body:', err);
        return '';
      });
      throw new Error(`Search failed (${res.status})${bodyText ? `: ${bodyText.slice(0, 80)}` : ''}`);
    }

    const data = (await res.json()) as
      | { query?: string; resultsCount?: number; results?: SearchApiItem[] }
      | SearchApiItem[];
    const list = Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : [];
    const matched = pickBestSearchMatch(list, track);

    console.log('[vibe-yt] Search resolution:', {
      query,
      itemsCount: list.length,
      videoId: matched,
    });

    if (!matched) {
      throw new Error('No playable match found for this track');
    }

    resolvedIdCache.set(cacheKey, matched);
    return matched;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Track lookup timed out');
    }
    throw err instanceof Error ? err : new Error('Failed to resolve playable track');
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
  private loadWatchdogTimer: number | null = null;
  private lastEmittedPosMs = -1;
  private lastEmittedDurMs = -1;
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
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      // Pre-warm YT.Player eagerly so click/tap play preserves user gesture synchronously
      void this.ensurePlayer().catch((err) => {
        console.warn('[vibe-yt] Background pre-warm deferred:', err);
      });
    }
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.player) {
      try {
        this.player.setVolume(Math.round(this.volume * 100));
        if (this.volume > 0) this.player.unMute();
      } catch (err) {
        console.error('[vibe-yt] setVolume failed:', err);
      }
    }
  }

  setLoop(loop: boolean): void {
    this.loop = loop;
  }

  private ensurePlayer(): Promise<YTPlayerInstance> {
    if (this.player) return Promise.resolve(this.player);
    if (this.playerReadyPromise) return this.playerReadyPromise;

    this.playerReadyPromise = new Promise<YTPlayerInstance>((resolve, reject) => {
      let settled = false;
      const readyTimeout = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        this.playerReadyPromise = null;
        reject(new Error('YouTube player initialization timed out'));
      }, YT_PLAYER_READY_TIMEOUT_MS);

      loadYouTubeIframeApi()
        .then((YT) => {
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

          const mountEl = document.createElement('div');
          host.innerHTML = '';
          host.appendChild(mountEl);

          new YT.Player(mountEl, {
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
                if (settled) return;
                settled = true;
                window.clearTimeout(readyTimeout);
                this.player = event.target;
                try {
                  event.target.setVolume(Math.round(this.volume * 100));
                  if (this.volume > 0) event.target.unMute();
                } catch (err) {
                  console.error('[vibe-yt] Failed applying initial volume:', err);
                }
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

  private startLoadWatchdog(token: number): void {
    this.clearLoadWatchdog();
    this.loadWatchdogTimer = window.setTimeout(() => {
      this.loadWatchdogTimer = null;
      if (token !== this.loadToken) return;
      const YTState = window.YT?.PlayerState;
      const state = this.player?.getPlayerState?.();
      if (YTState && state === YTState.PLAYING) return;
      this.stopProgressPolling();
      this.callbacks?.onLoadingChange(false);
      this.callbacks?.onPlayStateChange(false);
      this.callbacks?.onError('Playback timed out — try again');
    }, PLAYBACK_START_TIMEOUT_MS);
  }

  private startProgressPolling(): void {
    this.stopProgressPolling();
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
        const curSec = this.player.getCurrentTime();
        const durSec = this.player.getDuration();
        const posMs = Number.isFinite(curSec) && curSec >= 0 ? Math.round(curSec * 1000) : 0;
        const durMs =
          Number.isFinite(durSec) && durSec > 0
            ? Math.round(durSec * 1000)
            : (this.currentTrack?.durationSec || 0) * 1000;
        if (
          Math.abs(posMs - this.lastEmittedPosMs) >= 200 ||
          durMs !== this.lastEmittedDurMs
        ) {
          this.lastEmittedPosMs = posMs;
          this.lastEmittedDurMs = durMs;
          this.callbacks?.onTimeUpdate(posMs, durMs);
          this.updateMediaSessionPosition(posMs, durMs);
        }
      } catch (err) {
        console.error('[vibe-yt] Progress poll error:', err);
        this.stopProgressPolling();
      }
    }, 250);
  }

  private stopProgressPolling(): void {
    if (this.progressTimer !== null) {
      window.clearInterval(this.progressTimer);
      this.progressTimer = null;
    }
  }

  destroy(): void {
    ++this.loadToken;
    this.stopProgressPolling();
    this.clearLoadWatchdog();
  }

  private handleStateChange(state: number): void {
    const YTState = window.YT?.PlayerState;
    console.log('[vibe-yt] Player state change:', state, { videoId: this.activeVideoId });
    if (!YTState) return;

    if (state === YTState.PLAYING) {
      this.clearLoadWatchdog();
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
      } catch (err) {
        console.error('[vibe-yt] Autoplay on CUED failed:', err);
        this.clearLoadWatchdog();
        this.callbacks?.onLoadingChange(false);
      }
      return;
    }

    if (state === YTState.PAUSED) {
      this.clearLoadWatchdog();
      this.stopProgressPolling();
      this.callbacks?.onLoadingChange(false);
      this.callbacks?.onPlayStateChange(false);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused';
      }
      return;
    }

    if (state === YTState.ENDED) {
      this.clearLoadWatchdog();
      this.stopProgressPolling();
      this.callbacks?.onLoadingChange(false);
      if (this.loop && this.player) {
        try {
          this.player.seekTo(0, true);
          this.player.playVideo();
          return;
        } catch (err) {
          console.error('[vibe-yt] Loop restart failed:', err);
          this.callbacks?.onError('Failed to restart track loop');
          return;
        }
      }
      this.callbacks?.onEnded();
    }
  }

  private handlePlayerError(code: number): void {
    this.clearLoadWatchdog();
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
      } catch (err) {
        console.warn('[vibe-yt] MediaSession action unsupported:', action, err);
      }
    };

    safeSet('play', () => {
      void this.play(this.currentTrack || undefined);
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
    } catch (err) {
      console.warn('[vibe-yt] setPositionState skipped:', err);
    }
  }

  private startVideoOnPlayer(player: YTPlayerInstance, videoId: string): void {
    console.log('[vibe-yt] Loading videoId into YT.Player:', videoId);
    player.setVolume(Math.round(this.volume * 100));
    if (this.volume > 0) player.unMute();
    player.loadVideoById(videoId, 0);
    player.playVideo();
  }

  async loadAndPlay(track: Track): Promise<void> {
    const token = ++this.loadToken;
    this.stopProgressPolling();
    this.clearLoadWatchdog();
    this.lastEmittedPosMs = -1;
    this.lastEmittedDurMs = -1;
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
        console.error('[vibe-yt] Synchronous play error:', err);
        this.callbacks?.onError(message);
      }
      return;
    }

    this.callbacks?.onLoadingChange(true);
    this.startLoadWatchdog(token);

    try {
      const playerPromise = this.ensurePlayer();
      const videoIdPromise = resolveYouTubeVideoId(track);
      const [player, videoId] = await Promise.all([playerPromise, videoIdPromise]);

      if (token !== this.loadToken) return;

      this.activeVideoId = videoId;
      this.startVideoOnPlayer(player, videoId);
    } catch (err) {
      if (token !== this.loadToken) return;
      this.clearLoadWatchdog();
      this.callbacks?.onPlayStateChange(false);
      const message = err instanceof Error ? err.message : 'Player failed to start';
      console.error('[vibe-yt] loadAndPlay failed:', err);
      this.callbacks?.onError(message);
    } finally {
      if (token === this.loadToken) {
        const state = this.player?.getPlayerState?.();
        const isPlayingOrBuffering =
          state === window.YT?.PlayerState?.PLAYING ||
          state === window.YT?.PlayerState?.BUFFERING;
        if (!isPlayingOrBuffering) {
          this.callbacks?.onLoadingChange(false);
        }
      }
    }
  }

  async play(fallbackTrack?: Track): Promise<void> {
    if (this.player && this.activeVideoId) {
      try {
        this.player.setVolume(Math.round(this.volume * 100));
        if (this.volume > 0) this.player.unMute();
        this.player.playVideo();
        return;
      } catch (err) {
        console.error('[vibe-yt] playVideo failed, reloading track:', err);
      }
    }

    const target = this.currentTrack || fallbackTrack;
    if (target) {
      await this.loadAndPlay(target);
      return;
    }

    console.error('[vibe-yt] Play clicked with no active track');
    this.callbacks?.onError('Pick a track to play');
  }

  async resume(fallbackTrack?: Track): Promise<void> {
    await this.play(fallbackTrack);
  }

  pause(): void {
    this.clearLoadWatchdog();
    this.stopProgressPolling();
    this.callbacks?.onLoadingChange(false);
    this.callbacks?.onPlayStateChange(false);
    if (this.player) {
      try {
        this.player.pauseVideo();
      } catch (err) {
        console.error('[vibe-yt] pauseVideo failed:', err);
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
      const target =
        Number.isFinite(durSec) && durSec > 0 ? Math.min(durSec, sec) : sec;
      this.player.seekTo(target, true);
      const durMs =
        Number.isFinite(durSec) && durSec > 0
          ? durSec * 1000
          : (this.currentTrack?.durationSec || 0) * 1000;
      this.callbacks?.onTimeUpdate(target * 1000, durMs);
    } catch (err) {
      console.error('[vibe-yt] seekToMs failed:', err);
      this.callbacks?.onError('Seek failed');
    }
  }
}

export const audioEngine = AudioEngine.getInstance();
