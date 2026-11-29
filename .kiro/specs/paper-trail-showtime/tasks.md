# Tasks - Paper Trail Showtime

Each task ends with a **Check**, run in `web/` unless it says otherwise. No check
starts a server, and `python -m papertrail archive` is not run. Every file is
written as UTF-8 without a byte-order mark.

## Task 1 - Self-start (R1)
**Delivers:** `hooks/useReducedMotion.ts`, `hooks/useAutoStart.ts`, the wiring in
`App.tsx`, the clerk's waiting words, `__tests__/autoStart.test.tsx`.
**Check:** `npx vitest run src/__tests__/autoStart.test.tsx src/__tests__/GhostClerk.test.tsx`

## Task 2 - Tour (R2)
**Delivers:** `lib/tour.ts`, the TOUR key in `components/ShowKeys.tsx`, the tour bubble in
`GhostClerk.tsx`, the tour in `App.tsx`, CSS for the bubble's buttons,
`__tests__/tour.test.tsx`.
**Check:** `npx vitest run src/__tests__/tour.test.tsx`

## Task 3 - Sound (R3)
**Delivers:** `lib/sound.ts`, `hooks/usePrinterSounds.ts`, the SOUND key in
`components/ShowKeys.tsx` (and `keyRef` on `Key`), the wiring in `App.tsx`, `__tests__/fakeAudio.ts`,
`__tests__/sound.test.ts`, `__tests__/soundKey.test.tsx`.
**Check:** `npx vitest run src/__tests__/sound.test.ts src/__tests__/soundKey.test.tsx`

## Task 4 - Twelve keys at 375 px (R4)
**Delivers:** the key lists in `phoneWidth.test.tsx` and `a11y.test.tsx`; the
page fixed if the audit finds an overflow.
**Check:** `npx vitest run src/__tests__/phoneWidth.test.tsx src/__tests__/a11y.test.tsx`

## Task 5 - Whole checks (R4)
**Check:** from the project root `python -m pytest tests/ -q`; in `web/`
`npx vitest run` and `npm run build`.
