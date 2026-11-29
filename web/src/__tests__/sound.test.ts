// @vitest-environment node
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { STAMP_DELAY, createSounder, soundsFor, type Moment } from "../lib/sound";
import { FakeAudioContext, snapshotLog } from "./fakeAudio";

const here = dirname(fileURLToPath(import.meta.url));
const at = (cursor: number, torn = false, paper = "roll#1|false"): Moment => ({ paper, cursor, torn });
const LINES = [{ kind: "witness" }, { kind: "tool" }, { kind: "verdict" }, { kind: "verdict" }];

describe("which sounds are due", () => {
  it("one printed line rattles", () => {
    expect(soundsFor(at(0), at(1), LINES)).toEqual(["line"]);
    expect(soundsFor(at(1), at(2), LINES)).toEqual(["line"]);
  });

  it("a line that carries a stamp rattles, then thumps", () => {
    expect(soundsFor(at(2), at(3), LINES)).toEqual(["line", "stamp"]);
  });

  it("SKIP TO END is one burst: no rattle per line and no thumps", () => {
    expect(soundsFor(at(0), at(4), LINES)).toEqual(["burst"]);
    expect(soundsFor(at(1), at(400), new Array(400).fill({ kind: "verdict" }))).toEqual(["burst"]);
  });

  it("the paper tearing rips, once", () => {
    expect(soundsFor(at(4), at(4, true), LINES)).toEqual(["tear"]);
    expect(soundsFor(at(4, true), at(4, true), LINES)).toEqual([]);
    expect(soundsFor(at(4, true), at(4, false), LINES)).toEqual([]); // mending is quiet
  });

  it("a new paper, or printing again from the top, is quiet", () => {
    expect(soundsFor(at(4), at(1, false, "other#1|false"), LINES)).toEqual([]);
    expect(soundsFor(at(4), at(0), LINES)).toEqual([]);
    expect(soundsFor(at(2), at(2), LINES)).toEqual([]);
  });
});

describe("the sounds themselves", () => {
  beforeEach(() => FakeAudioContext.reset());
  const make = () => createSounder(FakeAudioContext as unknown as new () => AudioContext);

  it("makes one sound system and nothing plays until asked", () => {
    make();
    expect(FakeAudioContext.created).toBe(1);
    expect(snapshotLog()).toEqual({ sources: 0, oscillators: [], curves: 0 });
  });

  it("a rattle is seven tiny ticks of noise, the print head's pins", () => {
    make().play("line");
    expect(snapshotLog()).toEqual({ sources: 7, oscillators: [], curves: 0 });
  });

  it("a thump is a falling tone and a short smack, timed with the stamp", () => {
    const started: number[] = [];
    const Ctx = class extends FakeAudioContext {
      currentTime = 10;
      createOscillator() {
        const osc = super.createOscillator();
        const start = osc.start;
        osc.start = (when?: number) => {
          started.push(when ?? 0);
          start();
        };
        return osc;
      }
    };
    createSounder(Ctx as unknown as new () => AudioContext).play("stamp");
    expect(snapshotLog()).toEqual({ sources: 1, oscillators: ["sine"], curves: 0 });
    expect(started[0]).toBeGreaterThanOrEqual(10 + STAMP_DELAY);
    expect(started[0]).toBeLessThan(10 + STAMP_DELAY + 0.05);
  });

  it("the stamp delay matches the stamp's own animation delay", () => {
    const stamps = readFileSync(join(here, "..", "styles", "stamps.css"), "utf8");
    expect(stamps).toMatch(new RegExp(`stamp-thump 0\\.35s ease-out ${STAMP_DELAY}s`));
  });

  it("a rip is one sweep of noise with a jagged loudness", () => {
    make().play("tear");
    expect(snapshotLog()).toEqual({ sources: 1, oscillators: [], curves: 1 });
  });

  it("a burst is one sound, not one per line", () => {
    make().play("burst");
    expect(snapshotLog()).toEqual({ sources: 1, oscillators: ["square"], curves: 0 });
  });

  it("after close, nothing more plays", () => {
    const sounder = make();
    sounder.close();
    sounder.play("line");
    sounder.play("burst");
    expect(snapshotLog().sources).toBe(0);
    expect(FakeAudioContext.log.closed).toBe(1);
    sounder.close();
    expect(FakeAudioContext.log.closed).toBe(1);
  });

  it("resume asks the browser to let sound out, only while it is held back", () => {
    const sounder = make();
    sounder.resume();
    sounder.resume();
    expect(FakeAudioContext.log.resumed).toBe(1);
  });
});

describe("no sound files", () => {
  const source = readFileSync(join(here, "..", "lib", "sound.ts"), "utf8");

  it("the sounds are built from noise and oscillators, never loaded", () => {
    expect(source).not.toMatch(/\.(mp3|wav|ogg|m4a|aac|flac|webm)\b/i);
    expect(source).not.toMatch(/\bfetch\(|new Audio\(|decodeAudioData|<audio|\.src\s*=/);
    expect(source).toMatch(/createBuffer\(/);
    expect(source).toMatch(/createOscillator\(/);
  });

  it("the site ships no sound files", () => {
    const publicFiles = JSON.stringify(readdirDeep(join(here, "..", "..", "public")));
    expect(publicFiles).not.toMatch(/\.(mp3|wav|ogg|m4a|aac|flac)"/i);
  });
});

function readdirDeep(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? readdirDeep(path) : [path];
  });
}
