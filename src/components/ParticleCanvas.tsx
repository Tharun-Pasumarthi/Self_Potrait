import { MutableRefObject, useEffect, useRef } from 'react';
import { Person } from '../data/names';
import { AnimationManager } from '../engine/AnimationManager';
import { ParticleEngine } from '../engine/ParticleEngine';
import { useResponsiveCanvas } from '../hooks/useResponsiveCanvas';

interface ParticleCanvasProps {
  people: readonly Person[];
  portraitImage?: string;
  managerRef: MutableRefObject<AnimationManager>;
  engineRef: MutableRefObject<ParticleEngine | null>;
  onFrameSync: () => void;
}

export function ParticleCanvas({
  people,
  portraitImage,
  managerRef,
  engineRef,
  onFrameSync,
}: ParticleCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const metrics = useResponsiveCanvas(containerRef);

  // Initialize ParticleEngine once on mount
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new ParticleEngine(canvas, people, portraitImage);
    engineRef.current = engine;
    engine.resize(metrics.width, metrics.height, metrics.dpr);
    engine.setReducedMotion(metrics.reducedMotion);

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      const snapshot = managerRef.current.update(dt);
      engine.updateAndRender(dt, snapshot);
      onFrameSync();

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setPortraitImage(portraitImage);
  }, [portraitImage, engineRef]);

  // Update people list if updated
  useEffect(() => {
    engineRef.current?.setPeople(people);
  }, [people, engineRef]);

  // Update responsive dimensions & reduced-motion preference
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.resize(metrics.width, metrics.height, metrics.dpr);
    engine.setReducedMotion(metrics.reducedMotion);
  }, [metrics.width, metrics.height, metrics.dpr, metrics.reducedMotion, engineRef]);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-0 overflow-hidden ambient-backdrop touch-none"
      onPointerMove={(e) => {
        engineRef.current?.setPointer(e.clientX, e.clientY, true);
      }}
      onPointerDown={(e) => {
        engineRef.current?.setPointer(e.clientX, e.clientY, true);
      }}
      onPointerLeave={() => {
        engineRef.current?.setPointer(-9999, -9999, false);
      }}
      onPointerUp={() => {
        engineRef.current?.setPointer(-9999, -9999, false);
      }}
    >
      <canvas
        ref={canvasRef}
        aria-label="Interactive particle canvas displaying names forming a heart and infinity symbol"
        className="block h-full w-full"
      />
    </div>
  );
}
