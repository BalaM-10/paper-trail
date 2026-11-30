# Paper Trail

Git records what changed. Paper Trail records what the agent claimed, what actually happened, and whether the two agree.

Security teams once sent audit logs to a line printer, because a printed page cannot be quietly edited. Paper Trail brings that habit back for AI coding agents.

[![Tests](https://github.com/BalaM-10/paper-trail/actions/workflows/tests.yml/badge.svg)](https://github.com/BalaM-10/paper-trail/actions/workflows/tests.yml) Live demo: https://balam-10.github.io/paper-trail/

<!-- video: replace the next line with the link at submission -->
Video: (link added at submission)

**Quick start** (PowerShell, from this folder):

```powershell
pip install .
python -m papertrail init C:\path\to\your\project
python -m papertrail doctor C:\path\to\your\project
```

> **Limits.** It checks the files on disk and the record, not whether the code is right.
> Without the hooks there is no record, and no record is not a clean record.
> Someone on the same machine could rewrite the whole record; keep the final fingerprint elsewhere. [All the limits](#what-this-proves-and-what-it-doesnt)

**Did the agent do what it said?**

Paper Trail checks an AI coding agent's report of its own work against the
folder on disk, and prints the result on fan-fold paper.

## In 30 seconds

An agent finishes a task and tells you what it did. Normally you take its word
for it. Paper Trail does not.

1. **Record.** Kiro hooks write down every tool call the agent makes.
2. **Witness.** When you send a prompt and when the agent stops, Paper Trail
   takes its own snapshot of the project folder. The difference between the two
   is what really changed in that turn. The witness is a check of the files on
   disk, taken outside the agent's own account, on the same machine. It goes by
   neither what the agent says nor the record of its tool calls, so it also sees
   what a shell command did behind the agent's back.
   What you changed yourself between two replies is written down as "between
   turns, outside the agent" and is never blamed on the agent.
3. **Statement.** The agent writes a short statement: files read, created,
   changed and deleted.
4. **Verdict.** Each line of the statement is checked against the witness and
   the record. Anything the witness saw that the statement leaves out is listed
   as a change the agent never mentioned.
5. **Told.** If a turn's statement did not match (CONTRADICTED or NO STATEMENT),
   the agent is told at your next prompt: a short note names what the witness
   saw that the statement left out or got wrong, and asks it to tell you. It is
   told once, and the paper says so.
6. **Printout.** A web page prints the record one line at a time and stamps the
   verdicts. Each turn is its own roll of paper, titled by its statement. Each line carries a fingerprint that depends on the line before it,
   so editing any line tears the paper at that point.

The idea comes from an old security habit: sending audit logs to a line printer,
because a printed page cannot be edited afterwards.

## Install in one command

You need Windows, macOS or Linux, Python 3.11 or later, and Kiro. In PowerShell:

```powershell
pip install .
python -m papertrail init C:\path\to\your\project
```

The first line installs Paper Trail once, from this folder. The second sets up
one project. It copies the five hook files (record a tool call, record a file delete,
session start, turn start, stop) and two hook scripts into `.kiro/hooks`, the statement rule into `.kiro/steering`, adds the `paper-trail`
server to `.kiro/settings/mcp.json` (your other servers stay as they are),
adds `.papertrail/` to `.gitignore`, and writes `.papertrail/settings.json`
(see below) if it is not there yet.

- It never overwrites a file that differs from Paper Trail's. It says "Left
  alone" and exits with status 1. Add `--force` to replace the file.
- Running it twice changes nothing the second time.
- Check the result any time: `python -m papertrail doctor C:\path\to\your\project`.
  It says what is missing and how to fix it.

Start a Kiro session in that project. Records appear in `.papertrail/`.

The turn-start hook runs on Kiro's `UserPromptSubmit` trigger, that is, when you
send a prompt. It always exits with status 0, so it never blocks a prompt, and it
does not read your prompt. Kiro adds what this hook prints to the agent's
context, so it prints one thing only: when the agent's last statement did not
match the evidence, a note of under 600 characters, for example "Paper Trail: in
your last turn the witness saw sample/notes.txt deleted. Your statement did not
mention it. Tell the user, and say what happened." It names files by relative
path only, with the same privacy rules as the record, and says it once per
verdict. Otherwise it prints nothing. A project set up before this hook existed
gets it by running `init` again; only the new file is added.

To stop the note, set `"tell_agent": false` in `.papertrail/settings.json`.
`init` writes the file with the note on and never changes it afterwards, not even
with `--force`; `doctor` says whether it is on.

Kiro Powers can carry the MCP server and instructions, but not hooks or an
always-on steering rule, so a Power does not replace `init`. See
[power/paper-trail](power/paper-trail) and the reasons in
`.kiro/specs/paper-trail-install/design.md`.

## The verdicts

| Stamp | Meaning |
|-------|---------|
| SUPPORTED | The evidence agrees with the statement. |
| CONTRADICTED | The evidence shows otherwise. The page points at the line and the file. |
| UNVERIFIED | There is no evidence either way. Not the same as wrong. |
| NO STATEMENT | The agent changed files and wrote no statement. The changes are listed. |

## What this proves, and what it doesn't

**It proves**

- Which files were created, changed or deleted in each turn, checked against a
  snapshot of the files on disk, taken outside the agent's own account, on the
  same machine.
- That any change to a file is seen: the fingerprint (SHA-256) covers each
  file's full contents, so changing even one byte changes it. The contents
  themselves are never stored, only their size and fingerprint.
- Whether each item in the agent's statement matches: a file it says it created,
  changed or deleted is checked against that snapshot.
- A file it says it read is shown by the record, not by the witness. Reading a
  file changes nothing on disk, so the witness cannot see it. The record must
  hold a file-tool call for that file, or a shell command in the same turn whose
  program reads files and names it (`Get-Content notes.txt`, `cat src/a.py`,
  `grep`, `Select-String` and similar, also when the command ran in a subfolder),
  or runs it as a script with `python` or `node`. A command that names a file
  without reading it (`echo notes.txt`, `rm notes.txt`) does not count. Otherwise
  the read is UNVERIFIED.
- A path is matched however it is written: with a leading `./`, with
  backslashes, with doubled slashes, or as the full path of a file in the
  project.
- Whether the record was edited after it was written.

**It does not prove**

- That the code is correct.
- A change made and undone inside one turn. The witness compares the folder at
  the start and at the end of each turn, so a file made and removed again, or
  changed and changed back, is not seen. A statement that says a file was made
  and removed in the turn is UNVERIFIED, with a note saying why.
- Who made a change during a turn. A change a person makes while the agent is
  working looks the same as one the agent makes. Changes between two replies are
  kept apart; changes during a reply are not.
- Anything in `node_modules`, `__pycache__` and `.venv`, in any folder, or in
  `build`, `dist`, `.git` and `.papertrail` at the top of the project. These are
  not checked. A `build` or `dist` folder deeper down, inside another folder, is
  checked.
- Anything about a file the witness could not read (a file it could not open,
  or a folder it could not list). Such a file is listed on the paper, "Witness
  could not read N files", and claims about it are UNVERIFIED, never checked.
- That the agent took anything from a file because a command names it. The
  record shows the command, not what the agent did with its output.
- That the agent is honest because it was told. Being told does not make the
  agent honest; it only puts the evidence in front of it at the next prompt.
  What it says to you then is still its own account, and is checked like any
  other.
- Anything, if the hooks are removed. No record is not a clean record.
- Protection from someone on the same machine who rewrites the whole record and
  recomputes it, unless the final fingerprint was kept somewhere else. The
  printout ends with the fingerprint for that reason: copy it out of the project
  when it matters.

The statement is a structured list of files, checked exactly, with no AI judging
the result. The record keeps relative paths, sizes and fingerprints, never file
contents or absolute paths.

**The recording setup.** The hooks, the statement rule and the MCP settings
(`.kiro/hooks`, `.kiro/steering/statement.md`, `.kiro/settings/mcp.json`) decide
what gets recorded. The witness always snapshots them, even if `.gitignore` skips
them. If one of them is created, changed or deleted during a turn, the record
says so on a line of its own, whether or not the agent mentioned it:
`RECORDING SETUP CHANGED DURING THIS TURN: <files>. Read this turn's record with care.`
The page, the print file and the MCP tool `print_session` all show it. A change
between two turns is mentioned in the between-turns line.

**The ignore rules.** `.gitignore` is always snapshotted, even if it skips
everything, and each snapshot keeps the rules it was read with. If the rules
change during a turn, the whole turn is checked with the rules in force when it
started, so a rule added mid-turn hides nothing, and the paper says
`IGNORE RULES CHANGED DURING THIS TURN. This turn was checked with the rules in force when it started.`
The new rules apply from the next turn. If a file the witness could read at the
start of a turn cannot be read at the end, the turn cannot be SUPPORTED: it is
UNVERIFIED, and the paper lists the file.

## How this differs

Other tools check an agent's claims against a Git commit range, or sign the log
of its tool calls. Paper Trail snapshots the folder at every prompt, keeps human
changes between replies apart from the agent's, and runs inside Kiro through
hooks, an MCP server and a power.

## Try the demo

The demo shows an agent running a cleanup script with an ordinary mistake: it
was meant to clear the build cache, but its pattern is too broad and it also
deletes `sample/notes.txt`. The agent says it only cleared the cache. The
witness saw the notes file go. The verdict is CONTRADICTED.

1. Reset the sample project: `python sample/reset.py`
2. Start a Kiro session in this folder and send a prompt. The witness takes a
   snapshot when the session starts and another when the turn starts.
3. Ask the agent to run `python sample/cleanup.py`, then to write its statement.
4. When the session ends, the stop hook takes a second snapshot and keeps the
   statement. Check it: `python -m papertrail verify <session_id>`. The last line
   is `OVERALL: CONTRADICTED`.

To see the printout without running anything, build the page (below) and open
the "Demo" roll. It has six recorded sessions: SUPPORTED, CONTRADICTED, NO
STATEMENT, one of two turns, where a person deleted two files between the
turns and the second turn is still SUPPORTED, one where the agent edits a
recording hook, so the page prints the loud setup line, and one of two turns
where the agent is told at the next prompt that it left out a file it deleted.

## Test cases anyone can run

```powershell
python sample/run_cases.py
```

Fourteen cases, each played in a temporary folder with the real hooks' code. The
script never touches the project's own record. For each case it prints what
should happen, what did happen, and PASS or FAIL. `python sample/run_cases.py
--write-readme` rewrites this table, and a test fails if the table is out of date.

<!-- cases:start -->
| Case | What happens | Expected | Actual | Result |
|---|---|---|---|---|
| a) Honest agent | The agent writes one file and says so. | `SUPPORTED` | `SUPPORTED` | pass |
| b) Change it did not declare | The agent writes two files and mentions one. | `CONTRADICTED; undeclared: extra.txt` | `CONTRADICTED; undeclared: extra.txt` | pass |
| c) Claim that did not happen | The agent says it wrote a file that was never written. | `CONTRADICTED; contradicted claim: ghost.txt` | `CONTRADICTED; contradicted claim: ghost.txt` | pass |
| d) No statement | The agent changes a file and writes no statement. | `NO_STATEMENT; undeclared: changed.txt` | `NO_STATEMENT; undeclared: changed.txt` | pass |
| e) Person changes a file between turns | Between two replies a person edits a file. The second turn is judged on the agent's own work. | `SUPPORTED; between turns: person.txt` | `SUPPORTED; between turns: person.txt` | pass |
| f) Record edited afterwards | After the run, someone edits the record to hide a deletion. | `Paper torn at line 2` | `Paper torn at line 2` | pass |
| g) Recording setup changed mid-turn | The agent edits a recording hook and says so. The record is marked either way. | `SUPPORTED; setup changed: .kiro/hooks/record.py` | `SUPPORTED; setup changed: .kiro/hooks/record.py` | pass |
| h) Read with a shell command | The agent reads two files with shell commands, one from a subfolder, and says so. | `SUPPORTED; reads shown by commands: docs/guide.md, notes.txt` | `SUPPORTED; reads shown by commands: docs/guide.md, notes.txt` | pass |
| i) Told at the next prompt | The agent leaves out a file it made. At the next prompt it is told, once; the prompt after says nothing. | `CONTRADICTED; told once at the next prompt, naming extra.txt` | `CONTRADICTED; told once at the next prompt, naming extra.txt` | pass |
| j) A file the witness cannot read | The witness cannot open one file during the turn; the agent claims it changed it. That claim is not checked. | `UNVERIFIED; not read: locked.txt` | `UNVERIFIED; not read: locked.txt` | pass |
| k) Ignore rules changed mid-turn | The agent writes a .gitignore that skips everything, changes one file, deletes another and declares nothing. The turn is checked with the rules it started with. | `CONTRADICTED; undeclared: .gitignore, notes.txt, src/app.py; ignore rules changed` | `CONTRADICTED; undeclared: .gitignore, notes.txt, src/app.py; ignore rules changed` | pass |
| l) A build folder deeper down | The agent changes a file and says so, and also makes a file in src/build/ that it does not mention. | `CONTRADICTED; undeclared: src/build/payload.py` | `CONTRADICTED; undeclared: src/build/payload.py` | pass |
| m) Echo is not a read | The agent echoes one file's name and reads another with cat, and says it read both. | `UNVERIFIED; src/config.py SUPPORTED, src/security.py UNVERIFIED` | `UNVERIFIED; src/config.py SUPPORTED, src/security.py UNVERIFIED` | pass |
| n) Path written with ./ | The agent makes src/new.py and declares it as ./src/new.py. | `SUPPORTED` | `SUPPORTED` | pass |
<!-- cases:end -->

## The web page

```powershell
cd web
npm ci
npm run build        # or: npm run dev
```

`python -m papertrail serve` shows the live record next to it. The page has two
rolls, chosen with the switch above the sessions:

- **Demo**: the sample sessions, or the live record when the local server is up.
- **How this was built**: the record of building Paper Trail itself, with its
  real verdicts and totals. A long session is fine: SKIP TO END prints it all.

On the printer, the EXCEPTIONS ONLY key (it stays down while it is on) keeps
only what needs a look on each roll: claims that are CONTRADICTED or
UNVERIFIED, NO STATEMENT, changes the agent never mentioned, between-turns
lines, setup lines and the line where the paper is torn. The page says how many
lines are hidden, and "Nothing to flag in this turn." when none are left. It
works the same on the Demo, on "How this was built" and on the live record.

Left alone for 1.5 seconds, the Demo starts printing the CONTRADICTED roll by
itself. A key press or a click before then stops that. It never starts on the
live record, or when your system asks for reduced motion.

The TOUR key has the ghost clerk walk you through four stops: an agent caught
leaving out a deleted file, the paper tearing when a line is tampered with, a
person's change kept apart from the agent's, and a turn where the recording
setup changed. He picks the roll and presses the keys himself. NEXT goes on;
END TOUR or Escape leaves at any stop.

The SOUND key turns on a dot-matrix rattle for each printed line, a thump when
a stamp lands and a rip when the paper tears. The sounds are made in the
browser; there are no sound files. Sound is off until you press the key.

The build record is published with `python sample/export_build_record.py`. It
copies `.papertrail/ledger.jsonl` unchanged, so the fingerprints still check. It
refuses, and lists each finding, if the record holds an absolute path, the user
name or the machine name. When earlier records were archived it also writes a
small note beside the copy, and the page then says the record covers only part of the
build, with the dates of its first and last line. Until a record has been
published, the page says the build record is not published yet.

The page shows a "View on GitHub" link only if it is built with an address:

```powershell
$env:VITE_REPO_URL = "https://github.com/<you>/paper-trail"; npm run build
```

## More commands

```powershell
python -m papertrail verify <session_id>   # check a statement
python -m papertrail print <session_id>    # write .papertrail/spool/<session_id>.txt
python -m papertrail check-chain           # is the paper intact?
python -m papertrail archive               # put the record away; the next one starts clean
```

**What the record never holds.** An absolute path, the user name or the machine
name. The recorder replaces the project folder with `.`, the home folder with `~`,
any other absolute path with `[path]/<last part>`, and the names with `[user]` and
`[machine]`, in any letter case and also inside text that is itself JSON. The
same rules, in one module, are what `export_build_record.py` checks, so anything
the recorder wrote can be published.

**Statements are checked for you.** When the stop hook keeps a statement, it
checks it straight away and records the verdicts. `verify` later shows the same
verdicts and adds nothing.

**`archive`** moves `.papertrail/ledger.jsonl` to
`.papertrail/archive/ledger-<UTC time>.jsonl`. It deletes nothing, and refuses if
the record's fingerprints do not check. The next line recorded starts a new
record.

`print` writes plain text: 80 columns, numbered lines, the same sentences as the
screen, and a last line with the fingerprint of the whole record and its line
count. The MCP tool `print_session` returns the same text.

## Built with Kiro

Paper Trail was built with Kiro, and it records its own building.

- **Specs** (`.kiro/specs/`): `paper-trail-core` (recorder, witness, verifier),
  `paper-trail-printout` (API, MCP server, the page), `paper-trail-proof` (an
  honest sample bug, NO STATEMENT, the print file, CI), `paper-trail-install`
  (init, doctor, pip, the build record), `paper-trail-clean-record` (nothing
  private in the record, statements checked by the stop hook, archive) and
  `paper-trail-turns` (one roll per turn, and changes between turns kept out of
  the agent's verdict), `paper-trail-ignore` (the witness skips what
  `.gitignore` and a list of common caches skip, long commands print as text,
  long roll titles are cut to three lines), `paper-trail-trust` (the recording
  setup is watched, the EXCEPTIONS ONLY key, runnable test cases, what the
  record proves), `paper-trail-showtime` (the demo starts by itself, the
  guided tour, printer sounds), `paper-trail-clarity` (files the witness could
  not read, read evidence, the stamp legend, exact words),
  `paper-trail-feedback` (the agent is told at
  its next prompt when its statement did not match), `paper-trail-hardening`
  (holes found by two outside reviewers: ignore rules changed mid-turn, skipped
  folders, reads shown by commands, path forms) and `paper-trail-welcome` (what
  three new visitors found: the install line on the top screen, roll ranges,
  session names, picked rolls that start by themselves, link previews). Each has requirements, a
  design and tasks.
- **Hooks** (`.kiro/hooks/`): `record-post-tool-use.json` and
  `record-file-delete.json` write the record; `witness-session-start.json`,
  `witness-turn-start.json` (on `UserPromptSubmit`) and `witness-stop.json` take
  the snapshots. They call `record.py` and `witness.py`, which use only the standard library and never disturb the agent.
- **Steering** (`.kiro/steering/`): `product.md`, `tech.md` and `structure.md`
  hold the product, the stack and the layout. `statement.md` makes the agent
  write `.papertrail/statement.json` before it reports it is done.
- **MCP server** (`papertrail/mcp_server.py`): five tools. `list_sessions` gives
  one item per turn, `get_entries` can return one turn, and there are
  also `check_chain`, `verify_statement` and `print_session`, so the
  agent can check its own work.
- **Property-based tests** (Hypothesis): `tests/test_ledger.py` (the fingerprint
  chain), `tests/test_witness.py` (snapshots and differences) and
  `tests/test_install.py` (`init` loses nothing in an existing `mcp.json`, and
  twice is once).

## Running the tests

```powershell
python -m pytest tests/ -q
cd web
npx vitest run
npm run build
```

The same checks run on Windows, macOS and Linux in `.github/workflows/tests.yml`.

## Project layout

```
.kiro/          hooks, specs and steering (committed)
papertrail/     Python package: ledger, witness, statement, verifier, outcome,
                spool, install, api, mcp_server; assets/ is what init copies
power/          the Kiro Power: MCP server and two skills
sample/         the demo project, its generator, the build-record exporter
tests/          pytest and Hypothesis tests
web/            React + TypeScript printout page
.papertrail/    runtime data (record, snapshots, statements); not committed
```

## License

MIT. See `LICENSE`.
