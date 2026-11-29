# Requirements - Paper Trail Feedback

## Scope
Today a mismatch is only on paper: the agent that left out a deleted file never
hears about it. This spec closes the loop. At the agent's next prompt, the
turn-start hook tells it what the witness saw that its statement left out or got
wrong, so it can tell the user and correct its account (R1, R2). The record says
the agent was told (R3). A project can turn this off (R4). The demo, the cases and
the README show it (R5).

Rules that still hold: no file contents, no absolute path, user name or machine
name in the record, or in anything a hook prints; plain words on screen;
everything keyboard operable; no sideways scroll at 375 px (the phone-width test
and the tour still pass); `.kiro/hooks` and `papertrail/assets/hooks` stay
identical; hook scripts use only the standard library; every file is UTF-8
without a byte-order mark, with LF line endings; no check starts a server or runs
`python -m papertrail archive`.

---

## R1 - Tell the agent at its next prompt

**Acceptance criteria**
- AC1.1: When the person sends a prompt, the turn-start hook (`UserPromptSubmit`)
  looks at the previous turn of the same session: the records after the turn
  start before this one (or after the session start, if there was none). Its
  verdict is the newest overall verdict whose stop is in that turn.
- AC1.2: If that verdict is CONTRADICTED or NO_STATEMENT, and the agent has not
  been told about that verdict yet, the hook prints a short note on standard
  output, which Kiro adds to the agent's context.
- AC1.3: The note names, by relative path only, what the witness saw that the
  statement left out (each with created, changed or deleted), and what the
  statement claimed that the witness did not see. It asks the agent to tell the
  user and say what happened. For example:
  "Paper Trail: in your last turn the witness saw sample/notes.txt deleted. Your
  statement did not mention it. Tell the user, and say what happened."
  After a NO_STATEMENT turn it says the agent changed files and wrote no statement.
- AC1.4: The note is under 600 characters. It names at most five files in all;
  the rest are counted ("and 3 more"). A very long path is shortened.

## R2 - Quiet otherwise, and never in the way

**Acceptance criteria**
- AC2.1: Nothing is printed after a SUPPORTED or UNVERIFIED turn, on the first
  turn of a session, after a turn that had no verdict (it never stopped), or when
  the project has turned the setting off.
- AC2.2: Nothing is printed twice for the same verdict, however many prompts
  follow.
- AC2.3: The hook always exits with status 0 and never blocks a prompt. If working
  out the note fails, it writes an error record and prints nothing; the turn
  record is kept.
- AC2.4: The note follows the same privacy rules as the record: the project folder
  becomes `.`, the home folder `~`, other absolute paths `[path]/<last part>`,
  the user and machine names are replaced. If anything private would still be
  printed, the note names no files at all.

## R3 - On record

**Acceptance criteria**
- AC3.1: When the agent is told, one record is added to the turn that was just
  started: a `witness` record with `event: "told"`, the verdict (CONTRADICTED or
  NO_STATEMENT), the line of that verdict, and its stop. It holds no paths and not
  the note's text. No new kind of record is added.
- AC3.2: It prints as its own sentence: "Agent was told what the witness saw in
  the last turn (line N)." where N is the verdict's line. Python
  (`papertrail/spool.py`) and TypeScript (`web/src/lib/entryText.ts`) print the
  same words; the cases are in `tests/fixtures/sentences.json`.
- AC3.3: It shows on the page, in the print file and in `print_session`, in the
  same quiet style as the between-turns line. The page's printed report has it
  too. EXCEPTIONS ONLY keeps it.

## R4 - A switch

**Acceptance criteria**
- AC4.1: The setting lives in `.papertrail/settings.json` as
  `{"tell_agent": true}`. `python -m papertrail init` writes it, on, when the file
  is missing. It never changes an existing file, not even with `--force`, so a
  project that turned it off stays off.
- AC4.2: A missing file, or one that cannot be read, counts as on. Only
  `"tell_agent": false` turns it off.
- AC4.3: `python -m papertrail doctor` says whether it is on or off, and warns
  when the file cannot be read.

## R5 - Demo and docs

**Acceptance criteria**
- AC5.1: The demo record gains one two-turn session: turn 1 is CONTRADICTED (the
  agent leaves out a file it deleted); turn 2 opens with the told line, and the
  agent then tells the user what happened (SUPPORTED).
- AC5.2: `sample/run_cases.py` gains a ninth case: a CONTRADICTED turn, then a
  prompt that tells the agent once, naming the file, and a second prompt that
  tells it nothing. The README table is regenerated.
- AC5.3: The README's "In 30 seconds" list gains a step for this. "What this
  proves" says that being told does not make the agent honest: it only puts the
  evidence in front of it. The README no longer says the turn-start hook never
  adds anything to the agent's context.
- AC5.4: Every test that counts demo sessions, turns, lines or cases is updated.

## R6 - Checks

**Acceptance criteria**
- AC6.1: `python -m pytest tests/ -q`, `npx vitest run` and `npm run build` (in
  `web/`) pass.
