/**
 * Lightweight, zero-dependency audio playback controller for Voice Guide walkthroughs.
 * Plays pre-generated MP3/WAV clips via HTMLAudioElement and falls back cleanly to
 * browser Web Speech Synthesis (e.g. te-IN) if offline or audio fails to load.
 */

export interface AudioCallbacks {
  onProgress?: (pct: number) => void;
  onEnd?: () => void;
  onStateChange?: (playing: boolean) => void;
}

export class VoiceGuideAudioEngine {
  private audio: HTMLAudioElement | null = null;
  private activeToken = 0;
  private isPlaying = false;
  private muted = false;
  private callbacks: AudioCallbacks = {};
  private fallbackTimer: number | null = null;

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.audio) this.audio.muted = muted;
  }

  getMuted(): boolean {
    return this.muted;
  }

  stop() {
    this.activeToken += 1;
    this.isPlaying = false;
    if (this.fallbackTimer) {
      window.clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.audio) {
      try {
        this.audio.pause();
        this.audio.removeAttribute('src');
        this.audio.load();
      } catch {
        // ignore
      }
      this.audio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    this.callbacks.onProgress?.(0);
    this.callbacks.onStateChange?.(false);
  }

  pause() {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    if (this.audio) {
      try {
        this.audio.pause();
      } catch {
        // ignore
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.pause();
      } catch {
        // ignore
      }
    }
    this.callbacks.onStateChange?.(false);
  }

  async resume(): Promise<void> {
    if (this.isPlaying) return;
    if (this.audio) {
      try {
        await this.audio.play();
        this.isPlaying = true;
        this.callbacks.onStateChange?.(true);
        return;
      } catch {
        // ignore
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.paused) {
      try {
        window.speechSynthesis.resume();
        this.isPlaying = true;
        this.callbacks.onStateChange?.(true);
      } catch {
        // ignore
      }
    }
  }

  playStep(
    opts: { audioUrl?: string; fallbackText: string; lang?: string },
    callbacks: AudioCallbacks
  ) {
    this.stop();
    const token = this.activeToken;
    this.callbacks = callbacks;

    if (opts.audioUrl) {
      const el = new Audio(opts.audioUrl);
      el.preload = 'auto';
      el.muted = this.muted;
      this.audio = el;

      el.ontimeupdate = () => {
        if (this.activeToken !== token) return;
        if (el.duration && Number.isFinite(el.duration)) {
          callbacks.onProgress?.(Math.min(1, el.currentTime / el.duration));
        }
      };

      el.onended = () => {
        if (this.activeToken !== token) return;
        this.isPlaying = false;
        callbacks.onProgress?.(1);
        callbacks.onStateChange?.(false);
        callbacks.onEnd?.();
      };

      el.onerror = () => {
        if (this.activeToken !== token) return;
        this.playSpeechFallback(token, opts.fallbackText, opts.lang || 'te-IN', callbacks);
      };

      el.play()
        .then(() => {
          if (this.activeToken !== token) return;
          this.isPlaying = true;
          callbacks.onStateChange?.(true);
        })
        .catch(() => {
          if (this.activeToken !== token) return;
          this.playSpeechFallback(token, opts.fallbackText, opts.lang || 'te-IN', callbacks);
        });
      return;
    }

    this.playSpeechFallback(token, opts.fallbackText, opts.lang || 'te-IN', callbacks);
  }

  private playSpeechFallback(
    token: number,
    text: string,
    lang: string,
    callbacks: AudioCallbacks
  ) {
    if (typeof window === 'undefined') return;
    if (!('speechSynthesis' in window)) {
      // Visual-only timed fallback (~5s)
      this.isPlaying = true;
      callbacks.onStateChange?.(true);
      let elapsed = 0;
      const total = 4800;
      this.fallbackTimer = globalThis.setInterval(() => {
        if (this.activeToken !== token) return;
        elapsed += 120;
        callbacks.onProgress?.(Math.min(1, elapsed / total));
        if (elapsed >= total) {
          if (this.fallbackTimer) globalThis.clearInterval(this.fallbackTimer);
          this.fallbackTimer = null;
          this.isPlaying = false;
          callbacks.onStateChange?.(false);
          callbacks.onEnd?.();
        }
      }, 120) as unknown as number;
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      u.rate = 0.96;
      u.volume = this.muted ? 0 : 1;

      const estDuration = Math.max(3500, text.length * 75);
      let elapsed = 0;

      u.onstart = () => {
        if (this.activeToken !== token) return;
        this.isPlaying = true;
        callbacks.onStateChange?.(true);
        this.fallbackTimer = window.setInterval(() => {
          if (this.activeToken !== token) return;
          elapsed += 150;
          callbacks.onProgress?.(Math.min(0.96, elapsed / estDuration));
        }, 150);
      };

      u.onend = () => {
        if (this.activeToken !== token) return;
        if (this.fallbackTimer) window.clearInterval(this.fallbackTimer);
        this.fallbackTimer = null;
        this.isPlaying = false;
        callbacks.onProgress?.(1);
        callbacks.onStateChange?.(false);
        callbacks.onEnd?.();
      };

      u.onerror = () => {
        if (this.activeToken !== token) return;
        if (this.fallbackTimer) window.clearInterval(this.fallbackTimer);
        this.fallbackTimer = null;
        this.isPlaying = false;
        callbacks.onStateChange?.(false);
      };

      window.speechSynthesis.speak(u);
    } catch {
      this.isPlaying = false;
      callbacks.onStateChange?.(false);
    }
  }
}
