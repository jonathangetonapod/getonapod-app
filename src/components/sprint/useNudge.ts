import { useEffect, useRef, type DependencyList } from 'react';

/** A short settle-in animation each time `deps` change (skipped for reduced motion). */
export const useNudge = <T extends HTMLElement>(deps: DependencyList, distance = 5) => {
  const ref = useRef<T>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const el = ref.current;
    if (!el?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    el.getAnimations?.().forEach((a) => a.cancel());
    el.animate(
      [{ opacity: 0.55, transform: `translateY(${distance}px)` }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: 210, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
};

