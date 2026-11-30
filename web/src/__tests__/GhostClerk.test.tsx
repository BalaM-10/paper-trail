import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GhostClerk, ghostFor, type Expression, type GhostInput, type TourView } from "../components/GhostClerk";
import { BANNED } from "./demo";

const base: GhostInput = {
  source: "demo",
  hasRecords: true,
  hasSession: true,
  preloaded: false,
  replayState: "idle",
  chainOk: true,
  brokenAt: null,
  tampered: false,
  tamperTarget: null,
  overallVerdict: null,
};

const say = (over: Partial<GhostInput>) => ghostFor({ ...base, ...over });

/** One input per state the clerk can be in. */
const STATES: [string, Partial<GhostInput>, Expression, RegExp][] = [
  ["loading", { source: "loading", hasRecords: false, hasSession: false }, "calm", /Warming up/],
  ["error", { source: "error", hasRecords: false, hasSession: false }, "alarmed", /jammed/],
  ["no records yet", { source: "api", hasRecords: false, hasSession: false }, "calm", /Nothing is recorded/],
  ["no session picked", { source: "api", hasSession: false }, "calm", /Pick a session/],
  ["demo opened a session itself", { preloaded: true }, "calm", /pre-loaded the interesting session\. Press PLAY/],
  ["demo opened a session and will print it by itself", { preloaded: true, autoStart: true }, "calm", /pre-loaded the interesting session\. It starts by itself in a moment, or press PLAY\.$/],
  ["session picked, idle", {}, "calm", /Press PLAY to start/],
  ["playing", { replayState: "playing" }, "calm", /press PAUSE/],
  ["paused", { replayState: "paused" }, "calm", /Press PLAY to continue/],
  ["done, SUPPORTED", { replayState: "done", overallVerdict: "SUPPORTED" }, "pleased", /Everything checks out/],
  ["done, CONTRADICTED", { replayState: "done", overallVerdict: "CONTRADICTED" }, "alarmed", /doesn't match what the witness saw/],
  ["done, UNVERIFIED", { replayState: "done", overallVerdict: "UNVERIFIED" }, "calm", /couldn't be confirmed/],
  ["done, NO_STATEMENT", { replayState: "done", overallVerdict: "NO_STATEMENT" }, "alarmed", /said nothing\. Click a red circle/],
  ["the build record is not published", { source: "build-missing", hasRecords: false, hasSession: false }, "calm", /build record isn't published yet\. Click Demo/],
  ["done, no verdict yet, the check button on the page", { source: "api", replayState: "done", turnState: "checkable" }, "calm", /Click .Check this statement. to get one/],
  ["done, nothing changed in this turn", { replayState: "done", turnState: "nothing-changed" }, "calm", /^Nothing changed in this turn, so there is nothing to check\.$/],
  ["line picked", { tamperTarget: 10 }, "calm", /Line 10 picked\. Click TAMPER/],
  ["torn after tampering", { chainOk: false, brokenAt: 10, tampered: true }, "alarmed", /Someone's been at the paper\. Click RESTORE/],
  ["torn on disk", { chainOk: false, brokenAt: 7, tampered: false }, "alarmed", /Torn at line 7/],
];

const WARY_INPUT: Partial<GhostInput> = { replayState: "done", overallVerdict: "SUPPORTED", setupChanged: true };
const WARY_MESSAGE = "The statement checks out, but the recording setup changed in this turn. Read it with care.";

describe("when the recording setup changed", () => {
  it("does not say everything checks out: after the replay it is wary and says why", () => {
    const said = say(WARY_INPUT);
    expect(said.expression).toBe("wary");
    expect(said.message).toBe(WARY_MESSAGE);
    expect(said.message).not.toMatch(/Everything checks out|Remarkable/);
  });

  it("is short, plain, and uses no forbidden word", () => {
    expect(WARY_MESSAGE.length).toBeLessThanOrEqual(96);
    expect(WARY_MESSAGE).not.toMatch(BANNED);
  });

  it("keeps the usual calm messages until the replay has ended", () => {
    for (const replayState of ["idle", "playing", "paused"] as const) {
      const said = say({ replayState, overallVerdict: "SUPPORTED", setupChanged: true });
      expect(said.expression).toBe("calm");
      expect(said.message).not.toMatch(/recording setup/);
    }
  });

  it("does not soften a verdict that is already bad", () => {
    for (const [verdict, expression] of [["CONTRADICTED", "alarmed"], ["NO_STATEMENT", "alarmed"], ["UNVERIFIED", "calm"]] as const) {
      const said = say({ replayState: "done", overallVerdict: verdict, setupChanged: true });
      expect(said.expression).toBe(expression);
      expect(said.message).toBe(say({ replayState: "done", overallVerdict: verdict }).message);
    }
  });

  it("changes nothing when the setup did not change", () => {
    expect(say({ replayState: "done", overallVerdict: "SUPPORTED", setupChanged: false })).toEqual(
      say({ replayState: "done", overallVerdict: "SUPPORTED" }),
    );
    expect(say({ replayState: "done", overallVerdict: "SUPPORTED" }).expression).toBe("pleased");
  });

  it("a torn paper still outranks it", () => {
    expect(say({ ...WARY_INPUT, chainOk: false, brokenAt: 4 }).expression).toBe("alarmed");
  });

  it("draws the wary face: not the smile, with brows, eyes and a crooked mouth", () => {
    const wary = render(<GhostClerk {...base} {...WARY_INPUT} />).container.querySelector("svg")!;
    expect(wary).toHaveAttribute("data-expression", "wary");
    expect(wary.querySelectorAll('[data-part="eye"]')).toHaveLength(2);
    expect(wary.querySelectorAll('[data-part="brow"]')).toHaveLength(2);
    expect(wary.querySelectorAll('[data-part="mouth"]')).toHaveLength(1);
    const mouth = wary.querySelector('[data-part="mouth"]')!.getAttribute("d");
    const smile = render(<GhostClerk {...base} replayState="done" overallVerdict="SUPPORTED" />).container
      .querySelector('[data-part="mouth"]')!
      .getAttribute("d");
    expect(mouth).not.toBe(smile);
  });
});

describe("a roll with no verdict", () => {
  const done = (turnState: GhostInput["turnState"], source: GhostInput["source"] = "demo") =>
    say({ source, replayState: "done", overallVerdict: null, turnState });

  it.each([
    ["nothing-changed", "Nothing changed in this turn, so there is nothing to check."],
    ["unfinished", "This turn never finished, so it has no verdict."],
    ["in-progress", "This turn has not finished yet, so it has no verdict."],
    ["unchecked", "All printed. This statement has not been checked yet."],
    ["checkable", "All printed, but no verdict yet. Click 'Check this statement' to get one."],
  ] as const)("%s: says exactly why, with the calm face", (turnState, message) => {
    expect(done(turnState)).toEqual({ expression: "calm", message });
  });

  it("names the check button only when it is on the page", () => {
    for (const state of ["nothing-changed", "unfinished", "in-progress", "unchecked", null, undefined] as const) {
      expect(done(state).message).not.toMatch(/Check this statement/);
    }
    expect(done("checkable", "api").message).toMatch(/Check this statement/);
  });

  it("uses no word the page may not show, and stays short", () => {
    for (const state of ["nothing-changed", "unfinished", "in-progress", "unchecked", "checkable"] as const) {
      const { message } = done(state);
      expect(message).not.toMatch(BANNED);
      expect(message.length).toBeLessThanOrEqual(96);
    }
  });

  it("only speaks of it once the replay has ended", () => {
    expect(say({ replayState: "playing", turnState: "nothing-changed" }).message).toMatch(/^Printing/);
  });
});

describe("while he waits to start the demo by himself", () => {
  it("says so only for the session he chose himself, before anything has printed", () => {
    // a roll the visitor picked starts by itself too, and he says so (paper-trail-welcome, R5)
    expect(say({ preloaded: false, autoStart: true }).message).toBe("This roll starts by itself in a moment, or press PLAY.");
    expect(say({ preloaded: false, autoStart: false }).message).toBe("Press PLAY to start. I'll stay here and watch.");
    expect(say({ preloaded: true, autoStart: true, replayState: "playing" }).message).toMatch(/^Printing/);
    expect(say({ preloaded: true, autoStart: false }).message).toBe(
      "I've pre-loaded the interesting session. Press PLAY when ready.",
    );
  });
});

describe("on the tour", () => {
  const tourView = (over: Partial<TourView> = {}): TourView => ({
    label: "Stop 2 of 4",
    text: "I've pressed TAMPER. Press NEXT and I'll press RESTORE.",
    expression: "alarmed",
    onNext: () => {},
    onEnd: () => {},
    ...over,
  });

  it("shows the stop and its words in a polite live region, in a group named Tour", () => {
    render(<GhostClerk {...base} tour={tourView()} />);
    const group = screen.getByRole("group", { name: "Tour" });
    const words = group.querySelector(".tour__words")!;
    expect(words).toHaveAttribute("aria-live", "polite");
    expect(words).toHaveTextContent("Stop 2 of 4. I've pressed TAMPER. Press NEXT and I'll press RESTORE.");
    expect(screen.queryByText(/Press PLAY to start/)).toBeNull(); // the usual words give way
  });

  it("NEXT and END TOUR are real buttons that call back", () => {
    const calls: string[] = [];
    render(<GhostClerk {...base} tour={tourView({ onNext: () => calls.push("next"), onEnd: () => calls.push("end") })} />);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "End tour" }));
    expect(calls).toEqual(["next", "end"]);
  });

  it("wears the stop's face, whatever the page would have made him look like", () => {
    const { container } = render(<GhostClerk {...base} replayState="done" overallVerdict="SUPPORTED" tour={tourView({ expression: "wary" })} />);
    expect(container.querySelector("svg")).toHaveAttribute("data-expression", "wary");
  });

  it("keeps the bubble first and his figure second", () => {
    const { container } = render(<GhostClerk {...base} tour={tourView()} />);
    const aside = container.querySelector("aside")!;
    expect(aside.children[0]).toHaveClass("ghost-clerk__message");
    expect(aside.children[1]).toHaveClass("ghost-clerk__figure");
  });
});

describe("what the clerk says and how he looks", () => {
  it.each(STATES)("%s", (_name, input, expression, message) => {
    const said = say(input);
    expect(said.expression).toBe(expression);
    expect(said.message).toMatch(message);
  });

  it("a torn paper outranks everything else", () => {
    const said = say({ chainOk: false, brokenAt: 3, tampered: true, replayState: "playing", tamperTarget: 3 });
    expect(said.message).toMatch(/Click RESTORE/);
  });

  it("uses all four expressions", () => {
    const used = new Set([...STATES.map(([, input]) => say(input).expression), say(WARY_INPUT).expression]);
    expect(used).toEqual(new Set(["calm", "pleased", "alarmed", "wary"]));
  });
});

describe("every message", () => {
  const messages = STATES.map(([name, input]) => [name, say(input).message] as const);

  it.each(messages)("%s: short, plain, and says what to do next", (_n, message) => {
    expect(message.length).toBeLessThanOrEqual(96);
    expect(message).not.toMatch(BANNED);
    expect(message).toMatch(/\b(press|click|pick|ask|reload|check)\b/i);
  });

  it("uses the names printed on the printer's keys, in capitals", () => {
    const all = messages.map(([, m]) => m).join("\n");
    for (const key of ["PLAY", "PAUSE", "FEED", "TAMPER", "RESTORE"]) expect(all).toContain(key);
  });

  it("never mentions the old button names", () => {
    const all = messages.map(([, m]) => m).join("\n");
    expect(all).not.toMatch(/\bStep\b|Tamper with the paper|\bRestore\b/);
  });
});

describe("the drawing", () => {
  const inputFor = (expression: Expression): Partial<GhostInput> =>
    expression === "pleased"
      ? { replayState: "done", overallVerdict: "SUPPORTED" }
      : expression === "alarmed"
        ? { chainOk: false, brokenAt: 2, tampered: true }
        : expression === "wary"
          ? WARY_INPUT
          : {};

  it.each(["calm", "pleased", "alarmed", "wary"] as const)("draws the %s ghost with his eyeshade", (expression) => {
    const { container } = render(<GhostClerk {...base} {...inputFor(expression)} />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("data-expression", expression);
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg.querySelector('[data-part="visor"]')).toHaveAttribute("fill", "#3a7d44");
    expect(svg.querySelectorAll('[data-part="eye"]')).toHaveLength(2);
    expect(svg.querySelector('[data-part="shadow"]')).not.toBeNull(); // he sits on something
  });

  it("gives each expression a different mouth", () => {
    const mouths = (["calm", "pleased", "alarmed", "wary"] as const).map((expression) => {
      const { container, unmount } = render(<GhostClerk {...base} {...inputFor(expression)} />);
      const mouth = container.querySelector('[data-part="mouth"]')!.outerHTML;
      unmount();
      return mouth;
    });
    expect(new Set(mouths).size).toBe(4);
  });

  it("puts his bubble first and his figure, with the bobbing wrapper, second", () => {
    const { container } = render(<GhostClerk {...base} />);
    const aside = container.querySelector("aside")!;
    expect(aside.children[0]).toHaveClass("ghost-clerk__message");
    expect(aside.children[1]).toHaveClass("ghost-clerk__figure");
    expect(aside.querySelector(".ghost-clerk__figure > .ghost-clerk__bob > svg")).not.toBeNull();
  });

  it("announces his message politely", () => {
    render(<GhostClerk {...base} />);
    const clerk = screen.getByRole("complementary", { name: "Ghost clerk" });
    const message = within(clerk).getByText(/Press PLAY to start/);
    expect(message).toHaveAttribute("aria-live", "polite");
  });
});
