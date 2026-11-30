# Tasks - Paper Trail Clarity

Each task ends with a **Check**. Run checks from the project root unless it says
otherwise. No check starts a server, and `python -m papertrail archive` is not
run. Every file is UTF-8 without a byte-order mark, with LF line endings.

## Task 1 - The witness lists what it could not read (R1.1 to R1.3)
**Delivers:** `witness.read_project`, `witness.unknown`, `diff(..., unreadable)`, the
fields in `session.py`, `tests/test_unreadable.py` (witness and records).
**Check:** `python -m pytest tests/test_unreadable.py tests/test_witness.py tests/test_session.py tests/test_turns.py -q`

## Task 2 - Claims about them are not checked (R1.4)
**Delivers:** the guard in `verifier.py`, its tests in `tests/test_unreadable.py`.
**Check:** `python -m pytest tests/test_unreadable.py tests/test_verifier.py -q`

## Task 3 - The plain line (R1.5)
**Delivers:** `unreadable_text` in `spool.py`, `unreadableText` and the made-up line in
`web/`, `exceptions.ts`, `PrintReport`, cases in `tests/fixtures/sentences.json`.
**Check:** `python -m pytest tests/test_spool.py tests/test_unreadable.py -q`; in `web/`:
`npx vitest run src/__tests__/sentences.test.ts src/__tests__/clarity.test.tsx`

## Task 4 - Read evidence (R2)
**Delivers:** `READ_TOOLS` and `PATH_FIELDS` in `verifier.py`, the new file-read
sentence in both languages, `tests/test_verifier_reads.py`, updated sentence tests.
**Check:** `python -m pytest tests/test_verifier_reads.py tests/test_verifier_commands.py tests/test_verifier.py tests/test_spool.py -q`

## Task 5 - Case j (R1.6)
**Delivers:** case j in `sample/run_cases.py`, the README table, the counts in
`tests/test_run_cases.py`.
**Check:** `python sample/run_cases.py`, then `python -m pytest tests/test_run_cases.py -q`

## Task 6 - The page (R3, R4)
**Delivers:** the printer sentence in `Header.tsx`, `components/StampLegend.tsx`, its
CSS, `web/src/__tests__/clarity.test.tsx`; tests that met a stamp word anywhere on the
page now look where they meant to.
**Check:** in `web/`: `npx vitest run src/__tests__/clarity.test.tsx src/__tests__/phoneWidth.test.tsx src/__tests__/tour.test.tsx`

## Task 7 - The README (R3, R5, R6)
**Delivers:** the first screen, the exact words, the fingerprint sentence, the
unreadable limit, the anchor check in `tests/test_readme.py`,
`tests/test_clarity_wording.py`.
**Check:** `python -m pytest tests/test_readme.py tests/test_trust_wording.py tests/test_clarity_wording.py -q`

## Task 8 - Whole checks (R7)
**Check:** `python -m pytest tests/ -q`; in `web/`: `npx vitest run` and `npm run build`.
## Task 9 - Layout (R8)
**Delivers:** `components/AboutPage.tsx`, the four-block `Header.tsx`, the
`.stage__side` and `.printer-stand` wrappers in `App.tsx`, the tighter CSS and the
compact phone rolls in `paper.css`, `web/src/__tests__/layoutBudget.test.tsx`.
**Check:** in `web/`: `npx vitest run src/__tests__/layoutBudget.test.tsx src/__tests__/tour.test.tsx src/__tests__/phoneWidth.test.tsx src/__tests__/a11y.test.tsx src/__tests__/clarity.test.tsx src/__tests__/styles.test.ts`,
then the whole checks of Task 8.
