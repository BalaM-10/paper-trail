# Design - Paper Trail Hardening
## R1 - Ignore rules
### Rules in the record
- `ignore.project_rules(root)` returns the rule lines of the top-level `.gitignore`
  (blank lines and comments dropped, line ends removed). `ignore.rules_sha256(rules)`
  is the SHA-256 of those lines joined with LF. `Matcher.from_rules(rules)` is the
  built-in list followed by those lines; `Matcher.load(root)` uses it.
- Every snapshot record stores `ignore_rules` and `ignore_sha256`. The rules are
  patterns from `.gitignore`, not file contents; they pass through the same privacy
  scrub as every other string. The fingerprint is compared, not the stored text, so
  a scrubbed pattern can never look like a change.
- This replaces a rule from `paper-trail-ignore` that the record never holds a
  pattern. The skipped paths themselves are still never recorded. Keeping the
  rules inside the hash-chained record means they cannot be changed afterwards
  without tearing the paper.
- `Matcher.matches` never ignores `.gitignore` at the top level, and the witness
  snapshots it like the recording setup.
### The stop
1. `on_stop` reads the record first, finds the baseline, then the current rules.
2. If the baseline stores rules and their fingerprint differs from the current one,
   the stop snapshot is read with `Matcher.from_rules(baseline rules)`, the baseline
   is filtered with the same matcher, and the stop record stores the baseline's rules
   plus `ignore_rules_changed: true`. A `witness` record with
   `event: "ignore_changed"` follows (after `setup_changed`, if any).
3. Otherwise the stop uses the current rules, as before. A baseline with no stored
   rules (older records) is filtered with the current rules: today's behaviour.
4. The next turn's snapshot is read with the current rules, so new rules apply from
   the next turn.
### The verifier
A stop that stores `ignore_rules` judges ignored claims with
`Matcher.from_rules(stop rules)`. A stop without them loads the current `.gitignore`,
as before.
### The line
`IGNORE RULES CHANGED DURING THIS TURN. This turn was checked with the rules in force
when it started.` Twin sentences in `spool.py` and `entryText.ts`, fixed by
`tests/fixtures/sentences.json`. On the page it uses the loud setup style; the print
file frames it with asterisks; EXCEPTIONS ONLY keeps it; the printed report lists it
with the setup lines.
## R2 - Skipped folders
`witness.TOP_LEVEL_SKIP = {.git, .papertrail, build, dist}` and
`witness.ANY_DEPTH_SKIP = {node_modules, __pycache__, .venv}`. `witness.is_skipped(path)`
is the one rule, used by the walk and by the verifier (which replaces `_in_excluded`).
`EXCLUDE` stays as the union, for callers that list the names.
## R3 - Read claims from commands
`commands.read_paths(command, cwd)` walks the command like `named_paths` (folders,
`cd`, quotes, options, globs), but takes words from a statement only when its
program reads files. The program is the first word's last path part, lower case,
without `.exe`. For `python`, `python3`, `py` and `node` the one word counted is the
script: the first word that is not an option; `-c`, `-m` (python) and `-e`, `-p`,
`--eval`, `--print` (node) mean there is no script; `-W`, `-X` (python) and `-r`,
`--require` (node) take the next word as their value. `named_paths` is unchanged.
The verifier builds its command index from `read_paths`.
## R4 - Path forms
`statement.clean_path(path, root)` (also reachable as `verifier.clean_path`):
backslashes to `/`, doubled slashes collapsed, an absolute path inside `root` made
relative (case-insensitive on Windows), leading `./` removed.
- `statement.parse(path, root)` cleans each listed path when it is given the project
  folder (the stop hook and `outcome` pass it). Before this, an absolute path made the
  whole statement unusable, so the turn had no verdict at all. A path outside the
  project is still refused. Two spellings of one path count once; the same spelling
  twice is still a duplicate.
- The verifier cleans every claim again before any lookup (in all four lists and in
  the list of claimed paths used for undeclared changes), so a statement read
  without the root is matched the same way.
- The statement record in the ledger keeps what the agent wrote; the verdict lines
  show the cleaned path.
## R5 - Made and removed
A claimed path in both `files_created` and `files_deleted` that is in neither the
stop snapshot nor the turn's deleted list (so in neither snapshot) gets UNVERIFIED
with `note: "made_and_removed"` on both claims. The sentence: "Agent said it created
x. Made and removed within the turn. The witness only sees the start and the end."
## R6 - Became unreadable
`on_stop` records `became_unreadable`: paths unreadable at stop that the baseline
snapshot held (a folder counts when the baseline held a file under it). When it is
present the verifier turns an overall SUPPORTED into UNVERIFIED. The "could not
read" line already follows the stop snapshot.
## R7, R8 - Cases and words
Cases k to n in `sample/run_cases.py`; the README count and table. The limits go
into "It does not prove" in the README and into `AboutPage.tsx`; the steering rule
gains one line in both copies.
## Tests
`tests/test_hardening.py` plays each attack through `on_start`, `on_turn_start` and
`on_stop`. `tests/test_commands.py` covers `read_paths`. Web tests cover the new
sentences, the loud line and the words in "About this page".
