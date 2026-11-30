# Tasks - Paper Trail Welcome
Each task ends with a **Check**. Run web checks in `web/`. No check starts a server,
and `python -m papertrail archive` is not run. Every file is UTF-8 without a
byte-order mark, with LF line endings.
## Task 1 - The header and the tool line (R1, R2)
**Delivers:** `Header.tsx`, `isRepoUrl` in `Footer.tsx`, the header CSS, the bubble's
place from 1300 px, `layoutBudget.test.tsx` for the new order.
**Check:** `npx vitest run src/__tests__/welcome.test.tsx src/__tests__/layoutBudget.test.tsx src/__tests__/phoneWidth.test.tsx`
## Task 2 - The line range (R3)
**Delivers:** `rollRangeText`, `PaperRoll`'s `range`, `.roll-range`.
**Check:** `npx vitest run src/__tests__/welcome.test.tsx src/__tests__/PaperRoll.test.tsx`
## Task 3 - Roll cards (R4)
**Delivers:** `sessionLetter`, `sessionNames`, `SessionSpool`'s `sessionName`, `.spool .stamp`.
**Check:** `npx vitest run src/__tests__/welcome.test.tsx src/__tests__/rollTitle.test.tsx src/__tests__/styles.test.ts`
## Task 4 - Picking a roll (R5)
**Delivers:** `hooks/usePickAutoStart.ts`, `App.tsx`, the clerk's words.
**Check:** `npx vitest run src/__tests__/welcome.test.tsx src/__tests__/autoStart.test.tsx src/__tests__/tour.test.tsx`
## Task 5 - Stamp legend (R6)
**Delivers:** `StampLegend.tsx` as `details`, its CSS, the grid areas.
**Check:** `npx vitest run src/__tests__/welcome.test.tsx src/__tests__/clarity.test.tsx src/__tests__/a11y.test.tsx`
## Task 6 - index.html, the preview image (R7)
**Delivers:** `src/lib/siteMeta.ts`, `index.html`, the plugin in `vite.config.ts`,
`VITE_SITE_URL` in `pages.yml`, `web/scripts/make_preview.py`, `web/public/preview.png`.
**Check:** `python web/scripts/make_preview.py`; `npm run build`; `python -m pytest tests/test_welcome.py tests/test_workflow.py -q`
## Task 7 - README (R8)
**Check:** `python -m pytest tests/test_welcome.py tests/test_readme.py tests/test_clarity_wording.py -q`
## Task 8 - Whole checks (R9)
**Check:** `python -m pytest tests/ -q`; `python sample/run_cases.py`; in `web/`:
`npx vitest run` and `npm run build`.
