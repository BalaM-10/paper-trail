import type { Source } from "../hooks/useEntries";
import type { Roll } from "./rolls";

/*
  Why a roll has a verdict or not, so the ghost clerk says the right thing.

    checked          it has an overall verdict
    checkable        a statement without a verdict, and the page shows "Check this statement"
    unchecked        a statement without a verdict, and no such button here (static demo, build record)
    nothing-changed  the turn finished, nothing changed and there is no statement: nothing to check
    in-progress      the turn has not finished yet (live, the newest turn of its session)
    unfinished       the turn never finished: no stop, and it never will (a later turn began, or the
                     record is not live)
*/
export type TurnState = "checked" | "checkable" | "unchecked" | "nothing-changed" | "in-progress" | "unfinished";

/** True when the roll shows the "Check this statement" button. Only the running local server can check. */
export function canCheckRoll(roll: Pick<Roll, "hasUnverifiedStatement" | "statementIndex">, source: Source): boolean {
  return source === "api" && roll.hasUnverifiedStatement && roll.statementIndex !== null;
}

export function turnStateOf(roll: Roll | null, source: Source): TurnState | null {
  if (roll === null) return null;
  if (roll.overallVerdict !== null) return "checked";
  if (roll.entries.some((e) => e.kind === "statement")) return canCheckRoll(roll, source) ? "checkable" : "unchecked";
  if (roll.entries.some((e) => e.kind === "witness" && e.data.event === "stop")) return "nothing-changed";
  const laterTurn = roll.number < roll.count;
  return source === "api" && !laterTurn ? "in-progress" : "unfinished";
}
