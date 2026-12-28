import { Track } from '../types';
import { buildProxyStreamUrl, resolveStreamUrl } from './streamService';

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

class AudioEngine {
  private static instance: AudioEngine | null = null;
  private audio: HTMLAudioElement;
  private callbacks: AudioEngineCallbacks | null = null;
  private currentTrack: Track | null = null;
  private loadToken = 0;
  private triedProxyFallback = false;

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

  private bindAudioEvents(): void {
    this.audio.addEventListener('timeupdate', () => {
      const pos = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime * 1000 : 0;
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
      this.callbacks?.onPlayStateChange(false);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused';
      }
    });

    this.audio.addEventListener('playing', () => {
      this.callbacks?.onLoadingChange(false);
    });

    this.audio.addEventListener('waiting', () => {
      this.callbacks?.onLoadingChange(true);
    });

    this.audio.addEventListener('ended', () => {
      this.callbacks?.onEnded();
    });

    this.audio.addEventListener('error', () => {
      if (!this.audio.src || !this.currentTrack) return;

      if (!this.triedProxyFallback) {
        const proxyUrl = buildProxyStreamUrl(this.currentTrack);
        if (proxyUrl && this.audio.src !== proxyUrl) {
          this.triedProxyFallback = true;
          this.callbacks?.onLoadingChange(true);
          this.audio.src = proxyUrl;
          void this.audio.play().catch(() => {
            this.callbacks?.onLoadingChange(false);
            this.callbacks?.onPlayStateChange(false);
          });
          return;
        }
      }

      this.callbacks?.onLoadingChange(false);
      this.callbacks?.onPlayStateChange(false);
      this.callbacks?.onError(FRIENDLY_PLAYBACK_ERROR);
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
    this.currentTrack = track;
    this.triedProxyFallback = false;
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
    }

    if (!streamUrl) {
      this.callbacks?.onLoadingChange(false);
      this.callbacks?.onPlayStateChange(false);
      this.callbacks?.onError(FRIENDLY_PLAYBACK_ERROR);
      return;
    }

    this.audio.src = streamUrl;
    try {
      await this.audio.play();
    } catch (err) {
      if (token !== this.loadToken) return;
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        this.callbacks?.onLoadingChange(false);
        this.callbacks?.onPlayStateChange(false);
        this.callbacks?.onError('Tap play to start audio playback');
      } else if (!this.triedProxyFallback) {
        const proxyUrl = buildProxyStreamUrl(track);
        if (proxyUrl) {
          this.triedProxyFallback = true;
          this.audio.src = proxyUrl;
          await this.audio.play().catch(() => {
            this.callbacks?.onLoadingChange(false);
            this.callbacks?.onPlayStateChange(false);
            this.callbacks?.onError(FRIENDLY_PLAYBACK_ERROR);
          });
          return;
        }
      } else {
        this.callbacks?.onLoadingChange(false);
        this.callbacks?.onPlayStateChange(false);
        this.callbacks?.onError(FRIENDLY_PLAYBACK_ERROR);
      }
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
