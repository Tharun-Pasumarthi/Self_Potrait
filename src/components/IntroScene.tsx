import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';

interface IntroSceneProps {
  visible: boolean;
  lineIndex: number;
  onSkip: () => void;
}

const INTRO_LINES = [
  'Some people make these years unforgettable...',
  'Some became friends. Some became family.',
  'Together, we created memories that will last forever.',
] as const;

export function IntroScene({ visible, lineIndex, onSkip }: IntroSceneProps) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.section
          key="intro-scene"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 1.3, ease: 'easeInOut' } }}
          className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center bg-[#050505]/92 px-6 text-center"
          aria-live="polite"
        >
          {/* Subtle ambient radial glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute h-72 w-72 rounded-full bg-pink-500/10 blur-[110px] sm:h-96 sm:w-96"
          />

          <div className="relative flex min-h-[140px] max-w-3xl items-center justify-center">
            <AnimatePresence mode="wait">
              <motion.p
                key={lineIndex}
                initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
                animate={{
                  opacity: 1,
                  y: 0,
                  filter: 'blur(0px)',
                  transition: { duration: 1.25, ease: [0.22, 1, 0.36, 1] },
                }}
                exit={{
                  opacity: 0,
                  y: -10,
                  filter: 'blur(5px)',
                  transition: { duration: 0.9, ease: 'easeInOut' },
                }}
                className="font-display text-glow-soft text-2xl font-light tracking-wide text-[#FFF8F2]/95 sm:text-4xl md:text-[2.65rem] md:leading-[1.35]"
              >
                {INTRO_LINES[lineIndex] ?? INTRO_LINES[0]}
              </motion.p>
            </AnimatePresence>
          </div>

          <motion.button
            type="button"
            onClick={onSkip}
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.72, transition: { delay: 1.0, duration: 0.8 } }}
            whileHover={{ opacity: 1, scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            className="pointer-events-auto mt-12 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-medium tracking-[0.16em] text-[#FFF8F2]/80 uppercase backdrop-blur-md transition-colors hover:border-pink-300/35 hover:bg-white/[0.08] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-300/50"
          >
            <span>Skip Intro</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </motion.button>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
