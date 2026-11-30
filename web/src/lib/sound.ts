/*
  The printer's sounds, made in the browser. There are no sound files: each sound
  is worked out here, sample by sample, from random noise (and, for the stamp, a
  low tone), put into a Web Audio buffer and played once.

    line   the print head sweeping: a buzzy run of pin strikes (65 to 85 a second),
           each a few milliseconds of band-passed noise around 2.5 to 4 kHz, with
           small random differences in loudness and spacing, then a soft low clunk
           as the carriage returns
    stamp  a low, dull thud: a very short attack and no ringing
    tear   paper ripping: noise mostly between 2 and 7 kHz, its loudness ragged,
           cut off sharply at the end
    burst  SKIP TO END: the same pin strikes for about 600 ms, as one sound

  All four sit within about 6 dB of each other (the tear a little louder than a
  line), each is kept below full scale, and they play through a low master gain,
  so nothing clips even when a line and its stamp overlap.

  Nothing here decides whether sound is on. App does that, and only the SOUND key
  turns it on.
*/

export type SoundEvent = "line" | "stamp" | "tear" | "burst";

/** Seconds between a line printing and its stamp landing: the delay of stamp-thump in stamps.css. */
export const STAMP_DELAY = 0.4;

/** The gain everything plays through. Low, so even overlapping sounds stay far from clipping. */
export const MASTER_GAIN = 0.3;

/** Seconds between lines at Normal and at Fast speed (useReplay's SPEEDS). */
export const NORMAL_GAP = 0.4;
export const FAST_GAP = 0.1;

/** Loudness each sound is set to (RMS of its samples). The tear is about 2 dB above a line. */
export const LEVELS: Record<SoundEvent, number> = { line: 0.1, stamp: 0.1, burst: 0.1, tear: 0.12 };

/** Highest sample any sound may reach. */
export const PEAK = 0.98;

type AudioCtor = new () => AudioContext;

/** The browser's AudioContext, under either name, or null when there is none. */
export function audioConstructor(): AudioCtor | null {
  const w = globalThis as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export function soundAvailable(): boolean {
  return audioConstructor() !== null;
}

export type Sounder = {
  play: (event: SoundEvent) => void;
  /** Ask the browser to let sound out; call it from inside a key press. */
  resume: () => void;
  close: () => void;
};

/** A moment of the page, as far as sound is concerned. */
export type Moment = {
  /** Which paper is on the printer (roll and filter). A new paper makes no sound. */
  paper: string | null;
  /** How many lines are printed. */
  cursor: number;
  torn: boolean;
};

/**
 * The sounds due between two moments. One line printed: a rattle, and a thump if
 * that line carries a stamp. Several at once (SKIP TO END): one burst and nothing
 * else. The paper tearing: a rip.
 */
export function soundsFor(before: Moment, after: Moment, lines: { kind: string }[]): SoundEvent[] {
  if (before.paper !== after.paper) return [];
  const events: SoundEvent[] = [];
  const printed = after.cursor - before.cursor;
  if (printed === 1) {
    events.push("line");
    if (lines[after.cursor - 1]?.kind === "verdict") events.push("stamp");
  } else if (printed > 1) {
    events.push("burst");
  }
  if (after.torn && !before.torn) events.push("tear");
  return events;
}

/* ---- working out the samples ----------------------------------------------- */

/** A small seeded random number generator (mulberry32), so a test can hear the same line twice. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (rng: () => number, low: number, high: number) => low + (high - low) * rng();

export type FilterType = "lowpass" | "highpass" | "bandpass";

/**
 * A second-order filter (the usual "biquad" recipes), run over `data` in place.
 * The band-pass has a peak gain of 1 at `frequency`.
 */
export function filter(data: Float32Array, type: FilterType, frequency: number, q: number, sampleRate: number): Float32Array {
  const w = (2 * Math.PI * Math.min(frequency, sampleRate * 0.45)) / sampleRate;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  let b0: number, b1: number, b2: number;
  if (type === "lowpass") {
    b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = (1 - cos) / 2;
  } else if (type === "highpass") {
    b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = (1 + cos) / 2;
  } else {
    b0 = alpha; b1 = 0; b2 = -alpha;
  }
  const a0 = 1 + alpha, a1 = -2 * cos, a2 = 1 - alpha;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    data[i] = y;
  }
  return data;
}

export function rms(data: Float32Array, from = 0, to = data.length): number {
  let sum = 0;
  for (let i = from; i < to; i++) sum += data[i] * data[i];
  return Math.sqrt(sum / Math.max(1, to - from));
}

function peakOf(data: Float32Array): number {
  let peak = 0;
  for (const x of data) peak = Math.max(peak, Math.abs(x));
  return peak;
}

/** Set the loudness to `level`, then make sure no sample goes past PEAK. */
function level(data: Float32Array, target: number): Float32Array {
  const now = rms(data);
  if (now > 0) {
    let scale = target / now;
    const peak = peakOf(data) * scale;
    if (peak > PEAK) scale *= PEAK / peak;
    for (let i = 0; i < data.length; i++) data[i] *= scale;
  }
  return data;
}

function noise(length: number, rng: () => number): Float32Array {
  const data = new Float32Array(length);
  for (let i = 0; i < length; i++) data[i] = rng() * 2 - 1;
  return data;
}

/**
 * One pin striking the paper, added into `out` at sample `at`: a few milliseconds of
 * noise, band-passed around its own centre between 2.5 and 4 kHz, sharp in and quick out.
 */
function strike(out: Float32Array, at: number, loudness: number, sampleRate: number, rng: () => number): void {
  const length = Math.floor(sampleRate * between(rng, 0.003, 0.005));
  const centre = between(rng, 2500, 4000);
  // two band-passes in a row keep the strike's energy around its centre
  const piece = filter(filter(noise(length, rng), "bandpass", centre, 1.1, sampleRate), "bandpass", centre, 1.1, sampleRate);
  const attack = Math.max(1, Math.floor(sampleRate * 0.0003));
  const decay = length / 2.5;
  for (let i = 0; i < length && at + i < out.length; i++) {
    const shape = i < attack ? i / attack : Math.exp(-(i - attack) / decay);
    out[at + i] += piece[i] * shape * loudness;
  }
}

/** When each pin strikes in a sweep of `seconds`: `rate` a second, each gap off by up to 20%. */
export function strikeTimes(seconds: number, rate: number, rng: () => number): number[] {
  const times: number[] = [];
  const gap = 1 / rate;
  for (let t = between(rng, 0, gap * 0.3); t < seconds - 0.004; t += gap * between(rng, 0.8, 1.2)) times.push(t);
  return times;
}

function strikeRun(out: Float32Array, times: number[], sampleRate: number, rng: () => number): void {
  for (const t of times) strike(out, Math.floor(t * sampleRate), between(rng, 0.75, 1), sampleRate, rng);
  // a little saturation, like pins hitting ribbon and paper: buzzier, and less spiky
  const peak = peakOf(out) || 1;
  const drive = 2.2;
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh((drive * out[i]) / peak) / Math.tanh(drive);
}

/** A sound worked out: its samples, its length, and when its pins strike (the sweep part, if any). */
export type Rendered = { data: Float32Array; seconds: number; strikes: number[]; sweep: number };

/**
 * A printed line, 185 to 245 ms in all: the head sweeps (strikes at 65 to 85 a second),
 * then the carriage returns with a soft low clunk. `room` is the time until the next
 * line; the whole sound takes at most 80% of it, so lines never overlap, even at Fast.
 */
export function renderLine(sampleRate: number, rng: () => number, room = NORMAL_GAP): Rendered {
  const clunkWanted = 0.04;
  const sweepWanted = between(rng, 0.145, 0.205); // with the clunk, 185 to 245 ms
  const total = Math.min(sweepWanted + clunkWanted, room * 0.8);
  const clunk = Math.min(clunkWanted, total * 0.3);
  const sweep = total - clunk;
  const data = new Float32Array(Math.ceil(total * sampleRate));
  const strikes = strikeTimes(sweep, between(rng, 65, 85), rng);
  strikeRun(data, strikes, sampleRate, rng);

  // the carriage return: low, soft, short
  const start = Math.floor(sweep * sampleRate);
  const length = data.length - start;
  const body = filter(filter(noise(length, rng), "lowpass", 220, 0.5, sampleRate), "lowpass", 220, 0.5, sampleRate);
  const bodyLevel = rms(body) || 1;
  for (let i = 0; i < length; i++) {
    const shape = Math.min(1, i / (sampleRate * 0.002)) * Math.exp(-i / (sampleRate * 0.012));
    data[start + i] += (body[i] / bodyLevel) * 0.12 * shape;
  }
  return { data: level(data, LEVELS.line), seconds: total, strikes, sweep };
}

/** SKIP TO END: about 600 ms of the same pin strikes, as one sound that fades at the end. */
export function renderBurst(sampleRate: number, rng: () => number): Rendered {
  const seconds = 0.6;
  const data = new Float32Array(Math.ceil(seconds * sampleRate));
  const strikes = strikeTimes(seconds, between(rng, 75, 90), rng);
  strikeRun(data, strikes, sampleRate, rng);
  const fade = Math.floor(sampleRate * 0.12);
  for (let i = 0; i < fade; i++) data[data.length - 1 - i] *= i / fade;
  return { data: level(data, LEVELS.burst), seconds, strikes, sweep: seconds };
}

/**
 * Paper ripping: 350 to 450 ms of noise kept mostly between 2 and 7 kHz, its loudness
 * jumping about in short ragged pieces as the fibres part, and cut off sharply.
 */
export function renderTear(sampleRate: number, rng: () => number): Rendered {
  const seconds = between(rng, 0.36, 0.44);
  const length = Math.ceil(seconds * sampleRate);
  let data = noise(length, rng);
  data = filter(filter(data, "highpass", 2000, 0.707, sampleRate), "highpass", 2000, 0.707, sampleRate);
  data = filter(data, "lowpass", 7000, 0.707, sampleRate);

  const shape = new Float32Array(length);
  let i = 0;
  while (i < length) {
    const piece = Math.floor(sampleRate * between(rng, 0.004, 0.016));
    const gives = rng() < 0.25 ? between(rng, 0.03, 0.12) : between(rng, 0.35, 1); // now and then it catches
    const rising = 0.7 + 0.3 * (i / length); // the paper gives way a little more as it goes
    for (let k = 0; k < piece && i < length; k++, i++) shape[i] = gives * rising;
  }
  // the last piece always comes away loudly, so the rip stops short rather than fading
  const last = Math.floor(sampleRate * 0.025);
  const finalLevel = between(rng, 0.75, 1);
  for (let k = Math.max(0, length - last); k < length; k++) shape[k] = finalLevel;
  // smooth each step over 1 ms so the pieces crackle rather than click
  const smooth = Math.max(1, Math.floor(sampleRate * 0.001));
  let held = shape[0];
  for (let k = 0; k < length; k++) {
    held += (shape[k] - held) / smooth;
    data[k] *= held;
  }
  // and it ends at once: the last piece comes away
  const cut = Math.floor(sampleRate * 0.0015);
  for (let k = 0; k < cut; k++) data[length - 1 - k] *= k / cut;
  return { data: level(data, LEVELS.tear), seconds, strikes: [], sweep: 0 };
}

/** The stamp landing: a low, dull thud, in at once and out quickly, with nothing left ringing. */
export function renderStamp(sampleRate: number, rng: () => number): Rendered {
  const seconds = 0.14;
  const length = Math.ceil(seconds * sampleRate);
  const thud = filter(filter(noise(length, rng), "lowpass", 160, 0.5, sampleRate), "lowpass", 160, 0.5, sampleRate);
  const thudLevel = peakOf(thud) || 1;
  const attack = sampleRate * 0.0015;
  const data = new Float32Array(length);
  let phase = Math.PI / 2; // the body starts at its peak: the thud hits at once
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const shape = Math.min(1, i / attack) * Math.exp(-t / 0.018);
    const pitch = 42 + 33 * Math.exp(-t / 0.03); // the body sinks from 75 to 42 Hz and dies away
    phase += (2 * Math.PI * pitch) / sampleRate;
    const grit = Math.min(1, i / attack) * Math.exp(-t / 0.012); // the dull noise dies first
    data[i] = shape * 0.75 * Math.sin(phase) + grit * 0.25 * (thud[i] / thudLevel);
  }
  return { data: level(data, LEVELS.stamp), seconds, strikes: [], sweep: 0 };
}

/* ---- playing them -------------------------------------------------------- */

/** Make the sounds with `Ctx` (the browser's AudioContext, or a stand-in in tests). */
export function createSounder(Ctx: AudioCtor, rng: () => number = Math.random): Sounder {
  const ctx = new Ctx();
  const master = ctx.createGain();
  master.gain.setValueAtTime(MASTER_GAIN, ctx.currentTime);
  master.connect(ctx.destination);
  let closed = false;
  let lastLine = -Infinity;
  let sounding: { gain: GainNode; source: AudioBufferSourceNode; ends: number } | null = null;

  function play(rendered: Rendered, at: number) {
    const buffer = ctx.createBuffer(1, rendered.data.length, ctx.sampleRate);
    buffer.getChannelData(0).set(rendered.data);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(1, at);
    source.connect(gain);
    gain.connect(master);
    source.start(at);
    return { gain, source, ends: at + rendered.seconds };
  }

  return {
    play(event) {
      if (closed) return;
      const now = ctx.currentTime + 0.005;
      const seed = Math.floor(rng() * 4294967296);
      const random = seeded(seed);
      if (event === "line") {
        // fit the line into the time since the last one (Normal 400 ms, Fast 100 ms)
        const gap = now - lastLine;
        const room = gap > 1.5 ? NORMAL_GAP : Math.min(NORMAL_GAP, Math.max(0.08, gap));
        lastLine = now;
        if (sounding && sounding.ends > now) {
          // a line still sounding gives way at once, with a 3 ms fade so it does not click
          sounding.gain.gain.setTargetAtTime(0, now, 0.001);
          sounding.source.stop(now + 0.006);
        }
        sounding = play(renderLine(ctx.sampleRate, random, room), now);
      } else if (event === "stamp") {
        play(renderStamp(ctx.sampleRate, random), now + STAMP_DELAY);
      } else if (event === "tear") {
        play(renderTear(ctx.sampleRate, random), now);
      } else {
        play(renderBurst(ctx.sampleRate, random), now);
      }
    },
    resume() {
      if (!closed && ctx.state === "suspended") void ctx.resume();
    },
    close() {
      if (closed) return;
      closed = true;
      void ctx.close();
    },
  };
}
