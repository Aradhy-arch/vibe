import { Track } from '../types';
import {
  buildProxyStreamUrl,
  getLastStreamErrorReason,
  inspectAudioUrlError,
  invalidateCachedStream,
  resolveStreamUrl,
} from './streamService';

export interface AudioEngineCallbacks {
  onTimeUpdate: (positionMs: number, durationMs: number) => void;
  onPlayStateChange: (isPlaying: boolean) => void;
  onLoadingChange: (isLoading: boolean) => void;
  onEnded: () => void;
  onError: (message: string) => void;
  onNext: () => void;
  onPrevious: () => void;
}

const FRIENDLY_PLAYBACK_ERROR = "Couldn't play this track right now. Please try again.";
const INITIAL_LOAD_TIMEOUT_MS = 13500;
const STALL_RECOVERY_TIMEOUT_MS = 8500;

class AudioEngine {
  private static instance: AudioEngine | null = null;
  private audio: HTMLAudioElement;
  private callbacks: AudioEngineCallbacks | null = null;
  private currentTrack: Track | null = null;
  private loadToken = 0;
  private triedProxyFallback = false;
  private triedProxyRetry = false;
  private isSwitchingTrack = false;
  private resumeOffsetSec = 0;
  private lastProgressSec = 0;
  private loadTimeoutTimer: number | null = null;
  private stallTimer: number | null = null;

  private constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.bindAudioEvents();
  }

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
    this.audio.volume = Math.min(1, Math.max(0, volume));
  }

  setLoop(loop: boolean): void {
    this.audio.loop = loop;
  }

  private clearWatchdogs(): void {
    if (this.loadTimeoutTimer !== null) {
      window.clearTimeout(this.loadTimeoutTimer);
      this.loadTimeoutTimer = null;
    }
    if (this.stallTimer !== null) {
      window.clearTimeout(this.stallTimer);
      this.stallTimer = null;
    }
  }

  private scheduleInitialLoadWatchdog(token: number): void {
    if (this.loadTimeoutTimer !== null) {
      window.clearTimeout(this.loadTimeoutTimer);
    }
    this.loadTimeoutTimer = window.setTimeout(() => {
      this.loadTimeoutTimer = null;
      if (token !== this.loadToken || !this.currentTrack) return;
      if (this.audio.readyState >= 3 && !this.audio.paused) {
        this.callbacks?.onLoadingChange(false);
        return;
      }
      void this.attemptRecovery(token, this.audio.currentTime > 1, 'Timeout');
    }, INITIAL_LOAD_TIMEOUT_MS);
  }

  private scheduleStallWatchdog(token: number): void {
    if (this.stallTimer !== null || !this.currentTrack || this.audio.paused) return;
    const baselineSec = this.lastProgressSec;
    this.stallTimer = window.setTimeout(() => {
      this.stallTimer = null;
      if (token !== this.loadToken || !this.currentTrack || this.audio.paused) return;
      // Still stuck at the same playback position
      if (Math.abs(this.audio.currentTime - baselineSec) < 0.25) {
        void this.attemptRecovery(token, this.audio.currentTime > 1, 'Timeout');
      }
    }, STALL_RECOVERY_TIMEOUT_MS);
  }

  private describeMediaError(err: MediaError | null): string {
    if (!err) return getLastStreamErrorReason() || FRIENDLY_PLAYBACK_ERROR;
    switch (err.code) {
      case MediaError.MEDIA_ERR_DECODE:
        return 'Decode error';
      case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
        return getLastStreamErrorReason() || 'Format / stream error';
      case MediaError.MEDIA_ERR_NETWORK:
        return getLastStreamErrorReason() || 'Network error';
      default:
        return getLastStreamErrorReason() || FRIENDLY_PLAYBACK_ERROR;
    }
  }

  private async attemptRecovery(
    token: number,
    preservePosition: boolean,
    fallbackReason?: string
  ): Promise<void> {
    if (token !== this.loadToken || !this.currentTrack) return;
    const track = this.currentTrack;

    if (preservePosition && Number.isFinite(this.audio.currentTime) && this.audio.currentTime > 0.5) {
      this.resumeOffsetSec = this.audio.currentTime;
    }

    if (!this.triedProxyFallback) {
      const proxyUrl = buildProxyStreamUrl(track);
      if (proxyUrl && !this.audio.src.includes(proxyUrl)) {
        this.triedProxyFallback = true;
        this.isSwitchingTrack = true;
        this.audio.src = proxyUrl;
        this.isSwitchingTrack = false;
        this.callbacks?.onLoadingChange(true);
        this.scheduleInitialLoadWatchdog(token);
        try {
          await this.audio.play();
        } catch (err) {
          if (token !== this.loadToken) return;
          if (err instanceof DOMException && err.name === 'AbortError') return;
          await this.attemptRecovery(token, preservePosition, fallbackReason);
        }
        return;
      }
    }

    if (!this.triedProxyRetry) {
      this.triedProxyRetry = true;
      invalidateCachedStream(track);
      const retryUrl = buildProxyStreamUrl(track, true);
      if (retryUrl) {
        this.isSwitchingTrack = true;
        this.audio.src = retryUrl;
        this.isSwitchingTrack = false;
        this.callbacks?.onLoadingChange(true);
        this.scheduleInitialLoadWatchdog(token);
        try {
          await this.audio.play();
        } catch (err) {
          if (token !== this.loadToken) return;
          if (err instanceof DOMException && err.name === 'AbortError') return;
          const probed = await inspectAudioUrlError(retryUrl);
          if (token !== this.loadToken) return;
          this.failPlayback(probed || fallbackReason);
        }
        return;
      }
    }

    const failedUrl = this.audio.currentSrc || this.audio.src;
    const probed = failedUrl && failedUrl.includes('/stream')
      ? await inspectAudioUrlError(failedUrl)
      : null;
    if (token !== this.loadToken) return;
    this.failPlayback(probed || fallbackReason || getLastStreamErrorReason() || undefined);
  }

  private failPlayback(reason?: string): void {
    this.clearWatchdogs();
    this.callbacks?.onLoadingChange(false);
    this.callbacks?.onPlayStateChange(false);
    const msg = reason || getLastStreamErrorReason() || FRIENDLY_PLAYBACK_ERROR;
    console.error('[vibe-audio] Playback failed:', msg);
    this.callbacks?.onError(msg);
  }

  private bindAudioEvents(): void {
    this.audio.addEventListener('loadedmetadata', () => {
      if (this.resumeOffsetSec > 0.5) {
        const target = this.resumeOffsetSec;
        this.resumeOffsetSec = 0;
        if (Number.isFinite(this.audio.duration) && target < this.audio.duration - 1) {
          try {
            this.audio.currentTime = target;
          } catch {}
        }
      }
    });

    this.audio.addEventListener('timeupdate', () => {
      const current = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : 0;
      if (current > this.lastProgressSec + 0.15) {
        this.lastProgressSec = current;
        this.clearWatchdogs();
        this.callbacks?.onLoadingChange(false);
      }
      const pos = current * 1000;
      const dur =
        Number.isFinite(this.audio.duration) && this.audio.duration > 0
          ? this.audio.duration * 1000
          : (this.currentTrack?.durationSec || 0) * 1000;
      this.callbacks?.onTimeUpdate(pos, dur);
      this.updateMediaSessionPosition(pos, dur);
    });

    this.audio.addEventListener('play', () => {
      this.callbacks?.onPlayStateChange(true);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }
    });

    this.audio.addEventListener('pause', () => {
      if (this.isSwitchingTrack) return;
      this.clearWatchdogs();
      this.callbacks?.onLoadingChange(false);
      this.callbacks?.onPlayStateChange(false);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused';
      }
    });

    this.audio.addEventListener('canplay', () => {
      this.clearWatchdogs();
      this.callbacks?.onLoadingChange(false);
    });

    this.audio.addEventListener('playing', () => {
      this.clearWatchdogs();
      this.callbacks?.onLoadingChange(false);
    });

    this.audio.addEventListener('waiting', () => {
      if (!this.audio.paused && this.currentTrack) {
        this.callbacks?.onLoadingChange(true);
        this.scheduleStallWatchdog(this.loadToken);
      }
    });

    this.audio.addEventListener('stalled', () => {
      if (!this.audio.paused && this.currentTrack) {
        this.callbacks?.onLoadingChange(true);
        this.scheduleStallWatchdog(this.loadToken);
      }
    });

    this.audio.addEventListener('ended', () => {
      this.clearWatchdogs();
      this.callbacks?.onEnded();
    });

    this.audio.addEventListener('error', () => {
      if (this.isSwitchingTrack || !this.audio.src || !this.currentTrack) return;
      if (this.audio.error?.code === MediaError.MEDIA_ERR_ABORTED) return;
      const reason = this.describeMediaError(this.audio.error);
      console.error('[vibe-audio] <audio> error:', {
        code: this.audio.error?.code,
        message: this.audio.error?.message,
        reason,
      });
      void this.attemptRecovery(this.loadToken, this.audio.currentTime > 1, reason);
    });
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
      this.seekToMs(Math.max(0, this.audio.currentTime * 1000 - offset));
    });
    safeSet('seekforward', (details) => {
      const offset = (details.seekOffset || 10) * 1000;
      this.seekToMs(this.audio.currentTime * 1000 + offset);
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
        playbackRate: this.audio.playbackRate || 1,
        position: Math.min(durMs / 1000, Math.max(0, posMs / 1000)),
      });
    } catch {}
  }

  async loadAndPlay(track: Track): Promise<void> {
    const token = ++this.loadToken;
    this.isSwitchingTrack = true;
    this.clearWatchdogs();
    this.audio.pause();
    this.isSwitchingTrack = false;

    this.currentTrack = track;
    this.triedProxyFallback = false;
    this.triedProxyRetry = false;
    this.resumeOffsetSec = 0;
    this.lastProgressSec = 0;
    this.callbacks?.onLoadingChange(true);
    this.updateMediaSessionMetadata(track);

    let streamUrl = track.streamUrl || (await resolveStreamUrl(track, false));
    if (token !== this.loadToken) return;

    if (!streamUrl) {
      const proxyUrl = buildProxyStreamUrl(track);
      if (proxyUrl) {
        this.triedProxyFallback = true;
        streamUrl = proxyUrl;
      }
    } else if (streamUrl.includes('proxy=1')) {
      this.triedProxyFallback = true;
    }

    if (!streamUrl) {
      this.failPlayback();
      return;
    }

    this.isSwitchingTrack = true;
    this.audio.src = streamUrl;
    this.isSwitchingTrack = false;
    this.scheduleInitialLoadWatchdog(token);
    try {
      await this.audio.play();
    } catch (err) {
      if (token !== this.loadToken) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        this.clearWatchdogs();
        this.callbacks?.onLoadingChange(false);
        this.callbacks?.onPlayStateChange(false);
        this.callbacks?.onError('Tap play to start audio playback');
        return;
      }
      await this.attemptRecovery(token, false);
    }
  }

  async resume(): Promise<void> {
    if (!this.audio.src && this.currentTrack) {
      await this.loadAndPlay(this.currentTrack);
      return;
    }
    if (this.audio.src) {
      await this.audio.play().catch(() => {});
    }
  }

  pause(): void {
    this.audio.pause();
  }

  seekToMs(ms: number): void {
    const sec = Math.max(0, ms / 1000);
    if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
      this.audio.currentTime = Math.min(this.audio.duration, sec);
    } else {
      this.audio.currentTime = sec;
    }
  }
}

export const audioEngine = AudioEngine.getInstance();
