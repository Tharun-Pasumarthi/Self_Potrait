import { SceneId } from './AnimationManager';

const DEFAULT_AUDIO_SRC = `${import.meta.env.BASE_URL}audio/background-music.mp3`;
const TARGET_VOLUME = 0.65;

/**
 * Background music engine powered by HTMLAudioElement.
 * Defaults to /audio/background-music.mp3 and supports custom uploaded
 * blob URLs or direct https:// audio URLs with smooth fade in/out.
 * Disabled by default; starts upon user interaction.
 */
export class AudioEngine {
  private audio: HTMLAudioElement | null = null;
  private currentSrc = DEFAULT_AUDIO_SRC;
  private fadeTimer: number | null = null;
  private enabled = false;
  private onStateChange?: (enabled: boolean) => void;
  private onError?: (message: string) => void;

  public setOnStateChange(cb: (enabled: boolean) => void): void {
    this.onStateChange = cb;
  }

  public setOnError(cb: (message: string) => void): void {
    this.onError = cb;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getSource(): string {
    return this.currentSrc;
  }

  /**
   * Switches the active soundtrack. Passing empty/undefined restores default.
   * If sound is currently playing, the new track starts smoothly.
   */
  public setSource(source?: string | null): void {
    const nextSrc = source && source.trim().length > 0 ? source.trim() : DEFAULT_AUDIO_SRC;
    if (nextSrc === this.currentSrc) return;

    this.currentSrc = nextSrc;
    this.clearFade();

    if (!this.audio) return;

    const wasEnabled = this.enabled;
    this.audio.pause();
    this.audio.src = nextSrc;
    this.audio.currentTime = 0;
    this.audio.volume = 0;
    this.audio.load();

    if (wasEnabled) {
      this.startPlayback();
    }
  }

  public setEnabled(next: boolean): void {
    if (next === this.enabled) return;
    this.enabled = next;

    if (next) {
      this.startPlayback();
    } else {
      this.fadeTo(0, 450, true);
    }
  }

  public toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof Audio === 'undefined') return null;
    if (!this.audio) {
      const el = new Audio(this.currentSrc);
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0;
      el.addEventListener('error', () => {
        if (this.currentSrc !== DEFAULT_AUDIO_SRC) {
          this.onError?.('Custom audio could not be loaded. Switched back to default music.');
          this.currentSrc = DEFAULT_AUDIO_SRC;
          el.src = DEFAULT_AUDIO_SRC;
          el.load();
          if (this.enabled) {
            void el.play().then(() => this.fadeTo(TARGET_VOLUME, 700, false)).catch(() => {
              this.enabled = false;
              this.onStateChange?.(false);
            });
          }
        }
      });
      this.audio = el;
    }
    return this.audio;
  }

  private startPlayback(): void {
    const audio = this.ensureAudio();
    if (!audio) {
      this.enabled = false;
      this.onStateChange?.(false);
      return;
    }

    this.clearFade();
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          if (this.enabled) {
            this.fadeTo(TARGET_VOLUME, 900, false);
          } else {
            audio.pause();
          }
        })
        .catch(() => {
          this.enabled = false;
          this.onStateChange?.(false);
        });
    } else {
      this.fadeTo(TARGET_VOLUME, 900, false);
    }
  }

  private fadeTo(target: number, durationMs: number, pauseAtEnd: boolean): void {
    const audio = this.audio;
    if (!audio) return;

    this.clearFade();
    const startVol = audio.volume;
    const startTime = performance.now();

    const step = () => {
      const elapsed = performance.now() - startTime;
      const t = Math.min(1, elapsed / Math.max(1, durationMs));
      audio.volume = Math.max(0, Math.min(1, startVol + (target - startVol) * t));

      if (t < 1) {
        this.fadeTimer = window.setTimeout(step, 24);
      } else {
        this.fadeTimer = null;
        if (pauseAtEnd && !this.enabled) {
          audio.pause();
        }
      }
    };

    step();
  }

  private clearFade(): void {
    if (this.fadeTimer !== null) {
      window.clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  public playSceneChime(_scene: SceneId): void {
    // Kept as a no-op so no synthetic chime overlaps the music track.
  }

  public dispose(): void {
    this.clearFade();
    if (this.audio) {
      this.audio.pause();
      this.audio.currentTime = 0;
      this.audio.src = '';
      this.audio = null;
    }
    this.enabled = false;
  }
}
