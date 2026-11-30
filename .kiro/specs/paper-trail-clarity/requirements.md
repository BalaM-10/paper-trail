# Requirements - Paper Trail Clarity

## Scope
Say exactly what the record knows and how it knows it. The witness says which
files it could not read instead of skipping them quietly (R1). A read is backed
only by evidence of a read (R2). The page and the README say why a printer (R3),
what the stamps mean (R4), and what the witness is, in exact words (R5). The
README's first screen gets to the point (R6). No new keys or features beyond these.

Rules that still hold: `.kiro/hooks` and `papertrail/assets/hooks` stay identical;
hook code uses only the standard library; UTF-8 without a byte-order mark, LF line
endings; plain words on screen; the tour and the phone-width test still pass;
every test that counts cases is updated; no check starts a server or runs
`python -m papertrail archive`.

---

## R1 - Files the witness could not read

**Acceptance criteria**
- AC1.1: When the witness cannot read a file (it cannot get its size or its
  contents) or cannot list a folder, that path is recorded in the snapshot record
  (`start`, `turn` or `stop`) as `unreadable`, a sorted list of relative paths; a
  folder ends with `/`. Nothing is recorded when every file could be read, so
  records stay as they were.
- AC1.2: A stop also records `unreadable_before`: what the snapshot it was compared
  with could not read.
- AC1.3: A path that either snapshot could not read (or that lies in a folder it
  could not list) is left out of the comparison: never created, changed or deleted,
  in a turn or between turns. So it is never an undeclared change and never part of
  NO STATEMENT.
- AC1.4: A statement claim about such a path (created, changed, deleted or read) is
  UNVERIFIED, never SUPPORTED or CONTRADICTED.
- AC1.5: Each snapshot record with unreadable paths is followed, on the page, in the
  print file and in `print_session`, by one plain line: "Witness could not read N
  files: <first five>. Claims about them are not checked." ("1 file" for one).
  EXCEPTIONS ONLY keeps that line. The printed report lists it too.
- AC1.6: `sample/run_cases.py` gains a tenth case: a file the witness cannot open
  during a turn, and a statement that claims a change to it; the result is
  UNVERIFIED with that file named as not read. The README table is regenerated.

## R2 - Read evidence

**Acceptance criteria**
- AC2.1: A `files_read` claim is SUPPORTED only by (a) a file-reading tool call
  whose path field (`path`, `paths`, `file_path`, `filePath`, `filePaths`) names the
  file, or (b) a recorded shell command that names it (paper-trail-trust, Task 14).
- AC2.2: A file name that appears in any other field of a tool's input (a
  description, a search, a written file's path, a web address) is not evidence of a
  read. Writing or editing a file is not reading it.
- AC2.3: The two kinds of evidence print as two different sentences:
  "Agent said it read X. The record shows the agent read it (line N)." and
  "Agent said it read X. The record shows a command that names it (line N)."
  Python and TypeScript print the same words.

## R3 - Why a printer

**Acceptance criteria**
- AC3.1: Under the headline on the page, and at the top of the README, one sentence:
  "Security teams once sent audit logs to a line printer, because a printed page
  cannot be quietly edited. Paper Trail brings that habit back for AI coding
  agents." The Git sentence stays.

## R4 - A legend

**Acceptance criteria**
- AC4.1: The page shows, always and without a key press, a compact key to the four
  stamps, one short plain line each: SUPPORTED, CONTRADICTED, UNVERIFIED, NO
  STATEMENT. It has a name for screen readers.
- AC4.2: It fits at 375 px: the phone-width test passes with it on the page.

## R5 - Exact words

**Acceptance criteria**
- AC5.1: Wherever the README or the page describes the witness as standing apart
  from the agent, it says what it is: a check of the files on disk, taken outside
  the agent's own account, on the same machine.
- AC5.2: "What this proves" says that the fingerprint covers each file's full
  contents, so any change to a file is seen, while the contents themselves are
  never stored. It also says a file the witness could not read is listed, and
  claims about it are not checked.

## R6 - The README's first screen

**Acceptance criteria**
- AC6.1: Under the title: the Git sentence, the printer sentence, a badge for the
  Tests workflow, a marked line "Video: (link added at submission)", a three-line
  quick start, and a three-line "limits" box that links to "What this proves, and
  what it doesn't".
- AC6.2: Every link in the README points somewhere real: a file, a web address, or
  a heading of the README itself.

## R7 - Checks

**Acceptance criteria**
- AC7.1: `python -m pytest tests/ -q`, `npx vitest run` and `npm run build` (in
  `web/`) pass.
## R8 - Layout
**Acceptance criteria**
- AC8.1: The top of the page holds only the product name, the Git sentence, the
  headline and the printer sentence, with tight spacing.
- AC8.2: "Pick a roll of paper, press PLAY..." and the sentence that says what the
  witness is move, word for word, into a short "About this page" note below the
  paper and above the footer.
- AC8.3: The key to the stamps leaves the header. On wide screens it sits under the
  list of rolls in the left column, as a compact list, one stamp under another; on
  narrow screens it sits below the paper.
- AC8.4: At 1366 x 768 (about 640 px of page) the whole printer and at least the
  first six printed lines are in view without scrolling. At 375 px wide the
  printer's keys start within the first screen and a half. Nothing scrolls sideways.
- AC8.5: A test fails if the header grows again: a limit on its blocks and its text.
  The tour, phone-width and accessibility tests still pass.
