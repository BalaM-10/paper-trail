# Design - Paper Trail Welcome
## R1, R2 - The header
- `Header.tsx` takes `repoUrl`: the headline (h1), the Git sentence, the printer
  sentence, then `.page-header__tool`: the install words with the two commands in
  `code`, and a "View on GitHub" link when `isRepoUrl(repoUrl)` (shared with
  `Footer.tsx`). The footer keeps its link.
- The small "PAPER TRAIL" label above the headline goes: the headline comes first,
  the Git sentence names the product, and the printer's lid carries the name. That
  line's height pays for the tool line.
- Room: `.app` starts 1.1rem from the top (0.9rem on a phone). The h1 line height is
  1.1 and the ledes' 1.25. The tool line is 0.75rem. On a phone the headline is
  1.15rem, so it takes one line.
- The tool line is the lowest line of the header. From 1300 px the clerk's speech
  bubble sits 2.5rem above his feet instead of 1.8rem, so the tool line runs under
  the bubble on one line, the full width of the header.
- Measured with the demo printed, in headless Edge (before, after):
  - 1366 x 640: header 152 px tall, 148 px; header bottom 162, 166; sixth line ends
    at 637, 629; the CONTRADICTED stamp ends at 743, 736; the tour's speech bubble
    starts 10 px below the top of the page.
  - 375 x 667: header 238 px tall, 234 px; first key at 967, 997 (within the first
    screen and a half, 1000 px).
## R3 - The line range
`rolls.rollRangeText(entries)`. `PaperRoll` takes `range`; the whole or upper piece
prints it as `p.roll-range` in place of the top perforation (0.7rem text, 12px line,
in `--range-ink`, #4a4a4a: 8.2:1 on the paper, 7.3:1 on the green bars). It is not
in the list of printed lines, so the replay, the line numbers and EXCEPTIONS ONLY are
untouched.
- Fix: the paper starts 6px under the printer and the slot hangs below it, so the
  line first sat half under the printer. It now starts 11px down the paper: 5px
  below the printer's edge and 3px below the slot, at every width, and on the upper
  piece when the paper is torn (the roll's top; the lower piece never had it). Its
  line went from 16px to 12px, so the paper's lines moved down 7px.
- Measured, 1366 x 640: printer ends at 360, the range line spans 365 to 377, the
  sixth line ends at 636 and the CONTRADICTED stamp at 743 (as before this spec:
  637 and 743). 375 x 667: printer ends at 1339, the line spans 1344 to 1356.
- `layoutBudget.test.tsx` reads `.paper-roll`'s top margin, `.printer__slot`'s bottom
  and `.roll-range`'s top margin, wide and on a phone, and fails if the line's top is
  less than 3px below the printer's edge or above the slot.
## R4 - Roll cards
`rolls.sessionLetter(i)` (A to Z, then AA) and `rolls.sessionNames(rolls)`, lettered
by the order sessions appear in the record. `SessionList` passes `sessionName` to
`SessionSpool`. The card's stamp (`.spool .stamp`): no filter, no blending, full
opacity, no tilt, a 3px double rule, and darker inks (contrast with the paper 7:1 or
more). `stamps.css` is unchanged, so the paper's stamps keep their look.
## R5 - Picking a roll
`hooks/usePickAutoStart(pick, ready, start)`: `pick` counts the visitor's picks of a
different roll (`selectRoll`; the tour moves with `setPicked` and does not count).
For each pick it waits `AUTO_START_MS`, once `ready`; a key press, pointer press or
click after the pick cancels it. `ready` needs: not LIVE, no tour, the replay idle,
lines to print, no reduced motion. Then it plays at Normal speed. The clerk says
"This roll starts by itself in a moment, or press PLAY." while it waits.
## R6 - Stamp legend
`StampLegend` is `details.stamp-legend` with `summary.stamp-legend__toggle` (a ▸ that
turns ▾ when open) and the paper card `ul.stamp-legend__list`. Each row is a grid,
`8.5rem` for the stamp and the rest for the words. It is the first thing in
`.stage__side`, so it sits above the record switch and the rolls; on narrow screens
the grid areas are head, legend, rolls, main, foot.
## R7 - index.html
- `src/lib/siteMeta.ts`: the title, the description, `siteUrl()`, `fillIndexHtml()`.
  `vite.config.ts` runs `fillIndexHtml` in `transformIndexHtml`: `%SITE_URL%` becomes
  `VITE_SITE_URL` (absolute, ending in "/"; the Pages address when not set) and
  `%REPO_LINK%` a link to `VITE_REPO_URL`, or nothing.
- `pages.yml` sets `VITE_SITE_URL` to `https://<owner>.github.io/<repository>/` in a
  shell step (no new action, so every action still runs on Node 24).
- `web/scripts/make_preview.py` reads the colours from `paper.css`, writes an HTML
  page with the headline and a strip of green-bar paper printed in Doto with a
  CONTRADICTED stamp, and has headless Edge or Chrome take a 1200 x 630 screenshot
  into `web/public/preview.png`. The image is committed; run the script again when
  the look changes.
## R8 - README
The Live demo line follows the Tests badge on the same line.
## Tests
`web/src/__tests__/welcome.test.tsx` (each item), `tests/test_welcome.py` (README,
Pages build, preview image). Existing tests follow the new order and places:
`layoutBudget`, `a11y`, `App`, `autoStart`, `exceptionsOnly`, `GhostClerk`,
`clarity`, `rollTitle`.
