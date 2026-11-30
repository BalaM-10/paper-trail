import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { SESSION_B, commandSeq, demoText, ok } from "./demo";
import { STAMP_DELAY } from "../lib/sound";
import { FakeAudioContext, installFakeAudio, snapshotLog } from "./fakeAudio";

let uninstall: (() => void) | null = null;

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

const sound = () => screen.getByRole("button", { name: /^Sound/ });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(serveDemo);
afterEach(() => {
  uninstall?.();
  uninstall = null;
  vi.restoreAllMocks();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("a browser without Web Audio", () => {
  it("shows the SOUND key disabled, with a plain reason", async () => {
    await openDemo();
    expect(sound()).toBeDisabled();
    expect(sound()).toHaveAccessibleName("Sound (this browser cannot play sound)");
    expect(sound()).toHaveAttribute("aria-pressed", "false");
  });
});

describe("the SOUND key", () => {
  beforeEach(() => {
    uninstall = installFakeAudio();
  });

  it("is off at first, and nothing makes a sound system until it is pressed", async () => {
    await openDemo();
    expect(sound()).toBeEnabled();
    expect(sound()).toHaveAttribute("aria-pressed", "false");
    press("Feed one line");
    press("Skip to end");
    expect(FakeAudioContext.created).toBe(0);
  });

  it("stays off when the demo starts by itself and when the tour runs", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await openDemo();
      await act(() => vi.advanceTimersByTimeAsync(3000)); // the demo prints by itself
      expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
      press("Tour");
      await screen.findByRole("group", { name: "Tour" });
      expect(sound()).toHaveAttribute("aria-pressed", "false");
      expect(FakeAudioContext.created).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("when pressed: a rattle per line, a thump per stamp, one burst for SKIP TO END, a rip for a tear", async () => {
    await openDemo();
    fireEvent.click(sound());
    expect(sound()).toHaveAttribute("aria-pressed", "true");
    expect(FakeAudioContext.created).toBe(1);
    expect(FakeAudioContext.log.resumed).toBe(1); // asked inside the key press

    const played = () => FakeAudioContext.log.played;
    const before = snapshotLog();
    press("Feed one line"); // the snapshot at the start: no stamp
    expect(snapshotLog().sources - before.sources).toBe(1); // one sound: the head's run of strikes
    expect(played().at(-1)!.seconds).toBeGreaterThanOrEqual(0.15); // the first line has room to sweep

    for (let i = 0; i < 3; i++) press("Feed one line"); // tool, stop, statement
    const beforeStamp = snapshotLog();
    press("Feed one line"); // the first verdict line: its stamp lands
    expect(snapshotLog().sources - beforeStamp.sources).toBe(2); // the line, and the thud
    const [line, thud] = played().slice(-2);
    expect(thud.when - line.when).toBeGreaterThanOrEqual(STAMP_DELAY - 0.001); // timed with the stamp

    const beforeSkip = snapshotLog();
    press("Skip to end");
    expect(snapshotLog().sources - beforeSkip.sources).toBe(1);
    expect(played().at(-1)!.seconds).toBeGreaterThanOrEqual(0.55); // one burst of about 600 ms

    const beforeTear = snapshotLog();
    press("Tamper with the paper");
    await within(screen.getByRole("status", { name: "Paper status" })).findByText(`Paper torn at line ${commandSeq(SESSION_B)}`);
    await waitFor(() => expect(snapshotLog().sources - beforeTear.sources).toBe(1));
    expect(played().at(-1)!.seconds).toBeGreaterThanOrEqual(0.35);
    expect(played().at(-1)!.seconds).toBeLessThanOrEqual(0.45);

    // and no sound on the page ever used an oscillator
    expect(snapshotLog().oscillators).toEqual([]);
    expect(snapshotLog().curves).toBe(0);
  });

  it("SKIP TO END on a long roll is still one burst, not a click per line", async () => {
    await openDemo();
    fireEvent.click(sound());
    fireEvent.click(screen.getByRole("button", { name: /Edited the record hook/ }));
    const before = snapshotLog();
    press("Skip to end");
    expect(snapshotLog().sources - before.sources).toBe(1);
  });

  it("pressed again, it is off at once and the next lines are quiet", async () => {
    await openDemo();
    fireEvent.click(sound());
    fireEvent.click(sound());
    expect(sound()).toHaveAttribute("aria-pressed", "false");
    const before = snapshotLog();
    press("Feed one line");
    press("Skip to end");
    expect(snapshotLog()).toEqual(before);
    fireEvent.click(sound()); // and on again, without a second sound system
    expect(FakeAudioContext.created).toBe(1);
  });

  it("with reduced motion it stays off unless the visitor turns it on, and then it plays", async () => {
    reduceMotion(true);
    await openDemo();
    expect(sound()).toHaveAttribute("aria-pressed", "false");
    expect(FakeAudioContext.created).toBe(0);
    fireEvent.click(sound());
    expect(sound()).toHaveAttribute("aria-pressed", "true");
    const before = snapshotLog();
    press("Feed one line");
    expect(snapshotLog().sources - before.sources).toBe(1);
  });

  it("choosing another roll is quiet: only printing makes a sound", async () => {
    await openDemo();
    fireEvent.click(sound());
    const before = snapshotLog();
    fireEvent.click(screen.getByRole("button", { name: /Read main\.py/ }));
    fireEvent.click(screen.getByRole("button", { name: /Cleared two drafts/ }));
    expect(snapshotLog()).toEqual(before);
  });
});
