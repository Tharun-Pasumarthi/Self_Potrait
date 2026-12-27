export type SceneId = 'intro' | 'portrait';

export interface SceneSnapshot {
  scene: SceneId;
  sceneElapsed: number;
  sceneDuration: number;
  sceneProgress: number; // [0, 1]
  portraitBuildProgress: number; // [0, 1] camera tour / scroll progress
  totalElapsed: number;
  isPaused: boolean;
  introLineIndex: number;
  hasCompletedJourney: boolean;
}

export const SCENE_DURATIONS: Record<SceneId, number> = {
  intro: 10.5,
  portrait: 16.0,
};

export const SCENE_ORDER: readonly SceneId[] = ['intro', 'portrait'];

export class AnimationManager {
  private scene: SceneId = 'intro';
  private sceneElapsed = 0;
  private totalElapsed = 0;
  private paused = false;
  private completedJourney = false;
  private manualOverride = false;
  private portraitTarget = 0;
  private portraitSmooth = 0;
  private onSceneChange?: (scene: SceneId) => void;

  constructor(onSceneChange?: (scene: SceneId) => void) {
    this.onSceneChange = onSceneChange;
  }

  public setOnSceneChange(cb: (scene: SceneId) => void): void {
    this.onSceneChange = cb;
  }

  public setPortraitBuildProgress(progress: number): void {
    this.manualOverride = true;
    this.portraitTarget = Math.min(1, Math.max(0, progress));
    this.sceneElapsed = this.portraitTarget * SCENE_DURATIONS.portrait;
    if (this.scene === 'portrait' && this.portraitTarget >= 0.86) {
      this.completedJourney = true;
    }
  }

  public resumeAutoPortraitTour(): void {
    this.manualOverride = false;
  }

  public update(dt: number): SceneSnapshot {
    const clampedDt = Math.min(dt, 0.05);

    if (!this.paused) {
      this.totalElapsed += clampedDt;

      if (this.scene === 'intro') {
        this.sceneElapsed += clampedDt;
        if (this.sceneElapsed >= SCENE_DURATIONS.intro) {
          this.scene = 'portrait';
          this.sceneElapsed = 0;
          this.manualOverride = false;
          this.portraitTarget = 0;
          this.portraitSmooth = 0;
          this.onSceneChange?.('portrait');
        }
      } else {
        if (!this.manualOverride) {
          this.sceneElapsed = Math.min(
            SCENE_DURATIONS.portrait,
            this.sceneElapsed + clampedDt,
          );
          this.portraitTarget = Math.min(
            1,
            this.sceneElapsed / SCENE_DURATIONS.portrait,
          );
        }
        if (this.portraitTarget >= 0.88) {
          this.completedJourney = true;
        }
      }
    }

    // Frame-rate independent exponential smoothing for silky scrubbing
    const alpha = 1 - Math.exp(-9.5 * clampedDt);
    this.portraitSmooth += (this.portraitTarget - this.portraitSmooth) * alpha;
    if (Math.abs(this.portraitTarget - this.portraitSmooth) < 0.0005) {
      this.portraitSmooth = this.portraitTarget;
    }

    return this.getSnapshot();
  }

  public skipIntro(): SceneSnapshot {
    if (this.scene === 'intro') {
      this.scene = 'portrait';
      this.sceneElapsed = 0;
      this.manualOverride = false;
      this.portraitTarget = 0;
      this.portraitSmooth = 0;
      this.onSceneChange?.('portrait');
    }
    return this.getSnapshot();
  }

  public replay(skipIntro = false): SceneSnapshot {
    this.scene = skipIntro ? 'portrait' : 'intro';
    this.sceneElapsed = 0;
    this.totalElapsed = 0;
    this.paused = false;
    this.completedJourney = false;
    this.manualOverride = false;
    this.portraitTarget = 0;
    this.portraitSmooth = 0;
    this.onSceneChange?.(this.scene);
    return this.getSnapshot();
  }

  public jumpToScene(scene: SceneId): SceneSnapshot {
    this.scene = scene;
    this.sceneElapsed = 0;
    this.completedJourney = false;
    this.manualOverride = false;
    this.portraitTarget = 0;
    this.portraitSmooth = 0;
    this.onSceneChange?.(scene);
    return this.getSnapshot();
  }

  public pause(): void {
    this.paused = true;
  }

  public resume(): void {
    this.paused = false;
  }

  public togglePause(): boolean {
    this.paused = !this.paused;
    return this.paused;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public getSnapshot(): SceneSnapshot {
    const duration = SCENE_DURATIONS[this.scene];
    const progress = Math.min(1, Math.max(0, this.sceneElapsed / duration));

    let introLineIndex = 0;
    if (this.scene === 'intro') {
      if (this.sceneElapsed < 3.3) {
        introLineIndex = 0;
      } else if (this.sceneElapsed < 6.7) {
        introLineIndex = 1;
      } else {
        introLineIndex = 2;
      }
    }

    return {
      scene: this.scene,
      sceneElapsed: this.sceneElapsed,
      sceneDuration: duration,
      sceneProgress: progress,
      portraitBuildProgress: this.portraitSmooth,
      totalElapsed: this.totalElapsed,
      isPaused: this.paused,
      introLineIndex,
      hasCompletedJourney: this.completedJourney,
    };
  }
}
