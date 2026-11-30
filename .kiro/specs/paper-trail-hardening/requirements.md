# Requirements - Paper Trail Hardening
## Scope
Two outside reviewers attacked the verifier and reproduced the holes below. Each is
closed, with a test that plays the attack. No new keys, features or layout changes.
Rules that still hold: `.kiro/hooks` and `papertrail/assets/hooks` stay identical;
hook code uses only the standard library; UTF-8 without a byte-order mark, LF line
endings; plain words on screen; no sound code changes; no check starts a server or
runs `python -m papertrail archive`.
---
## R1 - Ignore rules changed during a turn
Today `on_stop` reads the baseline snapshot through the current `.gitignore`
(`witness.without_ignored`), so a rule added mid-turn hides changed and deleted files.
**Acceptance criteria**
- AC1.1: `.gitignore` at the top of the project is always snapshotted and can never
  be ignored, even by `*`.
- AC1.2: Each snapshot record (`start`, `turn`, `stop`) stores the ignore rules in
  force when it was taken (`ignore_rules`, the rule lines of `.gitignore`) and their
  fingerprint (`ignore_sha256`).
- AC1.3: If the rules at stop differ from the baseline's, the whole turn is checked
  with the baseline's rules: the stop snapshot is read with them, the comparison
  uses them, and the verifier judges ignored claims with them. The stop record
  stores the rules it was read with.
- AC1.4: Then a line is printed, on the page, the print file and `print_session`:
  "IGNORE RULES CHANGED DURING THIS TURN. This turn was checked with the rules in
  force when it started." It stays on the paper with EXCEPTIONS ONLY.
- AC1.5: New rules apply from the next turn.
- AC1.6: Old records with no stored rules keep today's behaviour.
- AC1.7: Test: start a turn, write `*` to `.gitignore`, modify one file, delete
  another, empty statement: CONTRADICTED, all three listed as undeclared. The same
  with a rule naming one file.
## R2 - Skipped folders
**Acceptance criteria**
- AC2.1: `build`, `dist`, `.git` and `.papertrail` are skipped at the top level of
  the project, not deeper. `node_modules`, `__pycache__` and `.venv` are skipped at
  any depth.
- AC2.2: Test: a file created in `src/build/` and not declared is undeclared.
## R3 - Read claims from commands
**Acceptance criteria**
- AC3.1: A command supports a `files_read` claim when its program reads files: cat,
  type, Get-Content, gc, head, tail, more, less, grep, findstr, Select-String, sls,
  wc, diff, fc, sort, sed, awk, and python or node running that file as a script.
- AC3.2: Any other program (echo, printf, Write-Output, rm, del, mv, cp, touch,
  mkdir and the rest) does not count, so the claim is UNVERIFIED.
- AC3.3: Test: `echo src/security.py` then a read claim is UNVERIFIED;
  `cat src/security.py` stays SUPPORTED.
## R4 - Path forms
**Acceptance criteria**
- AC4.1: Before matching any claim, in all four lists, the path is cleaned: leading
  `./` removed, backslashes turned into forward slashes, doubled slashes collapsed,
  and an absolute path inside the project turned into a relative one.
- AC4.2: Test: creating `src/new.py` and declaring `./src/new.py` is SUPPORTED with
  nothing undeclared.
## R5 - Made and removed in one turn
**Acceptance criteria**
- AC5.1: A path in both `files_created` and `files_deleted` that is absent from both
  snapshots gives two UNVERIFIED claims, each with the note "Made and removed within
  the turn. The witness only sees the start and the end." Never CONTRADICTED.
## R6 - Became unreadable during the turn
**Acceptance criteria**
- AC6.1: If a path was readable at the baseline and unreadable at stop, the overall
  verdict cannot be SUPPORTED; it is UNVERIFIED, and the existing "could not read"
  line is printed.
## R7 - Cases
**Acceptance criteria**
- AC7.1: `sample/run_cases.py` gains cases k, l, m and n for R1 to R4, and the
  README table is rewritten with `--write-readme`.
## R8 - Words
**Acceptance criteria**
- AC8.1: The README limits and the page's "About this page" note say, in plain
  language: the witness compares the folder at the start and end of each turn, so a
  change made and undone inside one turn is not seen; a change by a person during a
  turn looks the same as one by the agent; node_modules, __pycache__ and .venv are
  not checked.
- AC8.2: `.kiro/steering/statement.md` (and its packaged copy) gains one line: list
  the files that are different at the end of the turn.
- AC8.3: The new words do not use "tamper-proof", "guarantee", "first" or "only".
## R9 - Checks
**Acceptance criteria**
- AC9.1: `python -m pytest tests/ -q`, `python sample/run_cases.py`, and in `web/`
  `npx vitest run` and `npm run build` pass.
