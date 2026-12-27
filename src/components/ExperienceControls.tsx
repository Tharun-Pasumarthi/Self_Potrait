import {
  Download,
  Film,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SCENE_ORDER, SceneId } from '../engine/AnimationManager';

interface ExperienceControlsProps {
  scene: SceneId;
  isPaused: boolean;
  soundEnabled: boolean;
  isFullscreen: boolean;
  isExportingPng: boolean;
  isRecordingVideo: boolean;
  recordingProgress: number;
  onTogglePause: () => void;
  onReplay: () => void;
  onToggleSound: () => void;
  onToggleFullscreen: () => void;
  onExportPng: () => void;
  onToggleRecordVideo: () => void;
  onJumpToScene: (scene: SceneId) => void;
}

const SCENE_LABELS: Record<SceneId, string> = {
  intro: 'Intro',
  portrait: 'Portrait',
};

export function ExperienceControls({
  scene,
  isPaused,
  soundEnabled,
  isFullscreen,
  isExportingPng,
  isRecordingVideo,
  recordingProgress,
  onTogglePause,
  onReplay,
  onToggleSound,
  onToggleFullscreen,
  onExportPng,
  onToggleRecordVideo,
  onJumpToScene,
}: ExperienceControlsProps) {
  return (
    <aside
      aria-label="Experience controls"
      className="fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/10 bg-[#0c0a0f]/70 px-3 py-1.5 text-xs text-white/80 shadow-[0_8px_32px_rgba(0,0,0,0.6)] backdrop-blur-xl sm:bottom-6 sm:gap-2 sm:px-4 sm:py-2"
    >
      {/* Subtle scene dots: Intro / Portrait */}
      <div
        className="mr-1 hidden items-center gap-1.5 border-r border-white/10 pr-3 sm:flex"
        role="group"
        aria-label="Scene navigation"
      >
        {SCENE_ORDER.map((s) => {
          const active = s === scene;
          return (
            <button
              key={s}
              type="button"
              onClick={() => onJumpToScene(s)}
              title={SCENE_LABELS[s]}
              aria-label={`Jump to ${SCENE_LABELS[s]} scene`}
              aria-current={active ? 'step' : undefined}
              className={`group relative flex h-5 items-center justify-center rounded-full px-1 transition-all focus:outline-none focus-visible:ring-1 focus-visible:ring-pink-300/60 ${
                active ? 'w-6' : 'w-3 opacity-55 hover:opacity-95'
              }`}
            >
              <span
                className={`block h-1.5 rounded-full transition-all duration-300 ${
                  active
                    ? 'w-5 bg-gradient-to-r from-pink-300 via-purple-300 to-amber-200 shadow-[0_0_8px_rgba(255,143,177,0.6)]'
                    : 'w-1.5 bg-white/45 group-hover:bg-white/80'
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Play / Pause */}
      <button
        type="button"
        onClick={onTogglePause}
        aria-label={isPaused ? 'Resume animation' : 'Pause animation'}
        title={isPaused ? 'Resume' : 'Pause'}
        className="flex h-8 w-8 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-300/50"
      >
        {isPaused ? (
          <Play className="h-3.5 w-3.5 fill-current" />
        ) : (
          <Pause className="h-3.5 w-3.5" />
        )}
      </button>

      {/* Replay */}
      <button
        type="button"
        onClick={onReplay}
        aria-label="Replay experience"
        title="Replay"
        className="flex h-8 w-8 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-300/50"
      >
        <RotateCcw className="h-3.5 w-3.5" />
      </button>

      {/* Sound (OFF by default) */}
      <button
        type="button"
        onClick={onToggleSound}
        aria-label={soundEnabled ? 'Mute ambient sound' : 'Enable ambient sound'}
        aria-pressed={soundEnabled}
        title={soundEnabled ? 'Sound On' : 'Sound Off'}
        className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-300/50 ${
          soundEnabled
            ? 'bg-pink-400/15 text-pink-200 hover:bg-pink-400/25'
            : 'text-white/65 hover:bg-white/10 hover:text-white'
        }`}
      >
        {soundEnabled ? (
          <Volume2 className="h-3.5 w-3.5" />
        ) : (
          <VolumeX className="h-3.5 w-3.5" />
        )}
      </button>

      {/* Export high-res PNG */}
      <button
        type="button"
        onClick={onExportPng}
        disabled={isExportingPng || scene !== 'portrait'}
        aria-label="Download portrait as PNG"
        title="Download PNG"
        className="flex h-8 w-8 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-300/50 disabled:opacity-35"
      >
        {isExportingPng ? (
          <LoaderCircle className="h-3.5 w-3.5 animate-spin text-amber-200" />
        ) : (
          <Download className="h-3.5 w-3.5" />
        )}
      </button>

      {/* Record animation video (.mp4 / .webm) */}
      <button
        type="button"
        onClick={onToggleRecordVideo}
        aria-label={isRecordingVideo ? 'Stop video recording' : 'Record zoom animation video'}
        title={isRecordingVideo ? `Recording ${Math.round(recordingProgress * 100)}% (click to cancel)` : 'Export video'}
        className={`flex h-8 items-center justify-center gap-1 rounded-full px-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-300/50 ${
          isRecordingVideo
            ? 'bg-rose-500/25 text-rose-200 hover:bg-rose-500/35'
            : 'w-8 px-0 text-white/70 hover:bg-white/10 hover:text-pink-100'
        }`}
      >
        {isRecordingVideo ? (
          <>
            <Square className="h-3 w-3 fill-current" />
            <span className="font-mono text-[10px] tabular-nums">
              {Math.round(recordingProgress * 100)}%
            </span>
          </>
        ) : (
          <Film className="h-3.5 w-3.5" />
        )}
      </button>

      {/* Fullscreen */}
      <button
        type="button"
        onClick={onToggleFullscreen}
        aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
        aria-pressed={isFullscreen}
        title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
        className="flex h-8 w-8 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-300/50"
      >
        {isFullscreen ? (
          <Minimize2 className="h-3.5 w-3.5" />
        ) : (
          <Maximize2 className="h-3.5 w-3.5" />
        )}
      </button>
    </aside>
  );
}
