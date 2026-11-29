/*
  The printer's sounds, made in the browser with the Web Audio API. There are no
  sound files: every sound is built from generated noise and an oscillator.

    line   a short dot-matrix rattle: seven tiny ticks, the print head's pins
    stamp  a thump, timed to land with the stamp's animation
    tear   a rip: noise swept upwards with a jagged loudness
    burst  one short rattle for SKIP TO END, instead of one per line

  Nothing here decides whether sound is on. App does that, and only the SOUND key
  turns it on.
*/

export type SoundEvent = "line" | "stamp" | "tear" | "burst";

/** Seconds between a line printing and its stamp landing: the delay of stamp-thump in stamps.css. */
export const STAMP_DELAY = 0.4;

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

/* ---- the sounds ------------------------------------------------------------ */

function noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function envelope(param: AudioParam, at: number, peak: number, attack: number, decay: number): void {
  param.setValueAtTime(0.0001, at);
  param.linearRampToValueAtTime(peak, at + attack);
  param.exponentialRampToValueAtTime(0.0001, at + attack + decay);
}

function noise(ctx: AudioContext, buffer: AudioBuffer, out: AudioNode, at: number, seconds: number,
  filter: { type: BiquadFilterType; frequency: number; q: number }): { gain: GainNode; filter: BiquadFilterNode } {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const band = ctx.createBiquadFilter();
  band.type = filter.type;
  band.frequency.setValueAtTime(filter.frequency, at);
  band.Q.setValueAtTime(filter.q, at);
  const gain = ctx.createGain();
  source.connect(band);
  band.connect(gain);
  gain.connect(out);
  const offset = Math.random() * Math.max(0, buffer.duration - seconds);
  source.start(at, offset, seconds);
  source.stop(at + seconds + 0.02);
  return { gain, filter: band };
}

function rattle(ctx: AudioContext, buffer: AudioBuffer, out: AudioNode, at: number): void {
  for (let pin = 0; pin < 7; pin++) {
    const t = at + pin * 0.012;
    const { gain } = noise(ctx, buffer, out, t, 0.008, { type: "bandpass", frequency: 2600 + pin * 150, q: 6 });
    envelope(gain.gain, t, 0.5, 0.001, 0.006);
  }
}

function thump(ctx: AudioContext, buffer: AudioBuffer, out: AudioNode, at: number): void {
  const body = ctx.createOscillator();
  body.type = "sine";
  body.frequency.setValueAtTime(140, at);
  body.frequency.exponentialRampToValueAtTime(55, at + 0.12);
  const gain = ctx.createGain();
  envelope(gain.gain, at, 0.9, 0.004, 0.18);
  body.connect(gain);
  gain.connect(out);
  body.start(at);
  body.stop(at + 0.25);
  const { gain: smack } = noise(ctx, buffer, out, at, 0.04, { type: "lowpass", frequency: 900, q: 0.7 });
  envelope(smack.gain, at, 0.4, 0.002, 0.035);
}

function rip(ctx: AudioContext, buffer: AudioBuffer, out: AudioNode, at: number): void {
  const length = 0.45;
  const { gain, filter } = noise(ctx, buffer, out, at, length, { type: "bandpass", frequency: 600, q: 1.2 });
  filter.frequency.exponentialRampToValueAtTime(3500, at + length);
  // paper gives way unevenly: the loudness jumps about as the fibres part
  const curve = new Float32Array(24);
  for (let i = 0; i < curve.length; i++) {
    const fade = 1 - i / curve.length;
    curve[i] = Math.max(0.0001, fade * (0.35 + Math.random() * 0.65));
  }
  gain.gain.setValueCurveAtTime(curve, at, length);
}

function burst(ctx: AudioContext, buffer: AudioBuffer, out: AudioNode, at: number): void {
  const length = 0.25;
  const { gain } = noise(ctx, buffer, out, at, length, { type: "bandpass", frequency: 3000, q: 4 });
  gain.gain.setValueAtTime(0.0001, at);
  // a 60 Hz square wave opens and shuts the sound: one quick run of the head
  const chopper = ctx.createOscillator();
  chopper.type = "square";
  chopper.frequency.setValueAtTime(60, at);
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0.25, at);
  depth.gain.exponentialRampToValueAtTime(0.0001, at + length);
  chopper.connect(depth);
  depth.connect(gain.gain);
  chopper.start(at);
  chopper.stop(at + length + 0.02);
}

/** Make the sounds with `Ctx` (the browser's AudioContext, or a stand-in in tests). */
export function createSounder(Ctx: AudioCtor): Sounder {
  const ctx = new Ctx();
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.35, ctx.currentTime);
  master.connect(ctx.destination);
  const buffer = noiseBuffer(ctx, 0.5);
  let closed = false;
  return {
    play(event) {
      if (closed) return;
      const now = ctx.currentTime + 0.005;
      if (event === "line") rattle(ctx, buffer, master, now);
      else if (event === "stamp") thump(ctx, buffer, master, now + STAMP_DELAY);
      else if (event === "tear") rip(ctx, buffer, master, now);
      else burst(ctx, buffer, master, now);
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
