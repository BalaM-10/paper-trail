# Tasks - Paper Trail Feedback

Each task ends with a **Check**. Run checks from the project root unless it says
otherwise. No check starts a server, and `python -m papertrail archive` is not
run. Every file is UTF-8 without a byte-order mark, with LF line endings.

## Task 1 - The setting (R4)
**Delivers:** `papertrail/settings.py`, `tests/test_settings.py`.
**Check:** `python -m pytest tests/test_settings.py -q`

## Task 2 - The note and the told record (R1, R2, R3.1)
**Delivers:** `papertrail/feedback.py`, the call in `witness.py` (both copies),
`tests/test_feedback.py`.
**Check:** `python -m pytest tests/test_feedback.py tests/test_turns.py tests/test_install_assets.py -q`

## Task 3 - init and doctor (R4)
**Delivers:** the settings step in `install.init`, the check in `install.doctor`,
updated `tests/test_install.py`.
**Check:** `python -m pytest tests/test_install.py -q`

## Task 4 - The told line, printed (R3.2, R3.3)
**Delivers:** `told_text` in `spool.py`, `toldText` in `entryText.ts`, cases in
`tests/fixtures/sentences.json`, the page class and style, the report paragraph,
`exceptions.ts`, `web/src/__tests__/told.test.tsx`.
**Check:** `python -m pytest tests/test_spool.py -q`; in `web/`:
`npx vitest run src/__tests__/sentences.test.ts src/__tests__/told.test.tsx src/__tests__/exceptions.test.ts`

## Task 5 - Demo, cases, README (R5)
**Delivers:** `demo-session-f`, the regenerated `web/public/demo/ledger.jsonl`, case
i, the README table and wording, every counting test updated.
**Check:** `python sample/run_cases.py`, then
`python -m pytest tests/test_make_demo_ledger.py tests/test_run_cases.py tests/test_readme.py tests/test_trust_wording.py -q`

## Task 6 - Whole checks (R6)
**Check:** `python -m pytest tests/ -q`; in `web/`: `npx vitest run` and
`npm run build`.
