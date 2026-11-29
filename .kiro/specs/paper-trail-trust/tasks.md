# Tasks - Paper Trail Trust

Each task ends with a **Check**. Run checks from the project root unless it says
otherwise. No check starts a server, and `python -m papertrail archive` is not
run. Every file is written as UTF-8 without a byte-order mark.

## Task 1 - Setup watch in the record (R1)
**Delivers:** `papertrail/watch.py`, the always-snapshot step in `witness.py`,
`setup_changed` records in `session.py`, the between-turns field, the verifier
guard, `tests/test_watch.py`.
**Check:** `python -m pytest tests/test_watch.py tests/test_witness.py tests/test_session.py tests/test_turns.py tests/test_verifier.py tests/test_ignore.py -q`

## Task 2 - The loud line, printed (R1)
**Delivers:** the sentence in `spool.py` and `entryText.ts`, the `*` rows in the
print file, `print-line--setup` and the report paragraph, new cases in
`tests/fixtures/sentences.json`.
**Check:** `python -m pytest tests/test_spool.py tests/test_mcp_server.py tests/test_watch.py -q`; in `web/`:
`npx vitest run src/__tests__/sentences.test.ts`

## Task 3 - Demo session E (R1.7)
**Delivers:** `_session_e` in `sample/make_demo_ledger.py`, the regenerated
`web/public/demo/ledger.jsonl`, updated counts in the Python and web tests.
**Check:** `python -m pytest tests/test_make_demo_ledger.py tests/test_rolls.py -q`

## Task 4 - EXCEPTIONS ONLY (R2)
**Delivers:** `lib/exceptions.ts`, `ExceptionsKey`, `ExceptionNotes`, the changes
in `App.tsx`, the style for filter notes, `exceptions.test.ts`,
`exceptionsOnly.test.tsx`.
**Check:** in `web/`: `npx vitest run src/__tests__/exceptions.test.ts src/__tests__/exceptionsOnly.test.tsx src/__tests__/a11y.test.tsx`

## Task 5 - Cases (R3)
**Delivers:** `sample/run_cases.py`, the README table between the markers,
`tests/test_run_cases.py`.
**Check:** `python sample/run_cases.py` (exit status 0), then
`python -m pytest tests/test_run_cases.py -q`

## Task 6 - Wording (R4)
**Delivers:** the opening sentence in the README and in `Header.tsx`, the two new
README sections, the spec named under "Built with Kiro".
**Check:** `python -m pytest tests/test_readme.py -q`

## Task 7 - Whole checks (R5)
**Check:** `python -m pytest tests/ -q`; in `web/`: `npx vitest run` and
`npm run build`. Also confirm that `.kiro/hooks` and `papertrail/assets/hooks`
are identical (`tests/test_install_assets.py`).

## Task 8 - The ghost clerk is wary when the setup changed
**Delivers:** a fourth face, `wary` (eyes to the side, slanted brows, a crooked
mouth), in `GhostClerk.tsx`. After the replay of a SUPPORTED roll whose record
says the recording setup changed (a setup line in the turn, or a between-turns
line that lists a setup change) the clerk says: "The statement checks out, but
the recording setup changed in this turn. Read it with care." A worse verdict
keeps its own message, and a torn paper still comes first. `rollSetupChanged` in
`entryText.ts`; cases in `GhostClerk.test.tsx`.
**Check:** in `web/`: `npx vitest run src/__tests__/GhostClerk.test.tsx`

## Task 9 - Nothing wider than a 375 px screen
**Delivers:** `web/src/__tests__/layoutAudit.ts` and `phoneWidth.test.tsx`. The
page is rendered with all ten keys, EXCEPTIONS ONLY on and the setup line
showing. The audit reads the real style sheets at 375 px and fails if any
element shown on screen needs more room than it has. It skips what is not shown
on screen (`display: none`, so the print-only report too, and the `hidden`
attribute) and at-rules such as `@import`, `@charset`, `@font-face` and
`@keyframes`. The style sheets are read from disk by a path built from the test
file's own folder; in the jsdom environment Vite rewrites
`new URL("...", import.meta.url)`, and that form read the test file instead. The
same audit must notice width problems made on purpose. A real overflow it finds
is fixed in the page's CSS.
**Check:** in `web/`: `npx vitest run src/__tests__/phoneWidth.test.tsx`

## Task 10 - The test that changes folder works on every system
**Delivers:** `tests/test_ledger.py::test_absolute_path_sanitised_regardless_of_cwd`
changes into a real folder that is not the project and not inside it (a second
`tmp_path_factory` folder), not a Windows drive root built with a backslash.
**Check:** `python -m pytest tests/test_ledger.py -q` on Windows and on Linux

## Task 11 - Line endings are LF on every system
**Delivers:** `.gitattributes`: text files are LF in the repository and in every
checkout (`* text=auto eol=lf`, with the common text types named), binary files
(fonts, images, `.bin`) are marked binary. The repository is renormalized
(`git add --renormalize .`). A test checks the attributes, so a Windows checkout
with `core.autocrlf=true` still gets LF for `mcp-server.json` and `README.md`.
**Check:** `python -m pytest tests/test_install_assets.py tests/test_run_cases.py tests/test_gitattributes.py -q`

## Task 12 - No test assumes Windows, this machine or CRLF
**Delivers:** every test read for assumptions about the system (drive letters,
backslashes, case-insensitive paths, `USERNAME`, the home folder, PowerShell),
about this machine (paths, names, installed tools) and about line endings. What
is found is fixed in the test, not by loosening what it checks. The web tests
are read the same way. The Python and web suites are run on Linux (WSL, a clean
copy of the files, Python 3.11 and the Node version the workflow uses) as well
as on Windows.
**Check:** the three checks of Task 7, on Windows and on Linux

## Task 13 - The workflow actions run on Node 24
**Delivers:** in `.github/workflows/tests.yml` and `pages.yml`:
`actions/checkout@v6`, `actions/setup-python@v6`, `actions/setup-node@v6`,
`actions/upload-pages-artifact@v5`, `actions/deploy-pages@v5`. Each declares
`node24` (or, for the composite upload action, wraps one that does).
`tests/test_workflow.py` checks the versions.
**Check:** `python -m pytest tests/test_workflow.py -q`

## Task 14 - A read shown by a command counts as evidence
**Delivers:** in `papertrail/verifier.py`, a `files_read` claim is SUPPORTED when
a shell command recorded in the same turn names the file: as a word of the
command, relative to the folder the command ran in (`cwd`, and any `cd`,
`Set-Location`, `pushd` or `sl` earlier in the same command). A glob such as
`src/*.py` does not name a file. A read by a file tool still comes first. The
verdict record says `named_by: "command"`, and prints as "Agent said it read X.
The record shows a command that names it (line N)." ("commands that name it
(lines N, M)" for several). Nothing names the file: UNVERIFIED, as before.
Sentence in `spool.py` and `entryText.ts`, cases in
`tests/fixtures/sentences.json`, `tests/test_verifier_commands.py`, case h in
`sample/run_cases.py` and the README table, and a line in "What this proves":
a read is shown by the record, not by the witness.
**Check:** `python -m pytest tests/test_verifier_commands.py tests/test_verifier.py tests/test_spool.py tests/test_run_cases.py tests/test_trust_wording.py -q`; in `web/`:
`npx vitest run src/__tests__/sentences.test.ts`
