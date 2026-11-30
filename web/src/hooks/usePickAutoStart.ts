import { useEffect, useRef, useState } from "react";
import { AUTO_START_MS } from "./useAutoStart";

/** What counts as the visitor touching the page after picking a roll. */
const TOUCHES = ["keydown", "pointerdown", "click"] as const;

/**
 * Start a roll the visitor has just picked, after the same short pause the opening roll
 * waits (paper-trail-welcome, R5).
 *
 * `pick` goes up by one each time the visitor picks a different roll (0: none yet). The
 * wait for that pick begins when `ready` is true. A key press or click before the time is
 * up cancels it, as it does for the opening roll. The pick itself is not a touch: the
 * listeners are added after the click that made it. Returns true while it is waiting.
 */
export function usePickAutoStart(pick: number, ready: boolean, start: () => void, ms = AUTO_START_MS): boolean {
  // The newest pick that has started or was cancelled.
  const [settled, setSettled] = useState(0);
  const startRef = useRef(start);
  startRef.current = start;
  const pending = pick > settled;

  useEffect(() => {
    if (!pending) return;
    const cancel = () => setSettled((s) => Math.max(s, pick));
    for (const type of TOUCHES) window.addEventListener(type, cancel, true);
    return () => {
      for (const type of TOUCHES) window.removeEventListener(type, cancel, true);
    };
  }, [pending, pick]);

  useEffect(() => {
    if (!pending || !ready) return;
    const id = setTimeout(() => {
      setSettled((s) => Math.max(s, pick));
      startRef.current();
    }, ms);
    return () => clearTimeout(id);
  }, [pending, ready, pick, ms]);

  return pending && ready;
}
