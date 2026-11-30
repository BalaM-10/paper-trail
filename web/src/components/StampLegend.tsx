import { Stamp } from "./Stamp";

/** One short plain line per stamp. */
export const LEGEND: [verdict: string, meaning: string][] = [
  ["SUPPORTED", "The evidence agrees with the statement."],
  ["CONTRADICTED", "The evidence shows otherwise."],
  ["UNVERIFIED", "No evidence either way. Not the same as wrong."],
  ["NO_STATEMENT", "Files changed and the agent said nothing."],
];

/**
 * A key to the four stamps, always on the page. It sits on a paper-coloured card: a
 * stamp's ink is blended into the paper below it, so on the dark stage it would vanish.
 */
export function StampLegend() {
  return (
    <ul className="stamp-legend" aria-label="What the stamps mean">
      {LEGEND.map(([verdict, meaning]) => (
        <li key={verdict} className="stamp-legend__item">
          <Stamp verdict={verdict} />
          <span className="stamp-legend__meaning">{meaning}</span>
        </li>
      ))}
    </ul>
  );
}
