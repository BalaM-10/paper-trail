# Requirements - Paper Trail Showtime

## Scope
A first-time visitor should see the printer work without reading anything first
(R1), be walked through the four things Paper Trail is for (R2), and, if they
want, hear it (R3).

Rules that still hold: plain words on screen and none of the words the page must
not use (hash, chain, ledger, entry, seq, jsonl, sha256, canonical, hex);
everything keyboard operable; no sideways scroll at 375 px (the phone-width test
still passes with the new keys); every file written as UTF-8 without a
byte-order mark; no check starts a server or runs `python -m papertrail archive`.

---

## R1 - The demo starts by itself

**Acceptance criteria**
- AC1.1: When the page shows the static demo (not LIVE, not "How this was
  built") and nobody has pressed a key or clicked for 1.5 seconds after the demo
  appears, the pre-selected CONTRADICTED roll starts printing at Normal speed, as
  if PLAY had been pressed.
- AC1.2: A key press or a click (anywhere on the page) before then cancels it for
  good. It starts at most once per visit.
- AC1.3: It never starts when the visitor's system asks for reduced motion, and
  never in LIVE mode (the local server is answering).
- AC1.4: It never starts once the visitor has picked a roll, or while the tour
  is running.
- AC1.5: While it is waiting, the ghost clerk says it will start by itself and
  that PLAY starts it now. When it cannot start (reduced motion, cancelled), the
  clerk says what it said before.

## R2 - Guided tour

**Acceptance criteria**
- AC2.1: The printer has a TOUR key. It is a real button with `aria-pressed`
  (down while the tour runs). It is available on the static demo, and disabled in
  LIVE mode and on "How this was built", where the demo's rolls are not shown.
- AC2.2: The ghost clerk leads four stops, each with a stop number ("Stop 1 of
  4"), one or two plain sentences, a NEXT button and an END TOUR button:
  - (a) the agent is caught leaving out a deleted file: the CONTRADICTED roll is
    selected and printed to the end, so the red circle shows;
  - (b) the tour presses TAMPER and the paper tears; leaving this stop (NEXT or
    END TOUR) presses RESTORE;
  - (c) the two-turn roll whose second turn has a person's change kept apart is
    selected and printed to the end;
  - (d) the roll where the recording setup changed is selected and printed to
    the end.
- AC2.3: The tour selects the roll and presses the keys itself (SKIP TO END,
  TAMPER, RESTORE). It turns EXCEPTIONS ONLY off when it starts. NEXT on the last
  stop ends the tour.
- AC2.4: The visitor can leave at any stop: END TOUR, the Escape key, or the TOUR
  key again. Leaving never leaves the paper torn by the tour.
- AC2.5: Keyboard: when the tour starts, and at each stop, focus moves to NEXT;
  when it ends, focus goes back to the TOUR key. Screen readers: each stop's
  number and sentences are in a polite live region and the stop has the name
  "Tour".
- AC2.6: At 375 px the tour bubble and its buttons fit, with no sideways scroll.

## R3 - Sound

**Acceptance criteria**
- AC3.1: Three sounds, made in the browser with the Web Audio API and no audio
  files: a short dot-matrix rattle for each printed line, a thump when a stamp
  lands (a line with a verdict, timed with the stamp), and a rip when the paper
  tears.
- AC3.2: SKIP TO END plays one short burst instead of a rattle per line, and no
  thumps.
- AC3.3: Sound is off until the visitor presses the SOUND key (`aria-pressed`).
  Nothing turns it on by itself: not the self-start, not the tour, not reduced
  motion. With reduced motion it stays off unless the visitor turns it on, and
  then it plays.
- AC3.4: The browser's sound system is only started when the visitor turns sound
  on (a press counts as permission to play sound). A browser without Web Audio
  shows the SOUND key disabled, with a plain reason.
- AC3.5: Turning sound off stops further sounds at once.

## R4 - Checks

**Acceptance criteria**
- AC4.1: Tests for R1, R2 and R3. The phone-width test renders the page with all
  twelve keys and still passes.
- AC4.2: `python -m pytest tests/ -q`, `npx vitest run` and `npm run build` (in
  `web/`) pass.
