# Design - Paper Trail Showtime

All three parts live in `web/`. Nothing changes in the Python package or the record.

## R1 - Self-start

`hooks/useReducedMotion.ts` reads `matchMedia("(prefers-reduced-motion: reduce)")`
and follows its changes. A browser without `matchMedia` (and jsdom) counts as no
preference.

`hooks/useAutoStart.ts`: `useAutoStart(ready, start, ms = 1500)` returns
`pending`. From its first render it listens, in the capture phase on `window`,
for `keydown`, `pointerdown` and `click`; the first one cancels for good. When
`ready` becomes true it arms one timer; when that fires, still uncancelled and
still ready, it calls `start` once. `pending` is true while armed and not yet
fired or cancelled.

`App` passes `ready = source === "demo" && view === "demo" && picked === null &&
tour is off && replay is idle && lines.length > 0 && !reducedMotion`. `start`
presses Normal and PLAY (`replay.setSpeed(SPEEDS.normal)`, `replay.play()`).
Waiting for "idle" and a roll with lines means the timer starts when the demo is
on the page, not while it is loading.

The clerk (`ghostFor`) gains `autoStart: boolean`. With `preloaded` and
`autoStart` it says "I've pre-loaded the interesting session. It starts by itself
in a moment, or press PLAY." Otherwise it keeps its old words.

## R2 - Tour

`lib/tour.ts` holds the four stops as data: `id` (`caught`, `tamper`, `between`,
`setup`), the clerk's face and the sentences. `tourRolls(rolls)` finds each
stop's roll by what it holds, not by its name:
- `caught` and `tamper`: the first CONTRADICTED roll with a change the agent never
  mentioned;
- `between`: the first roll with a between-turns line;
- `setup`: the first roll with a setup line (`rollSetupChanged`).
A stop whose roll is missing is left out.

`App` keeps `tourStop: number | null`.
- Start (TOUR key): EXCEPTIONS ONLY off, picked line cleared, `tourStop = 0`.
- Entering a stop selects its roll (`setPicked`). An effect that runs after the
  replay has been reset for that roll presses SKIP TO END once for the stop (a
  ref remembers which stop was done), and, at `tamper`, presses TAMPER (the
  default line: the roll's cleanup command).
- NEXT: if the stop being left is `tamper`, press RESTORE; then go to the next
  stop, or end after the last.
- END TOUR, Escape, or TOUR again: press RESTORE if leaving `tamper` with the paper
  torn, then `tourStop = null` and focus the TOUR key.
- Focus: an effect focuses NEXT whenever `tourStop` changes to a stop.

`GhostClerk` takes an optional `tour` prop. When present, the bubble becomes a
`div` with `role="group"` and the name "Tour", holding "Stop n of N" and the
sentences in an `aria-live="polite"` paragraph, then the NEXT and END TOUR
buttons. Its face is the stop's. The bubble is still the first child of the
clerk, as before. On phones the bubble already takes the full width; the buttons
wrap.

The TOUR key is a `Key` with `pressed` and a ref (`keyRef`), so focus can come back to it.

## R3 - Sound

`lib/sound.ts`:
- `soundAvailable()` / `audioConstructor()`: `window.AudioContext ??
  window.webkitAudioContext`.
- `createSounder(Ctx)` makes one context, one master gain (0.35) and one noise
  buffer of half a second (random samples, made once). `play(event)`:
  - `line`: seven 8 ms ticks of band-passed noise (around 3 kHz), 12 ms apart:
    the print head's pins.
  - `stamp`: a sine falling from 140 Hz to 55 Hz with a fast decay, plus a short
    low-passed noise, scheduled `STAMP_DELAY` (0.4 s, the stamp's animation delay
    in `stamps.css`) after now.
  - `tear`: 0.45 s of noise through a band-pass that sweeps from 600 Hz to
    3.5 kHz, its loudness a jagged curve.
  - `burst`: one 0.25 s noise source through a band-pass, chopped by a 60 Hz
    square wave: a single short rattle.
  `close()` closes the context.
- `soundsFor(before, after, lines)` is a pure function from two moments of the
  page to the sounds due: one line printed gives `line` (and `stamp` if that line
  has a verdict); more than one at once (SKIP TO END) gives `burst`; the paper
  tearing gives `tear`. A new roll or filter (a new paper) gives nothing.

`hooks/usePrinterSounds.ts` keeps the last moment in a ref and, when sound is on,
plays what `soundsFor` returns.

`App` keeps `soundOn` (always false at first, never set by anything but the SOUND
key). The first press creates the sounder, inside the click, so the browser
allows it, and resumes the context. The SOUND key is a `Key` with `pressed`;
without Web Audio it is disabled and its name says the browser cannot play sound.
Both keys sit in `components/ShowKeys.tsx`, a group named "Sound and tour".

Tests use `__tests__/fakeAudio.ts`, a recording stand-in for `AudioContext`.

## The keys

The printer now has twelve keys: PLAY, FEED, SKIP TO END, SLOW, NORMAL, FAST,
TAMPER, RESTORE, EXCEPTIONS ONLY, SOUND, TOUR, TEAR OFF REPORT. The phone-width
test and the key-count test list all twelve.

## Tests

| Area | File |
|---|---|
| Self-start: timer, cancel by key and click, reduced motion, LIVE, build view | `autoStart.test.tsx` |
| Tour: four stops, keys pressed, focus, Escape, live region, restore | `tour.test.tsx` |
| Sound: events, burst, Web Audio only, off by default, reduced motion | `sound.test.ts`, `soundKey.test.tsx` |
| Clerk's words while waiting and on the tour | `GhostClerk.test.tsx` |
| Twelve keys at 375 px | `phoneWidth.test.tsx`, `a11y.test.tsx` |
