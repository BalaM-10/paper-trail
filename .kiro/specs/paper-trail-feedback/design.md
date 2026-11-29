# Design - Paper Trail Feedback

## Kiro's side

Kiro adds what a `UserPromptSubmit` command hook prints on standard output to the
agent's context, and a hook that exits with status 2 blocks the prompt
(paper-trail-turns, design). So the turn hook prints the note, and only the note,
and always exits 0.

## Modules

`papertrail/settings.py` (standard library only):
- `SETTINGS_PATH = ".papertrail/settings.json"`, `DEFAULTS = {"tell_agent": True}`.
- `read(root) -> (settings, problem)`: the file's values over the defaults;
  `problem` is a plain reason when the file is there but cannot be read (then the
  defaults hold).
- `tell_agent(root) -> bool`: only `"tell_agent": false` is off.
- `default_text()`: what `init` writes.

`papertrail/feedback.py` (standard library only, imported by the hook):
- `previous_verdict(entries, session_id, turn_seq)`: the newest overall verdict
  of the session whose `witness_seq` lies after the turn start before `turn_seq`
  (or after the start of the session) and before `turn_seq`. None on the first
  turn, or when that turn never stopped.
- `already_told(entries, session_id, verdict_seq)`: a `told` record for it exists.
- `what_to_say(verdict_entry, entries)`: the left-out changes (the verdict's
  `undeclared`, as path and change) and the wrong claims (the CONTRADICTED
  per-claim verdicts of the same stop, as path and claim).
- `note(verdict, left_out, wrong, limit=5)`: the sentences. At most `limit` files
  in all (left-out first), the rest counted; a path longer than 120 characters is
  cut with "...". Control characters become spaces. If the result is 600
  characters or more, it is built again with a smaller limit, down to none.
- `after_turn_start(payload, root, home, turn_entry) -> str | None`: the hook's
  entry point. Off, nothing due, or already told: None. Otherwise it scrubs the
  note with `privacy.scrub` (the same rules as the record), checks it with
  `privacy.find` (if anything is still found it uses the note with no files),
  appends the `told` record and returns the note.

Wording:
- CONTRADICTED, left out: "Paper Trail: in your last turn the witness saw
  sample/notes.txt deleted. Your statement did not mention it."
- CONTRADICTED, wrong claims: "Your statement said you deleted a.txt, but the
  witness did not see that." (or, alone, "Paper Trail: in your last turn your
  statement said ...").
- More wrong claims than room: "Your statement also claimed 2 more changes the
  witness did not see."
- NO_STATEMENT: "Paper Trail: in your last turn you changed files and wrote no
  statement. The witness saw a.txt created, b.txt deleted."
- Always last: "Tell the user, and say what happened."

## The hook

`witness.py` keeps its dispatch. After `turn` it calls
`feedback.after_turn_start` inside its own `try`. A failure there becomes an error
record (source `witness.py turn feedback`) and nothing is printed; the turn record
written before it stays. The note goes to `sys.stdout.buffer` as UTF-8 with one
newline, so a console code page cannot fail it; a failed write is ignored. Both
copies (`.kiro/hooks`, `papertrail/assets/hooks`) are the same file.

## The record

```
kind: "witness"
data: { event: "told", verdict: "CONTRADICTED" | "NO_STATEMENT",
        verdict_seq: N, witness_seq: <that verdict's stop>,
        evidence_seq: [N], turn_seq: <this turn start> }
```

It comes right after the turn start (and the between-turns line, if any), so it
opens the new roll. `witness` is an existing kind; the roll splitter moves only
`verdict` records, so this record stays in the turn it was written in.

Printed: `told_text(d)` / `toldText(d)`: "Agent was told what the witness saw in
the last turn (line N)." with N from `evidence_seq`. On the page it gets the class
`print-line--told`, styled like `print-line--between`; the printed report lists it
with the between-turns lines; `exceptions.ts` keeps it.

## The switch

`init` gains one step for `.papertrail/settings.json`: `created` when missing,
`unchanged` when present (whatever it holds, with or without `--force`).
`doctor` gains one check: "telling the agent about a mismatch at its next prompt:
on" (or "off, in .papertrail/settings.json"), and a warning when the file cannot
be read.

## Demo and cases

`sample/make_demo_ledger.py` gains `demo-session-f`: turn 1 the agent tidies a
folder, deleting an old file it does not mention (CONTRADICTED); turn 2 starts
with `feedback.after_turn_start`, which adds the told line; the agent says it
told the user, changes nothing, and is SUPPORTED. Nothing changes between the
turns, so the tour's between-turns stop still finds session D.

`sample/run_cases.py` gains case i: CONTRADICTED, then two prompts; expected
"CONTRADICTED; told once at the next prompt, naming extra.txt".

## Tests

| Area | File |
|---|---|
| Settings | `tests/test_settings.py` |
| Previous verdict, wording, limits, privacy, once only, switch | `tests/test_feedback.py` |
| The hook script as Kiro runs it | `tests/test_feedback.py`, `tests/test_turns.py` |
| init and doctor | `tests/test_install.py` |
| Sentences in both languages | `tests/fixtures/sentences.json` |
| Demo session F, counts | `tests/test_make_demo_ledger.py` and the counting tests |
| Page: quiet line, EXCEPTIONS ONLY | `web/src/__tests__/told.test.tsx` |
