import { useEffect, useState } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

function current(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(QUERY).matches;
}

/**
 * True when the visitor's system asks for less motion. Follows changes while the
 * page is open. A browser without matchMedia counts as no preference.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(current);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const list = window.matchMedia(QUERY);
    const update = () => setReduced(list.matches);
    update();
    list.addEventListener?.("change", update);
    return () => list.removeEventListener?.("change", update);
  }, []);
  return reduced;
}
