import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { AUTO_START_MS } from "../hooks/useAutoStart";
import { makeRecord, staticSite } from "./buildRecord";
import { demoEntries, demoText, ok } from "./demo";

/*
  The demo starts printing by itself after 1.5 seconds untouched (paper-trail-showtime, R1).
  Timers are faked but still run in real time, so the page can load and check the paper.
*/

function serveDemo() {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (String(input).includes("/api/")) throw new TypeError("no server");
    return ok(demoText);
  });
}

function reduceMotion(reduce: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: reduce && query.includes("prefers-reduced-motion: reduce"),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }),
  });
}

async function openDemo() {
  render(<App />);
  await screen.findByRole("button", { name: /Cleared the build cache/ });
  await within(screen.getByRole("status", { name: "Paper status" })).findByText("Paper intact");
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const display = () => document.querySelector(".lcd__state")!.textContent;
const clerk = () => screen.getByRole("complementary", { name: "Ghost clerk" });
const printed = () => document.querySelectorAll(".paper-roll .print-line:not(.print-line--pending)").length;

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("left alone, the demo starts printing by itself", () => {
  it("waits 1.5 seconds, then prints the CONTRADICTED roll at Normal speed", async () => {
    serveDemo();
    await openDemo();
    expect(AUTO_START_MS).toBe(1500);
    expect(screen.getByRole("button", { name: /Cleared the build cache/ })).toHaveAttribute("aria-pressed", "true");
    expect(display()).toBe("Ready");
    expect(clerk()).toHaveTextContent("It starts by itself in a moment, or press PLAY.");
    await wait(1000);
    expect(display()).toBe("Ready"); // not yet
    expect(printed()).toBe(0);
    await wait(700);
    expect(display()).toBe("Printing");
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Normal" })).toHaveAttribute("aria-pressed", "true");
    await wait(1000);
    expect(printed()).toBeGreaterThan(0);
  });

  it("starts only once: after the roll has printed, it does not start again", async () => {
    serveDemo();
    await openDemo();
    await wait(1600);
    // one line per step: each line's timer is set only after the line before it has printed
    for (let i = 0; i < 12; i++) await wait(400);
    expect(display()).toBe("Finished");
    await wait(5000);
    expect(display()).toBe("Finished");
  });
});

describe("touching the page first cancels it for good", () => {
  it("a key press", async () => {
    serveDemo();
    await openDemo();
    fireEvent.keyDown(window, { key: "a" });
    await wait(5000);
    expect(display()).toBe("Ready");
    expect(printed()).toBe(0);
    expect(clerk()).toHaveTextContent("I've pre-loaded the interesting session. Press PLAY when ready.");
  });

  it("a click anywhere on the page", async () => {
    serveDemo();
    await openDemo();
    fireEvent.click(document.body);
    await wait(5000);
    expect(display()).toBe("Ready");
  });

  it("a press on the screen (pointer down)", async () => {
    serveDemo();
    await openDemo();
    fireEvent.pointerDown(document.body);
    await wait(5000);
    expect(display()).toBe("Ready");
  });

  it("picking a roll: the opening roll does not start, the picked one does after the pause", async () => {
    serveDemo();
    await openDemo();
    const picked = screen.getByRole("button", { name: /Read main\.py/ });
    fireEvent.click(picked);
    expect(picked).toHaveAttribute("aria-pressed", "true");
    await wait(1000);
    expect(display()).toBe("Ready");
    await wait(5000);
    expect(display()).not.toBe("Ready"); // paper-trail-welcome, R5
    expect(picked).toHaveAttribute("aria-pressed", "true");
  });
});

describe("it never starts", () => {
  it("when the visitor's system asks for reduced motion", async () => {
    reduceMotion(true);
    serveDemo();
    await openDemo();
    expect(clerk()).toHaveTextContent("Press PLAY when ready.");
    expect(clerk()).not.toHaveTextContent("by itself");
    await wait(5000);
    expect(display()).toBe("Ready");
    expect(printed()).toBe(0);
  });

  it("in LIVE mode", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input) === "/api/ledger") return ok(JSON.stringify(demoEntries));
      throw new TypeError("unexpected " + String(input));
    });
    render(<App />);
    await screen.findByText("LIVE");
    await screen.findByRole("button", { name: /Cleared the build cache/ });
    fireEvent.click(screen.getByRole("button", { name: /Cleared the build cache/ }));
    // nothing is picked by the page in LIVE; even the picked roll is left alone
    await wait(5000);
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
  });

  it("on the record of how this was built", async () => {
    const build = await makeRecord([{ id: "build-1", tools: 2, outcome: "contradicted", summary: "Tidied the folder." }]);
    const site = staticSite(demoText, build.text, null);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => site(input));
    await openDemo();
    // switching is a click, so it already counts as touching; check the view on its own too
    fireEvent.click(screen.getByRole("button", { name: "How this was built" }));
    await screen.findByRole("button", { name: /Tidied the folder/ });
    await wait(5000);
    expect(display()).not.toBe("Printing");
    expect(printed()).toBe(0);
  });
});

describe("the reduced-motion setting is followed while the page is open", () => {
  it("turning it on before the time is up stops the start", async () => {
    let listener: (() => void) | null = null;
    let reduce = false;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: (query: string) => ({
        get matches() {
          return reduce && query.includes("reduce");
        },
        media: query,
        addEventListener: (_: string, fn: () => void) => {
          listener = fn;
        },
        removeEventListener() {},
      }),
    });
    serveDemo();
    await openDemo();
    reduce = true;
    act(() => listener?.());
    await wait(5000);
    expect(display()).toBe("Ready");
  });
});
