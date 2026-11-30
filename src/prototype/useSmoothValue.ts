import { useEffect, useRef, useState } from 'react';

/**
 * Smoothly interpolates a numeric value with cubic ease-out so KPI numbers
 * glide calmly instead of snapping abruptly when scenarios or parameters change.
 */
export function useSmoothNumber(target: number, durationMs = 360): number {
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(target);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    const startVal = currentRef.current;
    const delta = target - startVal;
    if (Math.abs(delta) < 0.01) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }

    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Smooth cubic ease-out (no overshoot / bounce)
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = startVal + delta * eased;
      currentRef.current = next;
      setDisplay(next);

      if (progress < 1) {
        frameRef.current = requestAnimationFrame(tick);
      } else {
        currentRef.current = target;
        setDisplay(target);
      }
    };

    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, [target, durationMs]);

  return display;
}
