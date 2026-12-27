import { AnimatePresence, motion } from 'framer-motion';
import { RotateCcw, Compass } from 'lucide-react';
import { FaceRegion } from '../engine/FaceDetector';
import { DEFAULT_FACE_REGION, computePortraitCamera } from '../engine/ParticleEngine';

interface FinalSceneProps {
  isPortraitScene: boolean;
  buildProgress: number;
  messageVisible: boolean;
  isSearching: boolean;
  searchedName: string | null;
  nameCount: number;
  glyphCount: number;
  faceRegions: FaceRegion[];
  isFreeExplore: boolean;
  onResetExplore: () => void;
  onSeekProgress: (progress: number) => void;
  onReplay: () => void;
}

const PORTRAIT_MILESTONES = [
  { label: 'NAMES', progress: 0.0 },
  { label: 'FACE', progress: 0.42 },
  { label: 'FULL', progress: 0.84 },
  { label: 'FAMILY', progress: 0.96 },
] as const;

export function FinalScene({
  isPortraitScene,
  buildProgress,
  messageVisible,
  isSearching,
  searchedName,
  nameCount,
  glyphCount,
  faceRegions,
  isFreeExplore,
  onResetExplore,
  onSeekProgress,
  onReplay,
}: FinalSceneProps) {
  if (!isPortraitScene) return null;

  const activeFaces = faceRegions.length > 0 ? faceRegions : [DEFAULT_FACE_REGION];
  const primaryFace = activeFaces[0];
  const cam = computePortraitCamera(buildProgress, activeFaces);
  const glyphLabel =
    glyphCount > 0 ? `${(glyphCount / 1000).toFixed(1)}k chars` : 'building...';
  const detectorTag =
    primaryFace.source === 'mediapipe'
      ? 'ML'
      : primaryFace.source === 'native'
        ? 'native'
        : primaryFace.source === 'heuristic'
          ? 'auto'
          : 'center';
  const faceLabel =
    activeFaces.length > 1
      ? `${activeFaces.length} faces (${detectorTag})`
      : `face: ${detectorTag}`;

  return (
    <>
      {/* Subtle Reference-Style Camera HUD (top corners) */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between px-4 pt-3 font-mono text-[10px] tracking-[0.14em] text-white/50 sm:px-6 sm:pt-4 sm:text-[11px]">
        <div className="hidden flex-col gap-0.5 border-t border-l border-white/15 pt-1.5 pl-2 sm:flex">
          <span className="text-white/75">ONE_UNFORGETTABLE_JOURNEY</span>
          <span>
            {nameCount} names · {glyphLabel} · {faceLabel}
          </span>
        </div>
        <div className="ml-auto flex flex-col items-end gap-0.5 border-t border-r border-white/15 pt-1.5 pr-2 text-right">
          <span className="text-pink-200/80">
            • {isSearching
              ? `SEARCH · ${searchedName ?? ''}`
              : isFreeExplore
                ? 'EXPLORE MODE'
                : cam.stageLabel}
          </span>
          <span className="tabular-nums text-white/70">
            {isSearching ? '3.8× FOCUS' : isFreeExplore ? 'pinch · drag' : `zoom ${cam.zoom.toFixed(1)}×`}
          </span>
        </div>
      </div>

      {/* Quick Return-to-Tour pill when user is freely zoomed/panned */}
      {isFreeExplore && (
        <div className="pointer-events-auto fixed left-1/2 top-16 z-30 -translate-x-1/2 sm:top-14">
          <button
            type="button"
            onClick={onResetExplore}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/35 bg-[#120e12]/85 px-3.5 py-1.5 text-[10px] font-mono tracking-[0.14em] text-amber-100 uppercase shadow-lg backdrop-blur-md transition-colors hover:border-amber-200/65 hover:bg-[#1e171e]"
          >
            <Compass className="h-3 w-3" />
            Return to tour
          </button>
        </div>
      )}

      {/* Sleek Bottom Portrait Timeline Milestones (scroll or click to jump) */}
      <div className="pointer-events-auto fixed inset-x-0 bottom-[64px] z-20 mx-auto flex max-w-xl flex-col items-center px-4 sm:bottom-[76px]">
        <div className="flex w-full items-center justify-between gap-1 text-[9px] font-mono tracking-[0.14em] text-white/45 sm:text-[10px]">
          {PORTRAIT_MILESTONES.map((m) => {
            const active = Math.abs(buildProgress - m.progress) < 0.08;
            return (
              <button
                key={m.label}
                type="button"
                onClick={() => onSeekProgress(m.progress)}
                className={`rounded px-1 py-0.5 transition-colors hover:text-white focus:outline-none ${
                  active ? 'text-pink-200' : 'text-white/45'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
        <div className="mt-1 h-[2px] w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-pink-400 via-amber-200 to-purple-300 transition-[width] duration-150"
            style={{ width: `${Math.round(buildProgress * 100)}%` }}
          />
        </div>
        {!messageVisible && (
          <p className="mt-1.5 text-[10px] tracking-wider text-white/45">
            Scroll to tour · Pinch, wheel, or double-tap to zoom &amp; drag
          </p>
        )}
      </div>

      {/* Final Tribute Reveal once camera pulls back to full portrait */}
      <AnimatePresence>
        {messageVisible && !isSearching && !isFreeExplore && (
          <motion.section
            key="final-scene"
            initial={{ opacity: 0 }}
            animate={{
              opacity: 1,
              transition: { duration: 1.1, ease: [0.22, 1, 0.36, 1] },
            }}
            exit={{
              opacity: 0,
              transition: { duration: 0.6, ease: 'easeInOut' },
            }}
            className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center justify-end bg-gradient-to-t from-[#050505] via-[#050505]/88 to-transparent px-4 pt-12 pb-[102px] text-center sm:px-6 sm:pt-16 sm:pb-[116px]"
            aria-live="polite"
          >
            <div className="relative flex max-w-2xl flex-col items-center">
              <motion.p
                initial={{ opacity: 0, y: 10 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: { delay: 0.08, duration: 0.9, ease: 'easeOut' },
                }}
                className="font-display text-glow-gold text-base font-light italic tracking-wider text-[#F5D08A]/90 sm:text-xl"
              >
                Every memory, woven into one.
              </motion.p>

              <motion.h1
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  scale: 1,
                  transition: { delay: 0.25, duration: 1.0, ease: [0.22, 1, 0.36, 1] },
                }}
                className="font-display text-glow-gold mt-1 text-2xl font-normal tracking-wide text-[#FFF8F2] sm:text-4xl md:text-[2.5rem]"
              >
                One unforgettable journey{' '}
                <span aria-hidden="true" className="inline-block text-pink-400">
                  ❤️
                </span>
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 8 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: { delay: 0.55, duration: 0.9, ease: 'easeOut' },
                }}
                className="mt-1.5 max-w-xl text-xs font-light tracking-[0.04em] text-[#FFF8F2]/80 sm:text-sm md:text-base"
              >
                Different people. Different journeys. One unforgettable family.{' '}
                <span aria-hidden="true" className="text-pink-400">
                  ❤️
                </span>
              </motion.p>

              <motion.button
                type="button"
                onClick={onReplay}
                initial={{ opacity: 0, y: 8 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: { delay: 0.85, duration: 0.75, ease: 'easeOut' },
                }}
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                className="pointer-events-auto mt-3.5 inline-flex items-center gap-2 rounded-full border border-pink-200/20 bg-white/[0.06] px-5 py-1.5 text-xs font-medium tracking-[0.14em] text-[#FFF8F2]/90 uppercase backdrop-blur-md transition-colors hover:border-pink-300/45 hover:bg-white/[0.12] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-300/50 sm:mt-4 sm:py-2"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Replay Experience</span>
              </motion.button>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}
