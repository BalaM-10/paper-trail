import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { demoText, ok } from "./demo";
import { auditWidth, parseRules } from "./layoutAudit";

/*
  The page at 375 px wide (a small phone): all twelve keys on the printer, EXCEPTIONS ONLY on,
  and the recording-setup line showing. Nothing may be wider than the screen.

  jsdom has no layout, so the widths come from layoutAudit.ts, which reads the real style
  sheets. The last tests make width problems on purpose and expect the audit to find them,
  so a pass here means something.
*/

const SCREEN = 375;

// Built from this file's own folder. In the jsdom environment Vite rewrites
// new URL("../styles/x.css", import.meta.url), and that form read this test file instead.
const STYLES = join(dirname(fileURLToPath(import.meta.url)), "..", "styles");

function sheet(name: string): string {
  return readFileSync(join(STYLES, name), "utf8");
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
  it("has all twelve keys, EXCEPTIONS ONLY down and the setup line showing", () => {
    const keys = Array.from(document.querySelectorAll<HTMLButtonElement>(".printer .key"));
    expect(keys.map((k) => k.textContent)).toEqual([
      "Play", "Feed", "Skip to end", "Slow", "Normal", "Fast", "Tamper", "Restore", "Exceptions only", "Sound", "Tour",
      "Tear off report",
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

describe("the audit looks only at what is shown on screen", () => {
  it("skips the print-only report, which is display: none on screen", () => {
    const report = document.querySelector(".print-report")!;
    expect(report).not.toBeNull();
    expect(report.textContent!.length).toBeGreaterThan(0);
    // make the report far too wide: it is still not on screen, so nothing is found
    expect(auditWidth(document.body, [...SHEETS, ".print-report p { white-space: nowrap; }"], SCREEN)).toEqual([]);
    // shown on screen, the same report is found at once
    const shown = auditWidth(document.body, [...SHEETS, ".print-report { display: block; } .print-report p { white-space: nowrap; }"], SCREEN);
    expect(shown.some((o) => o.path.includes("print-report"))).toBe(true);
  });

  it("skips an element with the hidden attribute", () => {
    const wide = document.createElement("p");
    wide.textContent = "x".repeat(400);
    wide.style.whiteSpace = "nowrap";
    document.body.appendChild(wide);
    expect(auditWidth(document.body, SHEETS, SCREEN).length).toBeGreaterThan(0);
    wide.setAttribute("hidden", "");
    expect(auditWidth(document.body, SHEETS, SCREEN)).toEqual([]);
    wide.remove();
  });

  it("reads a style sheet with @charset, @import, @font-face, @keyframes and @supports", () => {
    const css = `@charset "utf-8";
      @import url("fonts.css") screen;
      @font-face { font-family: X; src: url(x.woff2); }
      @keyframes spin { from { width: 1px; } to { width: 2px; } }
      .a { width: 10px; }
      @supports (display: grid) { .b { width: 20px; } }
      @media print { .c { width: 30px; } }
      @media (max-width: 640px) { .d { width: 40px; } }`;
    const rules = parseRules(css, SCREEN);
    expect(rules.map((r) => r.selector)).toEqual([".a", ".b", ".d"]);
    expect(rules.map((r) => r.decls.width)).toEqual(["10px", "20px", "40px"]);
  });

  it("reads the real style sheets, not some other file", () => {
    expect(SHEETS[0]).toContain(".paper-roll");
    expect(SHEETS[1]).toContain(".stamp");
    expect(SHEETS[2]).toContain(".print-report");
    expect(parseRules(SHEETS[2], SCREEN).find((r) => r.selector === ".print-report")?.decls.display).toBe("none");
  });
});

describe("the audit does notice a page that is too wide", () => {
  const audit = (extra: string) => auditWidth(document.body, [...SHEETS, extra], SCREEN);

  it("notices a key that will not shrink", () => {
    const found = audit(".key { min-width: 30rem; }");
    expect(found.some((o) => o.path.includes(".key"))).toBe(true);
  });

  it("notices the twelve keys in one row that does not wrap", () => {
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

  it("notices a printed line cut off at the paper's edge, although the paper clips it", () => {
    // .paper-roll clips sideways, so the page does not scroll; the end of the line is lost instead
    const found = audit(".print-line--setup .print-line__text { white-space: nowrap; }");
    expect(found.some((o) => o.path.includes("print-line"))).toBe(true);
  });

  it("does not blame a box that clips what is inside it", () => {
    expect(audit(".print-line__text { white-space: nowrap; overflow: hidden; }")).toEqual([]);
  });
});
