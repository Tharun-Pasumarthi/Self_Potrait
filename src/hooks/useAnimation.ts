import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimationManager, SceneId } from '../engine/AnimationManager';
import { AudioEngine } from '../engine/AudioEngine';

export interface UIAnimationState {
  scene: SceneId;
  introLineIndex: number;
  finalMessageVisible: boolean;
  portraitBuildProgress: number;
  isPaused: boolean;
  hasCompletedJourney: boolean;
  soundEnabled: boolean;
  isFullscreen: boolean;
}

export function useAnimation(onReplayCanvas?: () => void) {
  const managerRef = useRef<AnimationManager>(new AnimationManager());
  const audioRef = useRef<AudioEngine>(new AudioEngine());

  const [uiState, setUiState] = useState<UIAnimationState>({
    scene: 'intro',
    introLineIndex: 0,
    finalMessageVisible: false,
    portraitBuildProgress: 0,
    isPaused: false,
    hasCompletedJourney: false,
    soundEnabled: false,
    isFullscreen: false,
  });

  useEffect(() => {
    const manager = managerRef.current;
    const audio = audioRef.current;

    manager.setOnSceneChange((nextScene) => {
      audio.playSceneChime(nextScene);
    });
    audio.setOnStateChange((enabled) => {
      setUiState((prev) =>
        prev.soundEnabled === enabled ? prev : { ...prev, soundEnabled: enabled },
      );
    });

    const onFullscreenChange = () => {
      setUiState((prev) => ({
        ...prev,
        isFullscreen: Boolean(document.fullscreenElement),
      }));
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      audio.dispose();
    };
  }, []);

  const syncFromSnapshot = useCallback(() => {
    const snap = managerRef.current.getSnapshot();
    const finalMessageVisible =
      snap.scene === 'portrait' && snap.portraitBuildProgress >= 0.85;
    const roundedBuild = Math.round(snap.portraitBuildProgress * 100) / 100;

    setUiState((prev) => {
      if (
        prev.scene === snap.scene &&
        prev.introLineIndex === snap.introLineIndex &&
        prev.finalMessageVisible === finalMessageVisible &&
        prev.portraitBuildProgress === roundedBuild &&
        prev.isPaused === snap.isPaused &&
        prev.hasCompletedJourney === snap.hasCompletedJourney
      ) {
        return prev;
      }
      return {
        ...prev,
        scene: snap.scene,
        introLineIndex: snap.introLineIndex,
        finalMessageVisible,
        portraitBuildProgress: roundedBuild,
        isPaused: snap.isPaused,
        hasCompletedJourney: snap.hasCompletedJourney,
      };
    });
  }, []);

  const setPortraitScrollProgress = useCallback(
    (progress: number) => {
      managerRef.current.setPortraitBuildProgress(progress);
      syncFromSnapshot();
    },
    [syncFromSnapshot],
  );

  const resumePortraitAutoTour = useCallback(() => {
    managerRef.current.resumeAutoPortraitTour();
    managerRef.current.resume();
    syncFromSnapshot();
  }, [syncFromSnapshot]);

  const skipIntro = useCallback(() => {
    managerRef.current.skipIntro();
    syncFromSnapshot();
  }, [syncFromSnapshot]);

  const replay = useCallback(
    (skipIntroFlag = false) => {
      onReplayCanvas?.();
      managerRef.current.replay(skipIntroFlag);
      syncFromSnapshot();
    },
    [onReplayCanvas, syncFromSnapshot],
  );

  const togglePause = useCallback(() => {
    managerRef.current.togglePause();
    syncFromSnapshot();
  }, [syncFromSnapshot]);

  const toggleSound = useCallback(() => {
    const next = audioRef.current.toggle();
    setUiState((prev) => ({ ...prev, soundEnabled: next }));
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if blocked in embedded preview
    }
  }, []);

  const jumpToScene = useCallback(
    (scene: SceneId) => {
      managerRef.current.jumpToScene(scene);
      syncFromSnapshot();
    },
    [syncFromSnapshot],
  );

  const setAudioSource = useCallback((source?: string | null) => {
    audioRef.current.setSource(source);
  }, []);

  const setAudioErrorHandler = useCallback((cb: (message: string) => void) => {
    audioRef.current.setOnError(cb);
  }, []);

  return {
    managerRef,
    uiState,
    syncFromSnapshot,
    setPortraitScrollProgress,
    resumePortraitAutoTour,
    skipIntro,
    replay,
    togglePause,
    toggleSound,
    toggleFullscreen,
    jumpToScene,
    setAudioSource,
    setAudioErrorHandler,
  };
}
