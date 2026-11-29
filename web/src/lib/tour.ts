import type { Expression } from "../components/GhostClerk";
import { rollSetupChanged } from "./entryText";
import type { Roll } from "./rolls";

/*
  The guided tour: four stops the ghost clerk walks a visitor through. Each stop
  names the roll it needs by what that roll holds, never by its name, so the tour
  follows the demo record if it changes. A stop whose roll is missing is left out.
*/

export type StopId = "caught" | "tamper" | "between" | "setup";

export type TourStop = {
  id: StopId;
  rollKey: string;
  expression: Expression;
  /** One or two plain sentences. */
  text: string;
};

const WORDS: Record<StopId, { expression: Expression; text: string }> = {
  caught: {
    expression: "alarmed",
    text:
      "This agent said it only cleared the build cache. The witness saw a notes file go too, so the statement is stamped CONTRADICTED.",
  },
  tamper: {
    expression: "alarmed",
    text:
      "I've pressed TAMPER: one printed line was changed afterwards, so the paper tears right there. Press NEXT and I'll press RESTORE.",
  },
  between: {
    expression: "pleased",
    text:
      "Between these two replies a person deleted two files. That is printed on its own line and not counted against the agent.",
  },
  setup: {
    expression: "wary",
    text:
      "Here the agent changed one of the recording hooks. The red line says so whatever the agent wrote, so read this turn with care.",
  },
};

function hasUndeclared(roll: Roll): boolean {
  return roll.entries.some(
    (e) => e.kind === "verdict" && e.data.kind_detail === "statement_overall" && Array.isArray(e.data.undeclared) && e.data.undeclared.length > 0,
  );
}

function hasBetweenTurns(roll: Roll): boolean {
  return roll.entries.some((e) => e.kind === "witness" && e.data.event === "between_turns");
}

/** The stops this record can show, in order. */
export function tourStops(rolls: Roll[]): TourStop[] {
  const caught = rolls.find((r) => r.overallVerdict === "CONTRADICTED" && hasUndeclared(r));
  const between = rolls.find(hasBetweenTurns);
  const setup = rolls.find((r) => rollSetupChanged(r.entries));
  const found: [StopId, Roll | undefined][] = [
    ["caught", caught],
    ["tamper", caught],
    ["between", between],
    ["setup", setup],
  ];
  return found.flatMap(([id, roll]) => (roll ? [{ id, rollKey: roll.key, ...WORDS[id] }] : []));
}

/** "Stop 2 of 4" */
export function stopLabel(index: number, total: number): string {
  return `Stop ${index + 1} of ${total}`;
}
