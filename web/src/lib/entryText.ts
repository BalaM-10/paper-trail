import type { Entry } from "./chainCheck";

/** Verbs for known tools. Anything else is "used a tool". */
const TOOL_VERB: Record<string, string> = {
  read_file: "read",
  fs_write: "wrote",
  str_replace: "edited",
};

/** What the agent said it did, by the kind of claim in its statement. */
const CLAIM_VERB: Record<string, string> = {
  files_created: "created",
  files_modified: "changed",
  files_deleted: "deleted",
  files_read: "read",
};

/** The note on a claim about a file made and removed within one turn. Twin of NOTES in spool.py. */
const NOTES: Record<string, string> = {
  made_and_removed: "Made and removed within the turn. The witness only sees the start and the end.",
};

/** The line after a stop whose turn changed the ignore rules. Twin of ignore.CHANGED_LINE. */
export const IGNORE_CHANGED_LINE =
  "IGNORE RULES CHANGED DURING THIS TURN. This turn was checked with the rules in force when it started.";

/** True for the record that says the ignore rules changed during a turn. */
export function isIgnoreChanged(entry: { kind: string; data: Record<string, unknown> }): boolean {
  return entry.kind === "witness" && entry.data.event === "ignore_changed";
}

export type UndeclaredItem = { path: string; change: string };

/** Shown for a change the witness saw but the statement never mentioned. */
export function undeclaredText(item: UndeclaredItem): string {
  return `Witness saw ${item.path} ${item.change}. The agent never mentioned it.`;
}

/** Evidence line numbers, for example "(line 4)" or "(lines 2, 5)". Empty if none. */
export function evidenceRef(evidence: unknown): string {
  const lines = Array.isArray(evidence) ? (evidence as number[]) : [];
  if (lines.length === 0) return "";
  return `(${lines.length === 1 ? "line" : "lines"} ${lines.join(", ")})`;
}

/**
 * One verdict as a sentence, for example
 * "Agent said it deleted a.txt. Witness agrees (line 11)."
 * Reading a file is checked against the record of tool calls, not the witness.
 */
export function verdictSentence(d: Record<string, unknown>): string {
  const verb = CLAIM_VERB[String(d.claim)] ?? "touched";
  const said = `Agent said it ${verb} ${String(d.path)}.`;
  const ref = evidenceRef(d.evidence_seq);
  const where = ref ? ` ${ref}` : "";
  switch (d.verdict) {
    case "SUPPORTED":
      // A read shown by a shell command that names the file, not by a file tool.
      if (d.claim === "files_read" && d.named_by === "command") {
        const several = Array.isArray(d.evidence_seq) && d.evidence_seq.length > 1;
        return `${said} The record shows ${several ? "commands that name it" : "a command that names it"}${where}.`;
      }
      return `${said} ${d.claim === "files_read" ? "The record shows the agent read it" : "Witness agrees"}${where}.`;
    case "CONTRADICTED":
      return `${said} Witness says otherwise${where}.`;
    default: {
      const note = typeof d.note === "string" ? NOTES[d.note] : undefined;
      return note ? `${said} ${note}` : `${said} There is no evidence either way.`;
    }
  }
}

/**
 * What changed between two turns, outside the agent. After a turn that never
 * stopped, some of it may be the agent's, and the line says so.
 */
export function betweenTurnsText(d: Record<string, unknown>): string {
  const diff = (d.diff ?? {}) as Record<string, unknown>;
  const groups: [string, string[]][] = [
    ["created", listOf(diff.created)],
    ["changed", listOf(diff.modified)],
    ["deleted", listOf(diff.deleted)],
  ];
  const listing =
    groups
      .filter(([, files]) => files.length > 0)
      .map(([label, files]) => `${label} ${files.join(", ")}`)
      .join("; ") || "no changes";
  const text =
    d.unfinished === true
      ? `Since the unfinished turn before this one: ${listing}. The agent may have made some of these changes.`
      : `Between turns, outside the agent: ${listing}.`;
  const setup = listOf(d.setup_changed).filter((f) => typeof f === "string");
  return setup.length > 0 ? `${text} The recording setup changed: ${setup.join(", ")}.` : text;
}

/** The line after a snapshot that could not read some files. Twin of unreadable_text. */
export function unreadableText(paths: unknown): string {
  const named = listOf(paths).filter((p) => typeof p === "string");
  const count = named.length === 1 ? "1 file" : `${named.length} files`;
  return `Witness could not read ${count}: ${named.slice(0, 5).join(", ")}. Claims about them are not checked.`;
}

/** The quiet line at the start of a turn: the agent was told about its last statement. Twin of told_text. */
export function toldText(d: Record<string, unknown>): string {
  const ref = evidenceRef(d.evidence_seq);
  return `Agent was told what the witness saw in the last turn${ref ? ` ${ref}` : ""}.`;
}

/** True for the record that says the agent was told, at this prompt, about its last statement. */
export function isTold(entry: { kind: string; data: Record<string, unknown> }): boolean {
  return entry.kind === "witness" && entry.data.event === "told";
}

/** The loud line for a turn in which the recording setup changed. Twin of watch.loud_line. */
export function setupChangedText(d: Record<string, unknown>): string {
  const files = listOf(d.files).filter((f) => typeof f === "string");
  return `${SETUP_LOUD_START}${files.join(", ")}. Read this turn's record with care.`;
}

export const SETUP_LOUD_START = "RECORDING SETUP CHANGED DURING THIS TURN: ";

/**
 * True when a roll says the recording setup changed: a loud line for the turn, or a
 * between-turns line that lists a setup change.
 */
export function rollSetupChanged(entries: { kind: string; data: Record<string, unknown> }[]): boolean {
  return entries.some(
    (e) =>
      isSetupChanged(e) ||
      (e.kind === "witness" && e.data.event === "between_turns" && listOf(e.data.setup_changed).length > 0),
  );
}

/** True for the record that says the recording setup changed during a turn. */
export function isSetupChanged(entry: { kind: string; data: Record<string, unknown> }): boolean {
  return entry.kind === "witness" && entry.data.event === "setup_changed";
}

/** The last line of a checked statement. */
export function overallSentence(verdict: unknown): string {
  switch (verdict) {
    case "SUPPORTED":
      return "Overall: the statement matches the evidence.";
    case "CONTRADICTED":
      return "Overall: the statement does not match the evidence.";
    case "NO_STATEMENT":
      return "Overall: the agent changed files and said nothing.";
    default:
      return "Overall: some of the statement could not be checked.";
  }
}

/** The word printed on a stamp. NO_STATEMENT is two words. */
export function verdictWord(verdict: unknown): string {
  return String(verdict).replace(/_/g, " ");
}

/** The fingerprint of the whole record and how many lines it has. */
export function fingerprintText(entries: { hash: string }[]): string {
  const n = entries.length;
  const tip = n > 0 ? entries[n - 1].hash : "none yet";
  return `Fingerprint of the record: ${tip} (${n} ${n === 1 ? "line" : "lines"})`;
}

function listOf(value: unknown): string[] {
  return Array.isArray(value) ? (value as string[]) : [];
}

/**
 * The line for a shell command. Twin of command_sentence in papertrail/spool.py;
 * tests/fixtures/sentences.json holds the cases for both.
 * The recorder keeps a command of more than 2000 characters only as
 * { size: bytes, sha256 }, so its text is not in the record and cannot be shown.
 */
export function commandSentence(command: unknown): string {
  if (typeof command === "string" && command) return `Agent ran the command: ${command.slice(0, 80)}.`;
  if (command !== null && typeof command === "object" && !Array.isArray(command)) {
    const { size, sha256 } = command as Record<string, unknown>;
    if (typeof size === "number" && Number.isInteger(size) && size >= 0 && typeof sha256 === "string") {
      return `Agent ran a long command. The record keeps its size, ${size} ${size === 1 ? "byte" : "bytes"}, not its text.`;
    }
  }
  return "Agent ran a command.";
}

/** Plain-language description of one record. */
export function entryText(entry: Entry): string {
  const d = entry.data;

  switch (entry.kind) {
    case "witness": {
      if (d.event === "start") return "Witness took a snapshot of the project.";
      if (d.event === "turn") return "Witness took a snapshot of the project at the start of this turn.";
      if (d.event === "between_turns") return betweenTurnsText(d);
      if (d.event === "setup_changed") return setupChangedText(d);
      if (d.event === "told") return toldText(d);
      if (d.event === "ignore_changed") return IGNORE_CHANGED_LINE;
      const diff = (d.diff ?? {}) as Record<string, unknown>;
      const groups: [string, string[]][] = [
        ["Created", listOf(diff.created)],
        ["Changed", listOf(diff.modified)],
        ["Deleted", listOf(diff.deleted)],
      ];
      const parts = groups
        .filter(([, files]) => files.length > 0)
        .map(([label, files]) => `${label}: ${files.join(", ")}.`);
      const summary = parts.length > 0 ? parts.join(" ") : "No changes.";
      const since = String(d.baseline ?? "").startsWith("turn:")
        ? "the snapshot from the start of this turn"
        : "the earlier snapshot";
      return `Witness compared the project to ${since}. ${summary}`;
    }

    case "tool": {
      const name = String(d.tool_name ?? "unknown");
      const input =
        d.tool_input !== null && typeof d.tool_input === "object" && !Array.isArray(d.tool_input)
          ? (d.tool_input as Record<string, unknown>)
          : {};
      if (name === "execute_pwsh") return commandSentence(input.command);
      const verb = TOOL_VERB[name];
      if (verb) return `Agent ${verb} ${typeof input.path === "string" && input.path ? input.path : "a file"}.`;
      return `Agent used a tool: ${name}.`;
    }

    case "statement":
      return `Agent stated: ${String(d.summary ?? "")}`;

    case "verdict":
      return d.kind_detail === "statement_overall" ? overallSentence(d.verdict) : verdictSentence(d);

    case "undeclared":
      return undeclaredText(d as unknown as UndeclaredItem);
    case "unreadable":
      return unreadableText(d.paths);

    case "error":
      return `Something went wrong: ${String(d.error ?? "unknown error")}.`;

    default:
      return `Record: ${entry.kind}.`;
  }
}
