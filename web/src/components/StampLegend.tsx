import { Stamp } from "./Stamp";

/** One short plain line per stamp. */
export const LEGEND: [verdict: string, meaning: string][] = [
  ["SUPPORTED", "The evidence agrees with the statement."],
  ["CONTRADICTED", "The evidence shows otherwise."],
  ["UNVERIFIED", "No evidence either way. Not the same as wrong."],
  ["NO_STATEMENT", "Files changed and the agent said nothing."],
];

/**
 * A key to the four stamps, above the list of rolls: one small line with an arrow,
 * closed until the visitor opens it, so the rolls keep their place. Inside, a paper
 * card (a stamp's ink is blended into the paper below it, so on the dark stage it would
 * vanish) with one row per stamp: the stamp on the left, its meaning on the right.
 */
export function StampLegend() {
  return (
    <details className="stamp-legend">
      <summary className="stamp-legend__toggle">What the stamps mean</summary>
      <ul className="stamp-legend__list" aria-label="What the stamps mean">
        {LEGEND.map(([verdict, meaning]) => (
          <li key={verdict} className="stamp-legend__item">
            <span className="stamp-legend__stamp">
              <Stamp verdict={verdict} />
            </span>
            <span className="stamp-legend__meaning">{meaning}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
