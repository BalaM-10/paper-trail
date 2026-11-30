import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { LEGEND } from "../components/StampLegend";
import { hashOf, type Entry } from "../lib/chainCheck";
import { isException } from "../lib/exceptions";
import { synthesiseUndeclared } from "../lib/synthesiseUndeclared";
import { BANNED, demoText, ok, visibleLanguage } from "./demo";
import { auditWidth } from "./layoutAudit";

/* paper-trail-clarity: the "could not read" line, the legend, the printer sentence. */

const STYLES = join(dirname(fileURLToPath(import.meta.url)), "..", "styles");
const SHEETS = ["paper.css", "stamps.css", "print.css"].map((name) => readFileSync(join(STYLES, name), "utf8"));
const LINE = "Witness could not read 2 files: locked.txt, a-rather-long-folder-name-for-a-small-screen/. Claims about them are not checked.";
const WHY = "Security teams once sent audit logs to a line printer, because a printed page cannot be quietly edited. Paper Trail brings that habit back for AI coding agents.";

type Row = [kind: string, data: Record<string, unknown>];

async function chain(rows: Row[], session = "locked"): Promise<Entry[]> {
  const entries: Entry[] = [];
  let prev = "0".repeat(64);
  for (const [i, [kind, data]] of rows.entries()) {
    const entry: Entry = { seq: i + 1, ts: `2026-05-01T09:00:${String(i).padStart(2, "0")}Z`, session_id: session, kind, data, prev_hash: prev, hash: "" };
    entry.hash = await hashOf(entry);
    prev = entry.hash;
    entries.push(entry);
  }
  return entries;
}

const unreadable = ["locked.txt", "a-rather-long-folder-name-for-a-small-screen/"];
const NO_CHANGES = { created: [], modified: [], deleted: [] };

/** A turn in which the witness could not read two paths, and the agent claimed a change to one. */
const lockedTurn = (): Row[] => [
  ["witness", { event: "start", snapshot: {} }],
  ["witness", { event: "turn", snapshot: {}, unreadable }],
  ["witness", { event: "stop", snapshot: {}, diff: NO_CHANGES, baseline: "turn:2", unreadable, unreadable_before: unreadable }],
  ["statement", { summary: "Changed the locked file.", files_modified: ["locked.txt"], witness_seq: 3 }],
  ["verdict", { path: "locked.txt", claim: "files_modified", verdict: "UNVERIFIED", evidence_seq: [], witness_seq: 3 }],
  ["verdict", { kind_detail: "statement_overall", verdict: "UNVERIFIED", evidence_seq: [], witness_seq: 3, undeclared: [] }],
];

afterEach(() => vi.restoreAllMocks());

function serve(text: string) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (String(input).includes("/api/")) throw new TypeError("no server");
    return ok(text);
  });
}

async function open(entries?: Entry[]) {
  serve(entries ? entries.map((e) => JSON.stringify(e)).join("\n") + "\n" : demoText);
  render(<App />);
  await within(await screen.findByRole("status", { name: "Paper status" })).findByText("Paper intact");
}

const paper = () => screen.getByRole("region", { name: "Printout" });
const printed = () =>
  Array.from(paper().querySelectorAll(".print-line:not(.print-line--pending):not(.print-line--filter-note) .print-line__text"), (e) => e.textContent);
const skip = () => fireEvent.click(screen.getByRole("button", { name: "Skip to end" }));

describe("the witness could not read some files", () => {
  it("prints one plain line after each snapshot that could not read them", async () => {
    await open(await chain(lockedTurn()));
    skip();
    const lines = printed();
    const snapshotAt = lines.indexOf("Witness took a snapshot of the project at the start of this turn.");
    expect(lines[snapshotAt + 1]).toBe(LINE);
    expect(lines.filter((l) => l === LINE)).toHaveLength(2); // the turn start, and the stop
    expect(paper().textContent).toContain("Agent said it changed locked.txt. There is no evidence either way.");
  });

  it("the line has the margin mark, not a line number, so it is not offered for tampering", async () => {
    await open(await chain(lockedTurn()));
    skip();
    const line = Array.from(paper().querySelectorAll(".print-line")).find((li) => li.textContent?.includes("could not read"))!;
    expect(line.querySelector(".print-line__no--note")).toHaveTextContent("!");
    expect(line.querySelector("button.print-line__no")).toBeNull();
  });

  it("EXCEPTIONS ONLY keeps it", async () => {
    const made = synthesiseUndeclared(await chain(lockedTurn())).filter((l) => l.kind === "unreadable");
    expect(made).toHaveLength(2);
    expect(made.every((l) => isException(l, null))).toBe(true);
    await open(await chain(lockedTurn()));
    fireEvent.click(screen.getByRole("button", { name: "Exceptions only" }));
    skip();
    expect(printed().filter((l) => l === LINE)).toHaveLength(2);
  });

  it("is in the printed report", async () => {
    await open(await chain(lockedTurn()));
    const report = document.querySelector(".print-report")!;
    expect(Array.from(report.querySelectorAll(".print-unreadable"), (p) => p.textContent)).toEqual([LINE, LINE]);
  });

  it("is not printed when everything could be read", async () => {
    await open();
    skip();
    expect(paper().textContent).not.toContain("could not read");
  });

  it("fits a 375 px screen, long folder name and all", async () => {
    await open(await chain(lockedTurn()));
    skip();
    const offenders = auditWidth(document.body, SHEETS, 375);
    expect(offenders, offenders.map((o) => `${o.path} needs ${o.needs}px`).join("\n")).toEqual([]);
  });
});

describe("the legend", () => {
  it("names all four stamps, one short plain line each, always on the page", async () => {
    await open();
    const legend = screen.getByRole("list", { name: "What the stamps mean" });
    const items = within(legend).getAllByRole("listitem");
    expect(items).toHaveLength(4);
    expect(items.map((li) => li.querySelector(".stamp")!.textContent)).toEqual(["SUPPORTED", "CONTRADICTED", "UNVERIFIED", "NO STATEMENT"]);
    for (const [, meaning] of LEGEND) {
      expect(meaning.length).toBeLessThanOrEqual(60);
      expect(meaning).not.toMatch(BANNED);
    }
    expect(legend.closest(".print-report")).toBeNull(); // on screen, not only on paper
  });

  it("sits on a paper-coloured card, so the stamp ink shows", () => {
    // the card is the list inside the closed line (paper-trail-welcome, R6)
    expect(SHEETS[0]).toMatch(/\.stamp-legend__list \{[^}]*background: var\(--paper-bg\)/);
    expect(SHEETS[0]).toMatch(/\.stamp-legend__list \{[^}]*color: var\(--ink\)/);
  });

  it("fits a 375 px screen with the demo printed", async () => {
    await open();
    skip();
    const offenders = auditWidth(document.body, SHEETS, 375);
    expect(offenders, offenders.map((o) => `${o.path} needs ${o.needs}px`).join("\n")).toEqual([]);
  });
});

describe("the words at the top of the page", () => {
  it("say why a printer, under the headline, and keep the Git sentence above it", async () => {
    await open();
    const header = document.querySelector(".page-header")!;
    const flat = header.textContent!.replace(/\s+/g, " ");
    expect(flat).toContain(WHY);
    expect(flat).toContain("Git records what changed. Paper Trail records what the agent claimed, what actually happened, and whether the two agree.");
    const h1 = screen.getByRole("heading", { level: 1 });
    const why = header.querySelector(".page-header__why")!;
    expect(h1.compareDocumentPosition(why) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("say what the witness is, and never call it independent", async () => {
    await open();
    const flat = document.body.textContent!.replace(/\s+/g, " ");
    expect(flat).toContain("The witness is a check of the files on disk, taken outside the agent's own account, on the same machine.");
    expect(visibleLanguage()).not.toMatch(/independen/i);
    expect(visibleLanguage()).not.toMatch(BANNED);
  });
});
