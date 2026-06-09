import { useEffect, useRef, useState } from "react";

/**
 * Paces how fast streamed text becomes visible, decoupling the render from the
 * bursty arrival of network chunks. The model (and the network) deliver tokens
 * in uneven bumps; revealing them verbatim makes whole blocks pop in at once.
 * This reveals characters on a steady animation-frame cadence instead, so the
 * answer grows at a readable, even pace the way other chat apps do.
 *
 * It pairs with Streamdown's per-word entrance animation: this hook decides
 * when each word appears, Streamdown animates how it fades in.
 */

/** Floor reveal speed when caught up, in characters per second. */
const MIN_CHARS_PER_SECOND = 90;
/** Never trail the received text by more than this; catch up faster if behind. */
const MAX_LAG_MS = 700;

const WHITESPACE = /\s/;

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const useMountEffect = (effect: () => undefined | (() => void)) => {
  useEffect(effect, []);
};

/** Extend `count` forward to the next whitespace so words are never cut mid-reveal. */
const sliceToWordBoundary = (text: string, count: number): string => {
  if (count >= text.length) {
    return text;
  }
  let end = count;
  while (end < text.length && !WHITESPACE.test(text.charAt(end))) {
    end++;
  }
  return text.slice(0, end);
};

export const useSmoothText = (target: string): string => {
  const [visibleCount, setVisibleCount] = useState(0);
  const targetRef = useRef(target);
  targetRef.current = target;
  const visibleRef = useRef(visibleCount);
  visibleRef.current = visibleCount;

  useMountEffect(() => {
    if (prefersReducedMotion()) {
      setVisibleCount(targetRef.current.length);
      return;
    }

    let frame = 0;
    let lastTick: number | null = null;

    const tick = (now: number) => {
      const dt = lastTick === null ? 0 : now - lastTick;
      lastTick = now;

      const remaining = targetRef.current.length - visibleRef.current;
      if (remaining > 0) {
        // Catch-up speed clears the backlog within MAX_LAG_MS, never slower
        // than the floor — so steady output stays smooth and bursts don't lag.
        const charsPerSecond = Math.max(
          MIN_CHARS_PER_SECOND,
          (remaining / MAX_LAG_MS) * 1000
        );
        const advance = Math.max(1, Math.round((charsPerSecond * dt) / 1000));
        setVisibleCount((current) =>
          Math.min(targetRef.current.length, current + advance)
        );
      }

      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  });

  const clamped = Math.min(visibleCount, target.length);
  return sliceToWordBoundary(target, clamped);
};
