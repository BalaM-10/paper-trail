/*
  A stand-in for the browser's AudioContext that makes no sound and writes down what
  was built: how many noise sources and oscillators were started, of which kind, and
  whether a loudness curve was used. Loading or decoding a sound file throws, so a
  test fails if the page ever tries to.
*/

type Played = { when: number; seconds: number; data: Float32Array | null };
type Log = { sources: number; oscillators: string[]; curves: number; resumed: number; closed: number; played: Played[]; stopped: number };

function param() {
  return {
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime() {},
    setValueCurveAtTime(this: unknown) {
      FakeAudioContext.log.curves += 1;
    },
  };
}

function node() {
  return { connect() {}, disconnect() {} };
}

export class FakeAudioContext {
  static created = 0;
  static log: Log = { sources: 0, oscillators: [], curves: 0, resumed: 0, closed: 0, played: [], stopped: 0 };

  static reset(): void {
    FakeAudioContext.created = 0;
    FakeAudioContext.log = { sources: 0, oscillators: [], curves: 0, resumed: 0, closed: 0, played: [], stopped: 0 };
  }

  currentTime = 0;
  sampleRate = 8000;
  state: "suspended" | "running" | "closed" = "suspended";
  destination = node();

  constructor() {
    FakeAudioContext.created += 1;
  }

  createGain() {
    return { ...node(), gain: param() };
  }

  createBiquadFilter() {
    return { ...node(), type: "lowpass", frequency: param(), Q: param() };
  }

  createBuffer(_channels: number, length: number, sampleRate: number) {
    const data = new Float32Array(length);
    return { duration: length / sampleRate, length, getChannelData: () => data };
  }

  createBufferSource() {
    const source = {
      ...node(),
      buffer: null as null | { duration: number; getChannelData: () => Float32Array },
      start(when = 0) {
        FakeAudioContext.log.sources += 1;
        FakeAudioContext.log.played.push({
          when,
          seconds: source.buffer?.duration ?? 0,
          data: source.buffer ? source.buffer.getChannelData() : null,
        });
      },
      stop() {
        FakeAudioContext.log.stopped += 1;
      },
    };
    return source;
  }

  createOscillator() {
    const osc = {
      ...node(),
      type: "sine",
      frequency: param(),
      start() {
        FakeAudioContext.log.oscillators.push(osc.type);
      },
      stop() {},
    };
    return osc;
  }

  resume() {
    this.state = "running";
    FakeAudioContext.log.resumed += 1;
    return Promise.resolve();
  }

  close() {
    this.state = "closed";
    FakeAudioContext.log.closed += 1;
    return Promise.resolve();
  }

  decodeAudioData(): never {
    throw new Error("the page must not load sound files");
  }
}

/** What the log says now, to compare before and after an action. */
export function snapshotLog() {
  const log = FakeAudioContext.log;
  return { sources: log.sources, oscillators: [...log.oscillators], curves: log.curves };
}

/** Put the stand-in where the page looks for Web Audio. Returns a function that takes it away. */
export function installFakeAudio(): () => void {
  FakeAudioContext.reset();
  const g = globalThis as unknown as Record<string, unknown>;
  const before = g.AudioContext;
  g.AudioContext = FakeAudioContext;
  return () => {
    if (before === undefined) delete g.AudioContext;
    else g.AudioContext = before;
  };
}
