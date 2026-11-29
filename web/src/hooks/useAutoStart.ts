import { useEffect, useRef, useState } from "react";

/** How long the page waits, untouched, before the demo starts printing by itself. */
export const AUTO_START_MS = 1500;

/** What counts as the visitor touching the page. */
const TOUCHES = ["keydown", "pointerdown", "click"] as const;

/**
 * Start something by itself once the page has been left alone for `ms`.
 *
 * The wait begins when `ready` becomes true. The first key press or click anywhere
 * on the page, before the time is up, cancels it for good, and it never runs more
 * than once. Returns true while it is waiting to start.
 */
export function useAutoStart(ready: boolean, start: () => void, ms = AUTO_START_MS): boolean {
  const [state, setState] = useState<"waiting" | "cancelled" | "started">("waiting");
  const startRef = useRef(start);
  startRef.current = start;
  const over = state !== "waiting";

  useEffect(() => {
    if (over) return;
    const cancel = () => setState((s) => (s === "waiting" ? "cancelled" : s));
    for (const type of TOUCHES) window.addEventListener(type, cancel, true);
    return () => {
      for (const type of TOUCHES) window.removeEventListener(type, cancel, true);
    };
  }, [over]);

  useEffect(() => {
    if (!ready || over) return;
    const id = setTimeout(() => {
      setState("started");
      startRef.current();
    }, ms);
    return () => clearTimeout(id);
  }, [ready, over, ms]);

  return ready && !over;
}
