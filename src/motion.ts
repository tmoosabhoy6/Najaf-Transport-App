import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

export const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A number that rolls to its new value (ease-out quart). Starts from 0 on first show. */
export function useCount(n: number, ms = 700) {
  const [v, setV] = useState(() => (reduced() ? n : 0));
  const from = useRef(reduced() ? n : 0);
  useEffect(() => {
    if (reduced() || from.current === n) { setV(n); from.current = n; return; }
    const a = from.current, start = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - k, 4);
      setV(Math.round(a + (n - a) * e));
      if (k < 1) raf = requestAnimationFrame(step); else from.current = n;
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = n; };
  }, [n, ms]);
  return v;
}

/** Position of the active child, for an indicator that glides to it. */
export function useIndicator(ref: RefObject<HTMLElement | null>, selector: string, deps: unknown[]) {
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = ref.current?.querySelector<HTMLElement>(selector);
      if (!el) { setBox(null); return; }
      setBox({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return box;
}

/** Run a state change inside a view transition when the browser has them. */
export function transition(fn: () => void) {
  const d = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (d.startViewTransition && !reduced()) d.startViewTransition(fn);
  else fn();
}

/** Remember the previous value (to know which way the date moved). */
export function usePrevious<T>(v: T) {
  const r = useRef(v);
  const prev = r.current;
  useEffect(() => { r.current = v; }, [v]);
  return prev;
}
