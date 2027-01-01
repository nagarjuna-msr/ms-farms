/**
 * Lightweight, zero-dependency audio playback controller for Voice Guide walkthroughs.
 * Reuses a single persistent HTMLAudioElement (unlocked on the user's first tap) so
 * mobile iOS/Android Auto-Play never stalls on Step 2+. Falls back gracefully to
 * Web Speech Synthesis (with start watchdog) and a visual timed progress bar so
 * Auto-Play is guaranteed never to deadlock.
 */

export interface AudioCallbacks {
  onProgress?: (pct: number) => void;
  onEnd?: () => void;
  onStateChange?: (playing: boolean) => void;
}

// Tiny 44-byte valid silent WAV used to unlock mobile autoplay synchronously on user tap
const SILENT_WAV_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export class VoiceGuideAudioEngine {
  private audio: HTMLAudioElement | null = null;
  private activeToken = 0;
  private isPlaying = false;
  private muted = false;
  private usingAudioElement = false;
  private callbacks: AudioCallbacks = {};
  private fallbackTimer: number | null = null;
  private watchdogTimer: number | null = null;

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this.audio) {
      const el = new Audio();
      el.preload = 'auto';
      el.setAttribute('playsinline', 'true');
      this.audio = el;
    }
    this.audio.muted = this.muted;
    return this.audio;
  }

  /**
   * Call synchronously inside the user's click handler (e.g. tapping a guide card)
   * so iOS Safari & Android Chrome unlock the persistent HTMLAudioElement for all steps.
   */
  unlock() {
    const el = this.ensureAudio();
    if (!el) return;
    try {
      el.muted = true;
      el.src = SILENT_WAV_URI;
      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          el.pause();
          el.muted = this.muted;
        }).catch(() => {
          el.muted = this.muted;
        });
      }
    } catch {
      el.muted = this.muted;
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.audio) this.audio.muted = muted;
  }

  getMuted(): boolean {
    return this.muted;
  }

  private clearTimers() {
    if (this.fallbackTimer) {
      globalThis.clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.watchdogTimer) {
      globalThis.clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  stop() {
    this.activeToken += 1;
    this.isPlaying = false;
    this.usingAudioElement = false;
    this.clearTimers();

    if (this.audio) {
      try {
        this.audio.ontimeupdate = null;
        this.audio.onended = null;
        this.audio.onerror = null;
        this.audio.pause();
        this.audio.currentTime = 0;
      } catch {
        // ignore
      }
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
    this.clearTimers();
    if (this.usingAudioElement && this.audio) {
      try {
        this.audio.pause();
      } catch {
        // ignore
      }
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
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
    if (this.usingAudioElement && this.audio && this.audio.src) {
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

    const el = opts.audioUrl ? this.ensureAudio() : null;
    if (opts.audioUrl && el) {
      this.usingAudioElement = true;
      el.muted = this.muted;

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
        this.usingAudioElement = false;
        this.playSpeechFallback(token, opts.fallbackText, opts.lang || 'te-IN', callbacks);
      };

      try {
        el.src = opts.audioUrl;
        el.currentTime = 0;
        const p = el.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (this.activeToken !== token) return;
            this.isPlaying = true;
            callbacks.onStateChange?.(true);
          }).catch(() => {
            if (this.activeToken !== token) return;
            this.usingAudioElement = false;
            this.playSpeechFallback(token, opts.fallbackText, opts.lang || 'te-IN', callbacks);
          });
        } else {
          this.isPlaying = true;
          callbacks.onStateChange?.(true);
        }
      } catch {
        this.usingAudioElement = false;
        this.playSpeechFallback(token, opts.fallbackText, opts.lang || 'te-IN', callbacks);
      }
      return;
    }

    this.playSpeechFallback(token, opts.fallbackText, opts.lang || 'te-IN', callbacks);
  }

  private playVisualTimerFallback(token: number, text: string, callbacks: AudioCallbacks) {
    if (this.activeToken !== token) return;
    this.clearTimers();
    this.usingAudioElement = false;
    this.isPlaying = true;
    callbacks.onStateChange?.(true);

    let elapsed = 0;
    const total = Math.max(3600, Math.min(7000, text.length * 65));
    this.fallbackTimer = globalThis.setInterval(() => {
      if (this.activeToken !== token) return;
      elapsed += 120;
      callbacks.onProgress?.(Math.min(1, elapsed / total));
      if (elapsed >= total) {
        this.clearTimers();
        this.isPlaying = false;
        callbacks.onProgress?.(1);
        callbacks.onStateChange?.(false);
        callbacks.onEnd?.();
      }
    }, 120) as unknown as number;
  }

  private playSpeechFallback(
    token: number,
    text: string,
    lang: string,
    callbacks: AudioCallbacks
  ) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.playVisualTimerFallback(token, text, callbacks);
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
      let started = false;

      // Watchdog: if mobile Web Speech fails to fire onstart within 1.4s, run visual timer so Auto-Play never stalls
      this.watchdogTimer = globalThis.setTimeout(() => {
        if (this.activeToken !== token || started) return;
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
        this.playVisualTimerFallback(token, text, callbacks);
      }, 1400) as unknown as number;

      u.onstart = () => {
        if (this.activeToken !== token) return;
        started = true;
        if (this.watchdogTimer) {
          globalThis.clearTimeout(this.watchdogTimer);
          this.watchdogTimer = null;
        }
        this.isPlaying = true;
        callbacks.onStateChange?.(true);
        this.fallbackTimer = globalThis.setInterval(() => {
          if (this.activeToken !== token) return;
          elapsed += 150;
          callbacks.onProgress?.(Math.min(0.96, elapsed / estDuration));
        }, 150) as unknown as number;
      };

      u.onend = () => {
        if (this.activeToken !== token) return;
        this.clearTimers();
        this.isPlaying = false;
        callbacks.onProgress?.(1);
        callbacks.onStateChange?.(false);
        callbacks.onEnd?.();
      };

      u.onerror = () => {
        if (this.activeToken !== token) return;
        this.clearTimers();
        this.playVisualTimerFallback(token, text, callbacks);
      };

      window.speechSynthesis.speak(u);
    } catch {
      this.playVisualTimerFallback(token, text, callbacks);
    }
  }
}

/** Shared singleton so the catalog tap can unlock mobile audio synchronously before Player mounts */
export const sharedVoiceGuideEngine = new VoiceGuideAudioEngine();
