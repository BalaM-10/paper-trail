import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { hashOf, type Entry } from "../lib/chainCheck";
import { splitSession, type Roll } from "../lib/rolls";
import { canCheckRoll, turnStateOf } from "../lib/turnState";
import { makeRecord, staticSite } from "./buildRecord";
import { demoText, ok } from "./demo";

/*
  Why a roll has no verdict, and what the ghost clerk says about it. He mentions
  "Check this statement" only when that button is on the page.
*/

type Row = [session: string, kind: string, data: Record<string, unknown>];

/** Records with a real fingerprint chain, so the page accepts them as intact. */
async function chain(rows: Row[]): Promise<Entry[]> {
  const entries: Entry[] = [];
  let prev = "0".repeat(64);
  for (const [i, [session, kind, data]] of rows.entries()) {
    const entry: Entry = {
      seq: i + 1, ts: `2026-04-01T09:00:${String(i).padStart(2, "0")}Z`, session_id: session,
      kind, data, prev_hash: prev, hash: "",
    };
    entry.hash = await hashOf(entry);
    prev = entry.hash;
    entries.push(entry);
  }
  return entries;
}

const NO_CHANGES = { created: [], modified: [], deleted: [] };

/** The case that was reported: the turn starts, the agent is told, it stops, nothing changed. */
function toldThenNothing(session = "quiet"): Row[] {
  return [
    [session, "witness", { event: "start", snapshot: {} }],
    [session, "witness", { event: "turn", snapshot: {} }],
    [session, "witness", { event: "told", verdict: "CONTRADICTED", verdict_seq: 1, evidence_seq: [1] }],
    [session, "witness", { event: "stop", snapshot: {}, diff: NO_CHANGES, baseline: "turn:2" }],
  ];
}

/** Turn 1 never stopped; turn 2 has begun and is still going. */
function neverFinished(session = "halted"): Row[] {
  return [
    [session, "witness", { event: "start", snapshot: {} }],
    [session, "witness", { event: "turn", snapshot: {} }],
    [session, "tool", { tool_name: "read_file", tool_input: { path: "a.txt" } }],
    [session, "witness", { event: "turn", snapshot: {} }],
  ];
}

const rollsOf = async (rows: Row[]) => splitSession(await chain(rows));

describe("turnStateOf", () => {
  it("a finished turn with no change and no statement has nothing to check", async () => {
    const [roll] = await rollsOf(toldThenNothing());
    expect(roll.title).toBe("Nothing changed");
    for (const source of ["demo", "build", "api"] as const) expect(turnStateOf(roll, source)).toBe("nothing-changed");
  });

  it("a turn that never stopped: never finished, or, live and newest, not finished yet", async () => {
    const [first, second] = await rollsOf(neverFinished());
    expect(turnStateOf(first, "api")).toBe("unfinished"); // a later turn began
    expect(turnStateOf(first, "demo")).toBe("unfinished");
    expect(turnStateOf(second, "api")).toBe("in-progress"); // it may still finish
    expect(turnStateOf(second, "demo")).toBe("unfinished"); // a static record will not change
    expect(turnStateOf(second, "build")).toBe("unfinished");
  });

  it("a statement without a verdict is checkable only where the button is shown", async () => {
    const rows: Row[] = [
      ["s", "witness", { event: "start", snapshot: {} }],
      ["s", "witness", { event: "stop", snapshot: {}, diff: { ...NO_CHANGES, created: ["a.txt"] }, baseline: "start" }],
      ["s", "statement", { summary: "Made a.", files_created: ["a.txt"], witness_seq: 2 }],
    ];
    const [roll] = await rollsOf(rows);
    expect(turnStateOf(roll, "api")).toBe("checkable");
    expect(canCheckRoll(roll, "api")).toBe(true);
    for (const source of ["demo", "build"] as const) {
      expect(turnStateOf(roll, source)).toBe("unchecked");
      expect(canCheckRoll(roll, source)).toBe(false);
    }
  });

  it("a roll with a verdict is checked; no roll is nothing", async () => {
    const rows: Row[] = [
      ["s", "witness", { event: "start", snapshot: {} }],
      ["s", "witness", { event: "stop", snapshot: {}, diff: NO_CHANGES, baseline: "start" }],
      ["s", "statement", { summary: "Nothing.", witness_seq: 2 }],
      ["s", "verdict", { kind_detail: "statement_overall", verdict: "SUPPORTED", witness_seq: 2, evidence_seq: [], undeclared: [] }],
    ];
    expect(turnStateOf((await rollsOf(rows))[0], "demo")).toBe("checked");
    expect(turnStateOf(null as Roll | null, "demo")).toBeNull();
  });
});

/* ---- on the page ---------------------------------------------------------- */

afterEach(() => vi.restoreAllMocks());

const clerk = () => screen.getByRole("complementary", { name: "Ghost clerk" });
const face = () => document.querySelector(".ghost-clerk__svg")!.getAttribute("data-expression");
const skip = () => fireEvent.click(screen.getByRole("button", { name: "Skip to end" }));
const text = (entries: Entry[]) => entries.map((e) => JSON.stringify(e)).join("\n") + "\n";

function serveStatic(entries: Entry[]) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (String(input).includes("/api/")) throw new TypeError("no server");
    return ok(text(entries));
  });
}

function serveLive(entries: Entry[]) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (String(input) === "/api/ledger") return ok(JSON.stringify(entries));
    throw new TypeError("unexpected " + String(input));
  });
}

async function paperIntact() {
  await within(screen.getByRole("status", { name: "Paper status" })).findByText("Paper intact");
}

describe("what the clerk says on the page", () => {
  it("on the static demo, after a turn where nothing changed: nothing to check, and no button named", async () => {
    serveStatic(await chain(toldThenNothing()));
    render(<App />);
    await screen.findByRole("button", { name: /Nothing changed/ });
    await paperIntact();
    skip();
    expect(clerk()).toHaveTextContent("Nothing changed in this turn, so there is nothing to check.");
    expect(face()).toBe("calm");
    expect(clerk()).not.toHaveTextContent("Check this statement");
    expect(screen.queryByRole("button", { name: "Check this statement" })).toBeNull();
  });

  it("on the static demo, a turn that never finished says so", async () => {
    serveStatic(await chain(neverFinished()));
    render(<App />);
    await screen.findByRole("button", { name: /turn 1 of 2/ });
    await paperIntact();
    fireEvent.click(screen.getByRole("button", { name: /turn 1 of 2/ }));
    skip();
    expect(clerk()).toHaveTextContent("This turn never finished, so it has no verdict.");
    expect(face()).toBe("calm");
  });

  it("on the record of how this was built, an unchecked statement does not offer a button that is not there", async () => {
    const build = await makeRecord([{ id: "b1", tools: 1, outcome: "unchecked", summary: "Started the printout." }]);
    const site = staticSite(demoText, build.text, null);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => site(input));
    render(<App />);
    await screen.findByRole("button", { name: /Cleared the build cache/ });
    fireEvent.click(screen.getByRole("button", { name: "How this was built" }));
    await screen.findByRole("button", { name: /Started the printout/ });
    await paperIntact();
    skip();
    expect(clerk()).toHaveTextContent("All printed. This statement has not been checked yet.");
    expect(clerk()).not.toHaveTextContent("Check this statement");
    expect(screen.queryByRole("button", { name: "Check this statement" })).toBeNull();
  });

  it("live, with the button on the page, the clerk points at it", async () => {
    serveLive(await chain([
      ["s", "witness", { event: "start", snapshot: {} }],
      ["s", "witness", { event: "stop", snapshot: {}, diff: { ...NO_CHANGES, created: ["a.txt"] }, baseline: "start" }],
      ["s", "statement", { summary: "Made a.", files_created: ["a.txt"], witness_seq: 2 }],
    ]));
    render(<App />);
    await screen.findByText("LIVE");
    fireEvent.click(await screen.findByRole("button", { name: /Made a\./ }));
    expect(screen.getByRole("button", { name: "Check this statement" })).toBeInTheDocument();
    skip();
    expect(clerk()).toHaveTextContent("All printed, but no verdict yet. Click 'Check this statement' to get one.");
  });

  it("live, a turn still going says it has not finished yet; an earlier one that stopped short, never finished", async () => {
    serveLive(await chain(neverFinished()));
    render(<App />);
    await screen.findByText("LIVE");
    fireEvent.click(await screen.findByRole("button", { name: /turn 2 of 2/ }));
    skip();
    expect(clerk()).toHaveTextContent("This turn has not finished yet, so it has no verdict.");
    fireEvent.click(screen.getByRole("button", { name: /turn 1 of 2/ }));
    skip();
    expect(clerk()).toHaveTextContent("This turn never finished, so it has no verdict.");
    expect(clerk()).not.toHaveTextContent("Check this statement");
  });
});
