import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { demoText, ok } from "./demo";
import { auditWidth, parseRules } from "./layoutAudit";

/*
  The page at 375 px wide (a small phone): all ten keys on the printer, EXCEPTIONS ONLY on,
  and the recording-setup line showing. Nothing may be wider than the screen.

  jsdom has no layout, so the widths come from layoutAudit.ts, which reads the real style
  sheets. The last tests make width problems on purpose and expect the audit to find them,
  so a pass here means something.
*/

const SCREEN = 375;

function sheet(name: string): string {
  return readFileSync(fileURLToPath(new URL(`../styles/${name}`, import.meta.url)), "utf8");
}
const SHEETS = [sheet("paper.css"), sheet("stamps.css"), sheet("print.css")];

const widthBefore = window.innerWidth;

beforeEach(async () => {
  Object.defineProperty(window, "innerWidth", { value: SCREEN, configurable: true });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (String(input).includes("/api/")) throw new TypeError("no server");
    return ok(demoText);
  });
  render(<App />);
  await screen.findByRole("button", { name: /Cleared the build cache/ });
  await within(screen.getByRole("status", { name: "Paper status" })).findByText("Paper intact");
  fireEvent.click(screen.getByRole("button", { name: "Exceptions only" }));
  fireEvent.click(screen.getByRole("button", { name: /Edited the record hook/ }));
  fireEvent.click(screen.getByRole("button", { name: "Skip to end" }));
});

afterEach(() => {
  Object.defineProperty(window, "innerWidth", { value: widthBefore, configurable: true });
  vi.restoreAllMocks();
});

const describeAll = (offenders: ReturnType<typeof auditWidth>) =>
  offenders.map((o) => `${o.path} needs ${o.needs}px of ${o.room}px`).join("\n");

describe("the page is set up as asked", () => {
  it("has all ten keys, EXCEPTIONS ONLY down and the setup line showing", () => {
    const keys = Array.from(document.querySelectorAll<HTMLButtonElement>(".printer .key"));
    expect(keys.map((k) => k.textContent)).toEqual([
      "Play", "Feed", "Skip to end", "Slow", "Normal", "Fast", "Tamper", "Restore", "Exceptions only", "Tear off report",
    ]);
    expect(screen.getByRole("button", { name: "Exceptions only" })).toHaveAttribute("aria-pressed", "true");
    const loud = document.querySelector(".print-line--setup .print-line__text")!;
    expect(loud.textContent).toMatch(/^RECORDING SETUP CHANGED DURING THIS TURN: .kiro\/hooks\/record\.py\. Read this turn's record with care\.$/);
  });

  it("reads the phone rules: at 375 px the phone block applies and the wide one does not", () => {
    const at375 = parseRules(SHEETS[0], SCREEN).map((r) => r.selector);
    expect(at375).toContain(".tractor-holes"); // only the phone block hides these
    const wide = parseRules(SHEETS[0], 1000).filter((r) => r.decls["grid-template-columns"]?.startsWith("17rem"));
    expect(wide.length).toBeGreaterThan(0);
    expect(parseRules(SHEETS[0], SCREEN).filter((r) => r.decls["grid-template-columns"]?.startsWith("17rem"))).toEqual([]);
  });
});

describe("nothing is wider than a 375 px screen", () => {
  it("passes on the page as it is", () => {
    const offenders = auditWidth(document.body, SHEETS, SCREEN);
    expect(offenders, describeAll(offenders)).toEqual([]);
  });

  it("holds for the other rolls too, in the same state", () => {
    for (const roll of [/Cleared the build cache/, /Read main\.py/, /No statement written/, /Cleared two drafts/]) {
      fireEvent.click(screen.getByRole("button", { name: roll }));
      fireEvent.click(screen.getByRole("button", { name: "Skip to end" }));
      const offenders = auditWidth(document.body, SHEETS, SCREEN);
      expect(offenders, `${String(roll)}\n${describeAll(offenders)}`).toEqual([]);
    }
  });

  it("holds with EXCEPTIONS ONLY off, where every stamp and line is on the paper", () => {
    fireEvent.click(screen.getByRole("button", { name: "Exceptions only" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip to end" }));
    const offenders = auditWidth(document.body, SHEETS, SCREEN);
    expect(offenders, describeAll(offenders)).toEqual([]);
  });

  it("holds when the paper is torn", () => {
    fireEvent.click(screen.getByRole("button", { name: "Tamper with the paper" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip to end" }));
    const offenders = auditWidth(document.body, SHEETS, SCREEN);
    expect(offenders, describeAll(offenders)).toEqual([]);
  });
});

describe("the audit does notice a page that is too wide", () => {
  const audit = (extra: string) => auditWidth(document.body, [...SHEETS, extra], SCREEN);

  it("notices a key that will not shrink", () => {
    const found = audit(".key { min-width: 30rem; }");
    expect(found.some((o) => o.path.includes(".key"))).toBe(true);
  });

  it("notices the ten keys in one row that does not wrap", () => {
    const found = audit(".printer__keys, .key-group { flex-wrap: nowrap; }");
    expect(found.length).toBeGreaterThan(0);
    expect(found.map((o) => o.path).join()).toMatch(/printer__keys|key-group/);
  });

  it("notices the setup line if it could not wrap", () => {
    const found = audit(".print-line__text { white-space: nowrap; }");
    expect(found.some((o) => o.path.includes("print-line"))).toBe(true);
  });

  it("notices a fixed-width box", () => {
    expect(audit(".ghost-clerk__message { width: 500px; max-width: none; flex: none; }").length).toBeGreaterThan(0);
  });

  it("notices a long word that cannot be broken", () => {
    const found = audit(".print-line__text { overflow-wrap: normal; word-break: normal; } .print-line--setup .print-line__text { font-size: 2rem; }");
    expect(found.length).toBeGreaterThan(0);
  });

  it("does not blame a box that clips what is inside it", () => {
    expect(audit(".print-line__text { white-space: nowrap; overflow: hidden; }")).toEqual([]);
  });
});
