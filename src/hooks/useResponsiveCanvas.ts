import { RefObject, useEffect, useState } from 'react';

export interface CanvasMetrics {
  width: number;
  height: number;
  dpr: number;
  reducedMotion: boolean;
}

export function useResponsiveCanvas(
  containerRef: RefObject<HTMLElement | null>,
): CanvasMetrics {
  const [metrics, setMetrics] = useState<CanvasMetrics>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
    dpr:
      typeof window !== 'undefined'
        ? Math.min(window.devicePixelRatio || 1, 2)
        : 1,
    reducedMotion:
      typeof window !== 'undefined'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : false,
  }));

  useEffect(() => {
    const updateSize = () => {
      const el = containerRef.current;
      const width = el ? el.clientWidth : window.innerWidth;
      const height = el ? el.clientHeight : window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      setMetrics((prev) =>
        prev.width === width && prev.height === height && prev.dpr === dpr
          ? prev
          : { ...prev, width, height, dpr },
      );
    };

    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotionChange = (e: MediaQueryListEvent) => {
      setMetrics((prev) => ({ ...prev, reducedMotion: e.matches }));
    };

    updateSize();

    let observer: ResizeObserver | null = null;
    if (containerRef.current && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateSize);
      observer.observe(containerRef.current);
    }

    window.addEventListener('resize', updateSize);
    mediaQuery.addEventListener('change', onMotionChange);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateSize);
      mediaQuery.removeEventListener('change', onMotionChange);
    };
  }, [containerRef]);

  return metrics;
}
