# Design - Paper Trail Clarity

## R1 - Unreadable files

### The witness
`witness.read_project(root, matcher=None) -> (snapshot, unreadable)` walks the
folder as `snapshot` did. A file whose `stat` or contents raise `OSError` goes into
`unreadable`; a folder `os.walk` cannot list (its `onerror`) goes in with a trailing
`/`. The setup files read at the end follow the same rule. `snapshot(root)` stays,
and returns only the snapshot, for callers that do not need the list.

`witness.unknown(path, unreadable)`: true if the path is in the list or under one of
its folders. `witness.diff(old, new, unreadable=())` leaves such paths out of all
three lists. Both compare paths as the record writes them (forward slashes, case as
on disk); the verifier compares them its own way (case-insensitive on Windows).

### The records
- `start`, `turn`: `"unreadable": [...]` when not empty.
- `stop`: `"unreadable"` for its own snapshot, `"unreadable_before"` for the
  snapshot it was compared with, each only when not empty. The diff leaves out both.
- `between_turns`: its diff leaves out what either snapshot could not read.

Records written before this change have neither field and are read as empty, so old
records and the demo are judged as before.

### The verdict
`verify` reads both fields of the stop it checks. A claim of any of the four kinds
about an unknown path is UNVERIFIED with no evidence, checked before anything else.
The undeclared list skips unknown paths too (the diff already does; this is a guard
for records written by hand).

### The line
`unreadable_text(paths)` / `unreadableText(paths)`: "Witness could not read N files:
a, b, c, d, e. Claims about them are not checked." It is not a record of its own,
so it cannot be tampered with separately: like the "never mentioned" lines it is made
for display from the snapshot record, right after it.
- Python: `spool._numbered_lines` adds `("!", text)` after such a record.
- TypeScript: `synthesiseUndeclared` adds a made-up line of kind `unreadable` after
  it; `PrintLine` shows it with the "!" margin mark; `exceptions.ts` keeps it;
  `PrintReport` lists it.
- `tests/fixtures/sentences.json` holds the words for both (as kind `unreadable`).

### Case j
`sample/run_cases.py` makes a file unreadable for real: on Windows it holds the file
open with no sharing allowed (`CreateFileW`, share mode 0), elsewhere it removes read
permission (`chmod 0`). The tests in `tests/test_unreadable.py` make reads fail by
replacing `witness._sha256` and `os.scandir` for chosen paths, so they behave the same
on every system.

## R2 - Read evidence

`verifier.READ_TOOLS` names the file-reading tools (`read_file`, `readFile`,
`read_multiple_files`, `readMultipleFiles`, `fs_read`, `fsRead`) and
`verifier.PATH_FIELDS` the fields that hold their paths (`path`, `paths`,
`file_path`, `filePath`, `filePaths`), each a string or a list of strings. Only those
fill the file-read index. Shell commands are read by `papertrail/commands.py`, as
before. Every other tool, and every other field, is ignored for reads.

Sentences: a file-read verdict without `named_by` prints "The record shows the agent
read it (line N)." (it was "The record agrees"); with `named_by: "command"` it prints
"The record shows a command that names it (line N)." as before.

## R3, R5 - Words

The printer sentence goes under the headline in `Header.tsx` and under the Git
sentence in the README. The README's "In 30 seconds" and "What this proves" describe
the witness as "a check of the files on disk, taken outside the agent's own account,
on the same machine", and say what the fingerprint covers. The page does not call the
witness independent anywhere; its words are checked by test.

## R4 - Legend

`components/StampLegend.tsx`: a list named "What the stamps mean", one item per
stamp: the small stamp and one short line. It sits in the header, on a paper-coloured
card (a stamp's ink is blended into the paper below it, so it would vanish on the dark
stage). Items wrap; at 375 px each line wraps under its stamp.

## R6 - The README's first screen

Title; the two sentences; the Tests badge
(`https://github.com/BalaM-10/paper-trail/actions/workflows/tests.yml/badge.svg`);
`<!-- video -->` above "Video: (link added at submission)"; "Quick start" with three
commands; a three-line block quote of limits ending with a link to
`#what-this-proves-and-what-it-doesnt`. `test_readme` checks that a `#...` link names
a heading of the README.

## R8 - Layout
- `Header.tsx` keeps four blocks. `components/AboutPage.tsx` holds the two moved
  sentences and is the last thing in `main`, after the paper.
- `App.tsx` wraps the rolls and `StampLegend` in `.stage__side`. On narrow screens it
  is `display: contents`, so the rolls and the key take their own grid areas (rolls
  above the printer, key below the paper). From 900 px it is the sticky left column.
  The DOM order is unchanged, so the tab order is too: rolls, then keys, then paper.
- `.printer-stand` wraps the clerk and the printer. From 1300 px the clerk is lifted
  into the empty right side of the header row, still overlapping the printer's edge.
- The printer's lid, panel and display padding, and the first band of the paper, are
  shorter.
- On phones a roll is one line of title with its stamp beside it and the date under
  them; the whole title stays the button's name and its tooltip.
- `web/src/__tests__/layoutBudget.test.tsx` holds the limits: four header blocks,
  321 characters today with a ceiling of 340, nothing but the header and the rolls
  before the printer, the moved words and key in their new places.
- Measured in headless Edge with the demo printed to the end: at 1366 x 640 the
  sixth line ends at about 637 px; at 375 x 667 the first key starts at 967 px.

## Tests

| Area | File |
|---|---|
| Unreadable: witness, records, diff, verdicts, printed line | `tests/test_unreadable.py` |
| Read evidence | `tests/test_verifier_reads.py` |
| Sentences in both languages | `tests/fixtures/sentences.json` |
| Case j, README table | `tests/test_run_cases.py` |
| README first screen, words | `tests/test_clarity_wording.py`, `tests/test_readme.py` |
| Page: unreadable line, legend, printer sentence, 375 px | `web/src/__tests__/clarity.test.tsx` |
