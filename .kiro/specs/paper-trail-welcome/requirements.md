# Requirements - Paper Trail Welcome
## Scope
Three visitors new to the page reviewed it. Fix what they found, on the web page,
in `web/index.html` and in the README's opening lines. No change to sound code,
the verifier or the hooks.
Rules that still hold: the printer, the full catch and the CONTRADICTED stamp stay
in view at laptop size, and `layoutBudget.test.tsx` passes (its limits may follow
the new header order and the legend's new place, not grow); the phone-width test
passes; plain words on screen; UTF-8 without a byte-order mark, LF line endings;
new text does not use "tamper-proof", "guarantee", "first" or "only".
---
## R1 - Say it is a real tool
**Acceptance criteria**
- AC1.1: Directly under the header text, one compact line: "A working tool for
  Kiro. Install: pip install . then python -m papertrail init your-project",
  followed by a "View on GitHub" link to the repository address setting
  (`VITE_REPO_URL`). With no address set, the link is not shown.
- AC1.2: The "View on GitHub" link at the bottom of the page stays.
## R2 - Header order and room
**Acceptance criteria**
- AC2.1: The header reads: the headline "Did the agent do what it said?", then the
  Git sentence, then the line-printer sentence.
- AC2.2: The header has a little space from the top of the page, and is no taller
  than before, measured at 1366 px wide; line spacing is shortened where needed.
## R3 - A printout that starts mid-record
**Acceptance criteria**
- AC3.1: Line numbers stay the record's numbers.
- AC3.2: At the top of each roll, before its first line, one small grey line says
  "This roll is lines N to M of the record.", with the roll's real first and last
  line numbers. It is not a printed line of the record: the replay does not count
  it and it carries no number.
## R4 - Roll cards
**Acceptance criteria**
- AC4.1: A roll card names its session "Session A", "Session B" and so on, lettered
  in the order the sessions appear in the record; the turn text and date stay.
- AC4.2: The stamp on a roll card is sharp (no blur filter, no blending, no tilt)
  and has stronger contrast, at its current size. Stamps on the paper do not change.
## R5 - Picking a roll
**Acceptance criteria**
- AC5.1: When a visitor picks a different roll, it starts printing by itself after
  a short pause, as the opening roll does. A key press or click before then
  cancels it.
- AC5.2: Not in LIVE mode, not when the visitor prefers reduced motion, and not
  while the tour runs: the tour keeps control of its own steps.
## R6 - Stamp legend
**Acceptance criteria**
- AC6.1: "What the stamps mean" sits above the list of rolls as a small line with
  a small arrow, closed by default, that the visitor can open.
- AC6.2: Inside, every row has the stamp on the left and its text on the right.
## R7 - Link previews and readers without scripts
**Acceptance criteria**
- AC7.1: `web/index.html` has a meta description, Open Graph tags and Twitter card
  tags, with the title "Paper Trail: Did the agent do what it said?" and the
  description "Checks an AI coding agent's own report against the files on disk,
  and prints the verdict on a dot-matrix audit roll. Built with Kiro."
- AC7.2: The preview image `web/public/preview.png` is 1200 by 630, drawn by a
  script in the repository from the page's own look: dark background, the
  headline, a strip of green-bar paper with a CONTRADICTED stamp.
- AC7.3: The page and image addresses in the tags are absolute, built from the
  Pages address at build time.
- AC7.4: A `noscript` block holds the headline, the two sentences, the install
  line and the GitHub link.
## R8 - README
**Acceptance criteria**
- AC8.1: "Live demo: https://balam-10.github.io/paper-trail/" next to the Tests
  badge. The video line stays as it is.
## R9 - Checks
**Acceptance criteria**
- AC9.1: Tests for each item. `python -m pytest tests/ -q`, `python
  sample/run_cases.py`, and in `web/` `npx vitest run` and `npm run build` pass.
