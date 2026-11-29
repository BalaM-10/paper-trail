import { useEffect, useRef } from "react";
import { soundsFor, type Moment, type Sounder } from "../lib/sound";

/**
 * Plays the printer's sounds as the paper changes: a rattle per printed line, a
 * thump per stamp, one burst for SKIP TO END, a rip when the paper tears. Silent
 * while `on` is false; the page still keeps track, so turning sound on later does
 * not replay what already happened.
 */
export function usePrinterSounds(sounder: Sounder | null, on: boolean, now: Moment, lines: { kind: string }[]): void {
  const last = useRef<Moment>(now);
  useEffect(() => {
    const before = last.current;
    // A new paper starts blank. In the render where it arrives the count may still be
    // the old paper's, so remember it as empty: the next change is measured from 0.
    last.current = before.paper !== now.paper ? { ...now, cursor: 0 } : now;
    if (!on || sounder === null) return;
    for (const event of soundsFor(before, now, lines)) sounder.play(event);
    // `lines` is not a dependency: it belongs to `now.paper` and changes only with it
  }, [now.paper, now.cursor, now.torn, on, sounder]);
}
