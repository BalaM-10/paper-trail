import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { splitRolls } from "../lib/rolls";
import { tourStops } from "../lib/tour";
import { makeRecord, staticSite } from "./buildRecord";
import { BANNED, SESSION_B, commandSeq, demoEntries, demoText, ok, visibleLanguage } from "./demo";
import { auditWidth } from "./layoutAudit";

const STYLES = join(dirname(fileURLToPath(import.meta.url)), "..", "styles");
const SHEETS = ["paper.css", "stamps.css", "print.css"].map((name) => readFileSync(join(STYLES, name), "utf8"));

function serveDemo() {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (String(input).includes("/api/")) throw new TypeError("no server");
    return ok(demoText);
  });
}

async function openDemo() {
  render(<App />);
  await screen.findByRole("button", { name: /Cleared the build cache/ });
  await within(screen.getByRole("status", { name: "Paper status" })).findByText("Paper intact");
}

const tourKey = () => screen.getByRole("button", { name: "Tour" });
const tour = () => screen.getByRole("group", { name: "Tour" });
const words = () => tour().querySelector(".tour__words")!;
const status = () => screen.getByRole("status", { name: "Paper status" });
const face = () => document.querySelector(".ghost-clerk__svg")!.getAttribute("data-expression");
const roll = (name: RegExp) => screen.getByRole("button", { name });
const paperText = () => screen.getByRole("region", { name: "Printout" }).textContent ?? "";
const pending = () => document.querySelectorAll(".paper-roll .print-line--pending").length;
/** NEXT, pressed the way a keyboard user would: it has the focus, and is activated. */
function pressFocusedNext() {
  expect(document.activeElement).toHaveTextContent("Next");
  fireEvent.click(document.activeElement!);
}

beforeEach(serveDemo);
afterEach(() => vi.restoreAllMocks());

describe("the TOUR key", () => {
  it("is on the printer, up at first, and a real button", async () => {
    await openDemo();
    expect(tourKey().tagName).toBe("BUTTON");
    expect(tourKey().closest(".printer")).not.toBeNull();
    expect(tourKey()).toHaveAttribute("aria-pressed", "false");
    expect(tourKey()).toBeEnabled();
  });

  it("is not offered in LIVE mode", async () => {
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input) === "/api/ledger") return ok(JSON.stringify(demoEntries));
      throw new TypeError("unexpected " + String(input));
    });
    render(<App />);
    await screen.findByText("LIVE");
    expect(tourKey()).toBeDisabled();
  });

  it("is not offered on the record of how this was built", async () => {
    vi.restoreAllMocks();
    const build = await makeRecord([{ id: "b1", tools: 1, outcome: "supported", summary: "Wrote the recorder." }]);
    const site = staticSite(demoText, build.text, null);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => site(input));
    await openDemo();
    fireEvent.click(screen.getByRole("button", { name: "How this was built" }));
    await screen.findByRole("button", { name: /Wrote the recorder/ });
    expect(tourKey()).toBeDisabled();
  });
});

describe("the four stops, all the way through", () => {
  it("leads the visitor through all four, pressing the keys itself", async () => {
    await openDemo();
    fireEvent.click(screen.getByRole("button", { name: "Exceptions only" })); // the tour turns it off
    fireEvent.click(tourKey());
    expect(tourKey()).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Exceptions only" })).toHaveAttribute("aria-pressed", "false");

    // (a) caught leaving out a deleted file
    expect(words()).toHaveTextContent(/^Stop 1 of 4\. This agent said it only cleared the build cache\./);
    expect(roll(/Cleared the build cache/)).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(pending()).toBe(0)); // SKIP TO END, pressed by the tour
    expect(paperText()).toContain("Witness saw sample/notes.txt deleted. The agent never mentioned it.");
    expect(face()).toBe("alarmed");
    pressFocusedNext();

    // (b) TAMPER, and the paper tears
    expect(words()).toHaveTextContent(/^Stop 2 of 4\. I've pressed TAMPER/);
    await within(status()).findByText(`Paper torn at line ${commandSeq(SESSION_B)}`);
    expect(document.querySelector(".paper-gap")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Restore" })).toBeEnabled();
    pressFocusedNext();

    // (c) the person's change, kept apart; RESTORE was pressed on the way
    await within(status()).findByText("Paper intact");
    expect(words()).toHaveTextContent(/^Stop 3 of 4\. Between these two replies a person deleted two files\./);
    expect(roll(/Cleared two drafts/)).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(pending()).toBe(0));
    expect(paperText()).toContain("Between turns, outside the agent: deleted drafts/old-a.txt, drafts/old-b.txt.");
    expect(face()).toBe("pleased");
    pressFocusedNext();

    // (d) the recording setup changed
    expect(words()).toHaveTextContent(/^Stop 4 of 4\. Here the agent changed one of the recording hooks\./);
    expect(roll(/Edited the record hook/)).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(pending()).toBe(0));
    expect(paperText()).toContain("RECORDING SETUP CHANGED DURING THIS TURN: .kiro/hooks/record.py.");
    expect(face()).toBe("wary");

    // NEXT on the last stop ends the tour, and the keyboard goes back to TOUR
    pressFocusedNext();
    expect(screen.queryByRole("group", { name: "Tour" })).toBeNull();
    expect(tourKey()).toHaveAttribute("aria-pressed", "false");
    expect(tourKey()).toHaveFocus();
    expect(within(status()).getByText("Paper intact")).toBeInTheDocument();
  });

  it("can be taken again after it ends", async () => {
    await openDemo();
    fireEvent.click(tourKey());
    for (let i = 0; i < 4; i++) {
      if (i === 1) await within(status()).findByText(/Paper torn/);
      pressFocusedNext();
    }
    fireEvent.click(tourKey());
    expect(words()).toHaveTextContent(/^Stop 1 of 4\./);
  });
});

describe("leaving the tour at any stop", () => {
  async function atStop(n: number) {
    await openDemo();
    fireEvent.click(tourKey());
    for (let i = 1; i < n; i++) {
      if (i === 2) await within(status()).findByText(/Paper torn/);
      pressFocusedNext();
    }
    expect(words()).toHaveTextContent(new RegExp(`^Stop ${n} of 4\\.`));
  }

  it.each([1, 2, 3, 4])("END TOUR at stop %i ends it, mends the paper, and gives the keyboard back", async (n) => {
    await atStop(n);
    if (n === 2) await within(status()).findByText(/Paper torn/);
    fireEvent.click(within(tour()).getByRole("button", { name: "End tour" }));
    expect(screen.queryByRole("group", { name: "Tour" })).toBeNull();
    expect(tourKey()).toHaveFocus();
    await within(status()).findByText("Paper intact");
    expect(screen.getByRole("button", { name: "Restore" })).toBeDisabled();
  });

  it("the Escape key ends it", async () => {
    await atStop(2);
    await within(status()).findByText(/Paper torn/);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("group", { name: "Tour" })).toBeNull();
    await within(status()).findByText("Paper intact");
  });

  it("pressing TOUR again ends it", async () => {
    await atStop(3);
    fireEvent.click(tourKey());
    expect(screen.queryByRole("group", { name: "Tour" })).toBeNull();
    expect(tourKey()).toHaveAttribute("aria-pressed", "false");
  });

  it("the visitor can wander off mid-stop; NEXT brings the tour's roll back", async () => {
    await atStop(1);
    fireEvent.click(roll(/Read main\.py/));
    expect(words()).toHaveTextContent(/^Stop 1 of 4\./); // still on the tour
    fireEvent.click(within(tour()).getByRole("button", { name: "Next" }));
    expect(roll(/Cleared the build cache/)).toHaveAttribute("aria-pressed", "true");
    await within(status()).findByText(/Paper torn/);
  });
});

describe("for screen readers and the keyboard", () => {
  it("each stop is a group named Tour, its words in a polite live region, NEXT focused", async () => {
    await openDemo();
    fireEvent.click(tourKey());
    expect(tour()).toHaveAttribute("role", "group");
    expect(words()).toHaveAttribute("aria-live", "polite");
    expect(within(tour()).getByRole("button", { name: "Next" })).toHaveFocus();
    expect(within(tour()).getByRole("button", { name: "End tour" })).toBeInTheDocument();
    for (const button of within(tour()).getAllByRole("button")) {
      expect(button.tagName).toBe("BUTTON");
      expect(button).toHaveAttribute("type", "button");
    }
  });

  it("the tour is inside the clerk, so he says it, with his face for the stop", async () => {
    await openDemo();
    fireEvent.click(tourKey());
    const clerk = screen.getByRole("complementary", { name: "Ghost clerk" });
    expect(clerk).toContainElement(tour());
    expect(clerk.children[0]).toBe(tour()); // the bubble comes first, as before
  });
});

describe("the words", () => {
  const stops = tourStops(splitRolls(demoEntries));

  it("the demo has all four stops, in order", () => {
    expect(stops.map((s) => s.id)).toEqual(["caught", "tamper", "between", "setup"]);
    expect(new Set(stops.map((s) => s.rollKey)).size).toBe(3); // (a) and (b) share the roll
  });

  it.each(stops.map((s) => [s.id, s.text]))("%s: one or two plain sentences", (_id, text) => {
    const sentences = text.split(/(?<=\.)\s+/).filter(Boolean);
    expect(sentences.length).toBeGreaterThanOrEqual(1);
    expect(sentences.length).toBeLessThanOrEqual(2);
    expect(text).not.toMatch(BANNED);
  });

  it("no stop puts a forbidden word anywhere on the page", async () => {
    await openDemo();
    fireEvent.click(tourKey());
    for (let i = 0; i < 4; i++) {
      expect(visibleLanguage()).not.toMatch(BANNED);
      if (i === 1) await within(status()).findByText(/Paper torn/);
      if (i < 3) pressFocusedNext();
    }
  });

  it("a record without those rolls offers fewer stops, never a broken one", () => {
    const onlyHonest = splitRolls(demoEntries.filter((e) => e.session_id === "demo-session-a"));
    expect(tourStops(onlyHonest)).toEqual([]);
  });
});

describe("at 375 px", () => {
  it("every stop fits: no element wider than the screen", async () => {
    await openDemo();
    fireEvent.click(tourKey());
    for (let i = 0; i < 4; i++) {
      await waitFor(() => expect(pending()).toBe(0));
      const offenders = auditWidth(document.body, SHEETS, 375);
      expect(offenders, offenders.map((o) => `${o.path} needs ${o.needs}px of ${o.room}px`).join("\n")).toEqual([]);
      if (i === 1) await within(status()).findByText(/Paper torn/);
      if (i < 3) pressFocusedNext();
    }
  });
});
