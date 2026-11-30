# Tasks - Paper Trail Hardening
Each task ends with a **Check**. Run checks from the project root unless it says
otherwise. No check starts a server, and `python -m papertrail archive` is not
run. Every file is UTF-8 without a byte-order mark, with LF line endings.
## Task 1 - Ignore rules in the record (R1)
**Delivers:** `ignore.project_rules`, `rules_sha256`, `Matcher.from_rules`, the
`.gitignore` exception; the fields and the `ignore_changed` record in `session.py`;
the verifier's matcher from the stop record.
**Check:** `python -m pytest tests/test_hardening.py tests/test_ignore.py tests/test_session.py -q`
## Task 2 - Skipped folders (R2)
**Delivers:** `witness.TOP_LEVEL_SKIP`, `ANY_DEPTH_SKIP`, `is_skipped`; the verifier uses it.
**Check:** `python -m pytest tests/test_hardening.py tests/test_witness.py -q`
## Task 3 - Read claims from commands (R3)
**Delivers:** `commands.read_paths`; the verifier's command index.
**Check:** `python -m pytest tests/test_commands.py tests/test_verifier_commands.py tests/test_hardening.py -q`
## Task 4 - Path forms, made and removed, became unreadable (R4 to R6)
**Delivers:** `verifier.clean_path`, the `made_and_removed` note, `became_unreadable`.
**Check:** `python -m pytest tests/test_hardening.py tests/test_verifier.py -q`
## Task 5 - The lines (R1.4, R5)
**Delivers:** the sentences in `spool.py` and `entryText.ts`, `sentences.json`, the
loud style, EXCEPTIONS ONLY and the printed report.
**Check:** `python -m pytest tests/test_spool.py -q`; in `web/`: `npx vitest run src/__tests__/sentences.test.ts`
## Task 6 - Cases and words (R7, R8)
**Delivers:** cases k to n, the README table and limits, `AboutPage.tsx`, the steering line.
**Check:** `python sample/run_cases.py --write-readme`, then `python -m pytest tests/test_run_cases.py tests/test_readme.py tests/test_install_assets.py -q`
## Task 7 - Whole checks (R9)
**Check:** `python -m pytest tests/ -q`; `python sample/run_cases.py`; in `web/`:
`npx vitest run` and `npm run build`.
