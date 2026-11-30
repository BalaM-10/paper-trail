// @vitest-environment node
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import {
  FAST_GAP, LEVELS, MASTER_GAIN, NORMAL_GAP, PEAK, STAMP_DELAY, createSounder, renderBurst, renderLine,
  renderStamp, renderTear, rms, seeded, soundsFor, strikeTimes, type Moment, type Rendered,
} from "../lib/sound";
import { FakeAudioContext, snapshotLog } from "./fakeAudio";

const here = dirname(fileURLToPath(import.meta.url));
const FS = 44100;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

/* ---- measuring --------------------------------------------------------------- */

/** Magnitude spectrum of the first `n` samples (Hann window, radix-2 FFT). */
function spectrum(data: Float32Array, n = 32768): Float64Array {
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const used = Math.min(n, data.length);
  for (let i = 0; i < used; i++) re[i] = data[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / Math.max(1, used - 1)));
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(angle * k), wi = Math.sin(angle * k);
        const a = i + k, b = i + k + len / 2;
        const vr = re[b] * wr - im[b] * wi, vi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - vr; im[b] = im[a] - vi;
        re[a] += vr; im[a] += vi;
      }
    }
  }
  const mag = new Float64Array(n / 2);
  for (let k = 0; k < n / 2; k++) mag[k] = Math.hypot(re[k], im[k]);
  return mag;
}

const hz = (k: number, n = 32768) => (k * FS) / n;

/** Where the energy sits (its centre of mass, in Hz). */
function centre(data: Float32Array): number {
  const mag = spectrum(data);
  let energy = 0, weighted = 0;
  for (let k = 1; k < mag.length; k++) {
    energy += mag[k] ** 2;
    weighted += mag[k] ** 2 * hz(k);
  }
  return weighted / energy;
}

/** The share of energy between `low` and `high` Hz. */
function share(data: Float32Array, low: number, high: number): number {
  const mag = spectrum(data);
  let inside = 0, all = 0;
  for (let k = 1; k < mag.length; k++) {
    all += mag[k] ** 2;
    if (hz(k) >= low && hz(k) <= high) inside += mag[k] ** 2;
  }
  return inside / all;
}

/** How far the strongest frequency between 1 and 8 kHz stands above the median there (dB). A beep stands far above. */
function tonePeak(data: Float32Array): number {
  const mag = spectrum(data);
  const band: number[] = [];
  for (let k = 1; k < mag.length; k++) if (hz(k) >= 1000 && hz(k) <= 8000) band.push(mag[k]);
  const sorted = [...band].sort((a, b) => a - b);
  return 20 * Math.log10(sorted[sorted.length - 1] / sorted[Math.floor(sorted.length / 2)]);
}

/** Loudness of each `ms`-long frame. */
function frames(data: Float32Array, ms: number): number[] {
  const size = Math.floor((FS * ms) / 1000);
  const out: number[] = [];
  for (let i = 0; i + size <= data.length; i += size) out.push(rms(data, i, i + size));
  return out;
}

const db = (x: number) => 20 * Math.log10(x);
const peak = (data: Float32Array) => data.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const all = (render: (rng: () => number) => Rendered) => SEEDS.map((seed) => render(seeded(seed)));

/* ---- which sounds are due ---------------------------------------------------- */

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

/* ---- the printed line -------------------------------------------------------- */

describe("a printed line", () => {
  const lines = all((rng) => renderLine(FS, rng, NORMAL_GAP));

  it("lasts 180 to 250 ms, at least 150 ms, and fits inside the 400 ms between lines at Normal", () => {
    for (const line of lines) {
      expect(line.seconds).toBeGreaterThanOrEqual(0.15);
      expect(line.seconds).toBeGreaterThanOrEqual(0.18);
      expect(line.seconds).toBeLessThanOrEqual(0.25);
      expect(line.seconds).toBeLessThan(NORMAL_GAP);
      expect(line.data.length).toBe(Math.ceil(line.seconds * FS));
    }
  });

  it("is made of many pin strikes, 60 to 90 a second", () => {
    for (const line of lines) {
      expect(line.strikes.length).toBeGreaterThanOrEqual(9);
      const rate = line.strikes.length / line.sweep;
      expect(rate).toBeGreaterThanOrEqual(60);
      expect(rate).toBeLessThanOrEqual(90);
    }
  });

  it("strikes a little unevenly: the gaps differ, so it is a buzz, not a tone", () => {
    for (const line of lines) {
      const gaps = line.strikes.slice(1).map((t, i) => t - line.strikes[i]);
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.002);
    }
    const times = strikeTimes(0.2, 75, seeded(9));
    expect(new Set(times.slice(1).map((t, i) => (t - times[i]).toFixed(4))).size).toBeGreaterThan(5);
  });

  it("no two lines sound the same", () => {
    const a = renderLine(FS, seeded(11), NORMAL_GAP).data;
    const b = renderLine(FS, seeded(12), NORMAL_GAP).data;
    const n = Math.min(a.length, b.length);
    let differ = 0;
    for (let i = 0; i < n; i++) if (Math.abs(a[i] - b[i]) > 1e-4) differ++;
    expect(differ / n).toBeGreaterThan(0.5);
  });

  it("is band-passed noise centred around 2.5 to 4 kHz, with little below 1.5 kHz", () => {
    for (const line of lines) {
      expect(centre(line.data)).toBeGreaterThan(2500);
      expect(centre(line.data)).toBeLessThan(4500);
      expect(share(line.data, 2000, 7000)).toBeGreaterThan(0.75);
    }
  });

  it("ends with a soft low clunk as the carriage returns", () => {
    for (const line of lines) {
      const clunk = line.data.slice(Math.floor(line.sweep * FS));
      expect(clunk.length).toBeGreaterThan(FS * 0.02);
      expect(share(clunk, 0, 400)).toBeGreaterThan(0.5); // low
      expect(rms(clunk)).toBeLessThan(rms(line.data.slice(0, Math.floor(line.sweep * FS)))); // soft
    }
  });

  it("is shortened at Fast, so it is over before the next line starts", () => {
    for (const seed of SEEDS) {
      const fast = renderLine(FS, seeded(seed), FAST_GAP);
      expect(fast.seconds).toBeLessThan(FAST_GAP);
      expect(fast.strikes.length).toBeGreaterThanOrEqual(3); // still a buzz of strikes
    }
  });
});

/* ---- SKIP TO END --------------------------------------------------------------- */

describe("the SKIP TO END burst", () => {
  const bursts = all((rng) => renderBurst(FS, rng));

  it("is about 600 ms of the same pin strikes", () => {
    for (const burst of bursts) {
      expect(burst.seconds).toBeGreaterThanOrEqual(0.55);
      expect(burst.seconds).toBeLessThanOrEqual(0.65);
      expect(burst.strikes.length).toBeGreaterThanOrEqual(35);
      expect(centre(burst.data)).toBeGreaterThan(2500);
      expect(centre(burst.data)).toBeLessThan(4500);
    }
  });

  it("has no pitched band: nothing stands out like a beep", () => {
    for (const burst of bursts) expect(tonePeak(burst.data)).toBeLessThan(25);
    // a 3.6 kHz tone, as the old burst had, stands far above that
    const beep = new Float32Array(FS * 0.6).map((_, i) => 0.3 * Math.sin((2 * Math.PI * 3600 * i) / FS) + 0.05 * (seeded(i)() - 0.5));
    expect(tonePeak(beep)).toBeGreaterThan(40);
  });
});

/* ---- the tear ------------------------------------------------------------------ */

describe("the tear", () => {
  const tears = all((rng) => renderTear(FS, rng));

  it("lasts 350 to 450 ms", () => {
    for (const tear of tears) {
      expect(tear.seconds).toBeGreaterThanOrEqual(0.35);
      expect(tear.seconds).toBeLessThanOrEqual(0.45);
    }
  });

  it("has its energy mostly between 2 and 7 kHz, and hardly any at the old 500 to 1,500 Hz", () => {
    for (const tear of tears) {
      expect(share(tear.data, 2000, 7000)).toBeGreaterThan(0.6);
      expect(share(tear.data, 500, 1500)).toBeLessThan(0.05);
      expect(centre(tear.data)).toBeGreaterThan(3000);
    }
  });

  it("is ragged: its loudness jumps about from one moment to the next", () => {
    for (const tear of tears) {
      const loud = frames(tear.data, 10);
      const mean = loud.reduce((a, b) => a + b, 0) / loud.length;
      const spread = Math.sqrt(loud.reduce((a, b) => a + (b - mean) ** 2, 0) / loud.length) / mean;
      expect(spread).toBeGreaterThan(0.25);
      const jumps = loud.slice(1).filter((x, i) => Math.abs(db(x) - db(loud[i])) > 3).length;
      expect(jumps).toBeGreaterThanOrEqual(6);
    }
  });

  it("ends abruptly: still loud just before the end, then silent", () => {
    for (const tear of tears) {
      const loud = frames(tear.data, 5);
      const nextToLast = loud[loud.length - 2];
      expect(nextToLast).toBeGreaterThan(0.25 * median(loud));
      expect(Math.abs(tear.data[tear.data.length - 1])).toBeLessThan(0.01);
    }
  });
});

/* ---- the stamp ----------------------------------------------------------------- */

describe("the stamp", () => {
  const stamps = all((rng) => renderStamp(FS, rng));

  it("is a low, dull thud", () => {
    for (const stamp of stamps) {
      expect(centre(stamp.data)).toBeLessThan(300);
      expect(share(stamp.data, 1000, 20000)).toBeLessThan(0.02);
    }
  });

  it("has a very short attack: its swing reaches 70% of the largest within 5 ms", () => {
    // measured on the swing (the largest sample so far), not on 1 ms loudness: a 42 to 75 Hz
    // body rises and falls within each cycle, so short frames follow the wave, not the attack
    for (const stamp of stamps) {
      const largest = peak(stamp.data);
      let reached = -1;
      for (let i = 0; i < stamp.data.length; i++) {
        if (Math.abs(stamp.data[i]) >= 0.7 * largest) {
          reached = i;
          break;
        }
      }
      expect(reached).toBeGreaterThanOrEqual(0);
      expect((reached / FS) * 1000).toBeLessThan(5);
    }
  });

  it("does not ring: it is gone well before it ends", () => {
    for (const stamp of stamps) {
      const loud = frames(stamp.data, 10);
      const strongest = Math.max(...loud);
      expect(loud[loud.length - 1]).toBeLessThan(0.05 * strongest);
      expect(loud.slice(6).every((x) => x < 0.2 * strongest)).toBe(true); // after 60 ms, little is left
    }
  });
});

/* ---- levels ---------------------------------------------------------------------- */

describe("levels", () => {
  const every = SEEDS.flatMap((seed) => [
    ["line", renderLine(FS, seeded(seed), NORMAL_GAP)],
    ["stamp", renderStamp(FS, seeded(seed))],
    ["burst", renderBurst(FS, seeded(seed))],
    ["tear", renderTear(FS, seeded(seed))],
  ] as const);

  it("all four sit within about 6 dB of each other", () => {
    const loudness = every.map(([, r]) => db(rms(r.data)));
    expect(Math.max(...loudness) - Math.min(...loudness)).toBeLessThanOrEqual(6);
  });

  it("the tear is only a little louder than a printed line", () => {
    for (const seed of SEEDS) {
      const difference = db(rms(renderTear(FS, seeded(seed)).data)) - db(rms(renderLine(FS, seeded(seed), NORMAL_GAP).data));
      expect(difference).toBeGreaterThan(0);
      expect(difference).toBeLessThanOrEqual(4);
    }
    expect(LEVELS.tear / LEVELS.line).toBeLessThan(10 ** (4 / 20));
  });

  it("nothing clips: every sound stays below full scale, and the master gain is low", () => {
    for (const [, r] of every) expect(peak(r.data)).toBeLessThanOrEqual(PEAK);
    expect(MASTER_GAIN).toBeLessThanOrEqual(0.3);
    // even a line, its stamp and a tear all at once stay below full scale
    expect(MASTER_GAIN * 3 * PEAK).toBeLessThan(1);
  });
});

/* ---- playing them ---------------------------------------------------------------- */

describe("playing them", () => {
  beforeEach(() => FakeAudioContext.reset());
  const make = () => createSounder(FakeAudioContext as unknown as new () => AudioContext, seeded(5));
  const played = () => FakeAudioContext.log.played;

  it("makes one sound system and nothing plays until asked", () => {
    make();
    expect(FakeAudioContext.created).toBe(1);
    expect(snapshotLog()).toEqual({ sources: 0, oscillators: [], curves: 0 });
  });

  it.each(["line", "stamp", "tear", "burst"] as const)("%s is one single sound, and no oscillator is used", (event) => {
    make().play(event);
    expect(snapshotLog()).toEqual({ sources: 1, oscillators: [], curves: 0 });
    expect(played()[0].data).not.toBeNull();
  });

  it("a line played on its own lasts at least 150 ms", () => {
    make().play("line");
    expect(played()[0].seconds).toBeGreaterThanOrEqual(0.15);
  });

  it("the burst is about 600 ms, and the tear 350 to 450 ms", () => {
    const sounder = make();
    sounder.play("burst");
    sounder.play("tear");
    expect(played()[0].seconds).toBeGreaterThanOrEqual(0.55);
    expect(played()[1].seconds).toBeGreaterThanOrEqual(0.35);
    expect(played()[1].seconds).toBeLessThanOrEqual(0.45);
  });

  it("the thud is timed to land with the stamp", () => {
    const Ctx = class extends FakeAudioContext {
      currentTime = 10;
    };
    createSounder(Ctx as unknown as new () => AudioContext, seeded(1)).play("stamp");
    expect(played()[0].when).toBeGreaterThanOrEqual(10 + STAMP_DELAY);
    expect(played()[0].when).toBeLessThan(10 + STAMP_DELAY + 0.05);
  });

  it("lines that come quickly are shortened, and one still sounding gives way, so they never overlap", () => {
    let clock: FakeAudioContext | null = null;
    const Ctx = class extends FakeAudioContext {
      constructor() {
        super();
        clock = this; // the test moves this context's time on, line by line
      }
    };
    const sounder = createSounder(Ctx as unknown as new () => AudioContext, seeded(2));
    for (let i = 0; i < 6; i++) {
      sounder.play("line");
      clock!.currentTime += FAST_GAP;
    }
    const lines = played();
    for (let i = 1; i < lines.length; i++) {
      expect(lines[i].seconds).toBeLessThan(FAST_GAP); // fitted to the gap after the first
    }
    expect(FakeAudioContext.log.stopped).toBeGreaterThanOrEqual(1); // the long first one gave way
  });

  it("the stamp delay matches the stamp's own animation delay", () => {
    const stamps = readFileSync(join(here, "..", "styles", "stamps.css"), "utf8");
    expect(stamps).toMatch(new RegExp(`stamp-thump 0\\.35s ease-out ${STAMP_DELAY}s`));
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

/* ---- no sound files ---------------------------------------------------------------- */

describe("no sound files and no oscillators", () => {
  const source = readFileSync(join(here, "..", "lib", "sound.ts"), "utf8");

  it("the sounds are worked out from noise, never loaded, and no Web Audio oscillator is used", () => {
    expect(source).not.toMatch(/\.(mp3|wav|ogg|m4a|aac|flac|webm)\b/i);
    expect(source).not.toMatch(/\bfetch\(|new Audio\(|decodeAudioData|<audio|\.src\s*=/);
    expect(source).not.toMatch(/createOscillator/);
    expect(source).toMatch(/createBuffer\(/);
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
