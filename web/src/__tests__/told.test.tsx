import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { isException } from "../lib/exceptions";
import { BANNED, demoEntries, demoText, ok, sessionOf, visibleLanguage } from "./demo";
import { auditWidth } from "./layoutAudit";

/* The agent was told at its next prompt (paper-trail-feedback, R3): the quiet line on the page. */

const STYLES = join(dirname(fileURLToPath(import.meta.url)), "..", "styles");
const SHEETS = ["paper.css", "stamps.css", "print.css"].map((name) => readFileSync(join(STYLES, name), "utf8"));

const told = sessionOf("demo-session-f").find((e) => e.kind === "witness" && e.data.event === "told")!;
const verdictSeq = told.data.verdict_seq as number;
const SENTENCE = `Agent was told what the witness saw in the last turn (line ${verdictSeq}).`;

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (String(input).includes("/api/")) throw new TypeError("no server");
    return ok(demoText);
  });
});
afterEach(() => vi.restoreAllMocks());

async function openSecondTurn() {
  render(<App />);
  await screen.findByRole("button", { name: /Cleared the build cache/ });
  await within(screen.getByRole("status", { name: "Paper status" })).findByText("Paper intact");
  fireEvent.click(screen.getByRole("button", { name: /Told the user that notes\/ideas-old\.txt was deleted/ }));
  fireEvent.click(screen.getByRole("button", { name: "Skip to end" }));
}

const paper = () => screen.getByRole("region", { name: "Printout" });
const printed = () =>
  Array.from(paper().querySelectorAll(".print-line:not(.print-line--pending):not(.print-line--filter-note) .print-line__text"), (e) => e.textContent);

describe("the told line on the page", () => {
  it("opens the second turn, as its own sentence, pointing at the verdict line", async () => {
    await openSecondTurn();
    const lines = printed();
    expect(lines[0]).toBe("Witness took a snapshot of the project at the start of this turn.");
    expect(lines[1]).toBe(SENTENCE);
    expect(demoEntries.find((e) => e.seq === verdictSeq)?.data.verdict).toBe("CONTRADICTED");
  });

  it("is quiet: it has its own class, styled like the between-turns line, and no stamp", async () => {
    await openSecondTurn();
    const line = document.getElementById(`line-${told.seq}`)!;
    expect(line).toHaveClass("print-line--told");
    expect(line).not.toHaveClass("print-line--setup");
    expect(line.querySelector(".stamp")).toBeNull();
    const rule = (selector: string) => SHEETS[0].match(new RegExp(`${selector.replace(/[.]/g, "\\.")} \\.print-line__text \\{([^}]*)\\}`))?.[1].trim();
    expect(rule(".print-line--told")).toBe(rule(".print-line--between"));
  });

  it("is in the printed report, with the between-turns lines", async () => {
    await openSecondTurn();
    const report = document.querySelector(".print-report")!;
    const para = Array.from(report.querySelectorAll(".print-told"), (p) => p.textContent);
    expect(para).toEqual([SENTENCE]);
    expect(report.querySelector(".print-told")).toHaveClass("print-between"); // same quiet print style
  });

  it("is kept by EXCEPTIONS ONLY", async () => {
    expect(isException(told, null)).toBe(true);
    await openSecondTurn();
    fireEvent.click(screen.getByRole("button", { name: "Exceptions only" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip to end" }));
    expect(printed()).toEqual([SENTENCE]);
  });

  it("uses no word the page may not show", async () => {
    await openSecondTurn();
    expect(visibleLanguage(paper())).not.toMatch(BANNED);
  });

  it("fits a 375 px screen", async () => {
    await openSecondTurn();
    const offenders = auditWidth(document.body, SHEETS, 375);
    expect(offenders, offenders.map((o) => `${o.path} needs ${o.needs}px`).join("\n")).toEqual([]);
  });
});

describe("the first turn of that session", () => {
  it("is the CONTRADICTED one, and has no told line itself", async () => {
    render(<App />);
    await screen.findByRole("button", { name: /Tidied the todo list/ });
    const first = screen.getByRole("button", { name: /Tidied the todo list/ });
    expect(within(first).getByText("CONTRADICTED")).toBeInTheDocument();
    fireEvent.click(first);
    fireEvent.click(screen.getByRole("button", { name: "Skip to end" }));
    expect(printed()).not.toContain(SENTENCE);
    expect(printed()).toContain("Witness saw notes/ideas-old.txt deleted. The agent never mentioned it.");
  });
});
