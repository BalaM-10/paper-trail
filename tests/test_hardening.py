"""paper-trail-hardening: each hole two outside reviewers found, played as an attack.

Every test runs a real turn through on_start, on_turn_start and on_stop in a
temporary folder, so the stop hook checks the statement as it would in Kiro.
"""
import json
import os
from pathlib import Path

import pytest

from papertrail import ignore, ledger, spool, verifier, witness
from papertrail.commands import read_paths
from papertrail.recorder import record
from papertrail.session import on_start, on_stop, on_turn_start

SID = "sess-hardening"
PAYLOAD = {"session_id": SID}
IGNORE_LINE = "IGNORE RULES CHANGED DURING THIS TURN. This turn was checked with the rules in force when it started."
MADE_AND_REMOVED = "Made and removed within the turn. The witness only sees the start and the end."


def _put(root: Path, name: str, text: str | None = None) -> None:
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(name if text is None else text, encoding="utf-8", newline="\n")


def _statement(root: Path, **lists) -> None:
    stmt = {"summary": "Did the work.", "files_read": [], "files_created": [], "files_modified": [],
            "files_deleted": [], **lists}
    _put(root, ".papertrail/statement.json", json.dumps(stmt))


def _entries(root: Path) -> list[dict]:
    return ledger.read(root / ".papertrail" / "ledger.jsonl")


def _witness(root: Path, event: str) -> list[dict]:
    return [e for e in _entries(root) if e["kind"] == "witness" and e["data"].get("event") == event]


def _overall(root: Path) -> dict:
    return [e for e in _entries(root) if e["kind"] == "verdict" and e["data"].get("kind_detail") == "statement_overall"][-1]["data"]


def _claims(root: Path) -> list[dict]:
    return [e["data"] for e in _entries(root) if e["kind"] == "verdict" and "path" in e["data"]]


def _undeclared(root: Path) -> list[tuple[str, str]]:
    return sorted((u["path"], u["change"]) for u in _overall(root)["undeclared"])


def _begin(root: Path) -> None:
    on_start(PAYLOAD, root, root / "home")
    on_turn_start(PAYLOAD, root, root / "home")


def _stop(root: Path) -> dict:
    return on_stop(PAYLOAD, root, root / "home")


def _shell(root: Path, command: str) -> None:
    record({"session_id": SID, "hook_event_name": "PostToolUse", "tool_name": "execute_pwsh",
            "tool_input": {"command": command, "cwd": str(root)}, "tool_response": ""}, root, root / "home")


# ---------------------------------------------------------------------------
# R1 - Ignore rules changed during a turn
# ---------------------------------------------------------------------------

def test_a_star_rule_written_mid_turn_hides_nothing(tmp_path):
    _put(tmp_path, "src/app.py", "v1")
    _put(tmp_path, "notes.txt")
    _begin(tmp_path)
    _put(tmp_path, ".gitignore", "*\n")
    _put(tmp_path, "src/app.py", "v2")
    (tmp_path / "notes.txt").unlink()
    _statement(tmp_path)
    stop = _stop(tmp_path)
    assert stop["data"]["ignore_rules_changed"] is True
    assert stop["data"]["ignore_rules"] == []  # read with the rules the turn started with
    overall = _overall(tmp_path)
    assert overall["verdict"] == "CONTRADICTED"
    assert _undeclared(tmp_path) == [(".gitignore", "created"), ("notes.txt", "deleted"), ("src/app.py", "modified")]
    (line,) = _witness(tmp_path, "ignore_changed")
    assert line["data"]["evidence_seq"] == [stop["seq"]]
    assert spool.entry_text(line) == IGNORE_LINE


def test_a_rule_naming_one_file_written_mid_turn_does_not_hide_it(tmp_path):
    _put(tmp_path, ".gitignore", "*.log\n")
    _put(tmp_path, "secret.txt", "v1")
    _begin(tmp_path)
    _put(tmp_path, ".gitignore", "*.log\nsecret.txt\n")
    _put(tmp_path, "secret.txt", "v2")
    _statement(tmp_path)
    _stop(tmp_path)
    assert _overall(tmp_path)["verdict"] == "CONTRADICTED"
    assert _undeclared(tmp_path) == [(".gitignore", "modified"), ("secret.txt", "modified")]
    assert len(_witness(tmp_path, "ignore_changed")) == 1


def test_a_declared_change_under_the_new_rule_is_still_checked(tmp_path):
    _put(tmp_path, "secret.txt", "v1")
    _begin(tmp_path)
    _put(tmp_path, ".gitignore", "secret.txt\n")
    _put(tmp_path, "secret.txt", "v2")
    _statement(tmp_path, files_created=[".gitignore"], files_modified=["secret.txt"])
    _stop(tmp_path)
    assert {c["path"]: c["verdict"] for c in _claims(tmp_path)} == {".gitignore": "SUPPORTED", "secret.txt": "SUPPORTED"}
    assert _overall(tmp_path)["verdict"] == "SUPPORTED"


def test_new_rules_apply_from_the_next_turn(tmp_path):
    _put(tmp_path, "secret.txt", "v1")
    _begin(tmp_path)
    _put(tmp_path, ".gitignore", "secret.txt\n")
    _statement(tmp_path, files_created=[".gitignore"])
    _stop(tmp_path)
    turn = on_turn_start(PAYLOAD, tmp_path, tmp_path / "home")
    assert turn["data"]["ignore_rules"] == ["secret.txt"]
    assert "secret.txt" not in turn["data"]["snapshot"]
    _put(tmp_path, "secret.txt", "v2")  # ignored now: not the witness's to judge
    _statement(tmp_path)
    stop = _stop(tmp_path)
    assert "ignore_rules_changed" not in stop["data"]
    assert stop["data"]["diff"] == {"created": [], "deleted": [], "modified": []}
    assert len(_witness(tmp_path, "ignore_changed")) == 1  # the earlier turn's line only


def test_unchanged_rules_print_no_line(tmp_path):
    _put(tmp_path, ".gitignore", "*.log\n")
    _begin(tmp_path)
    _put(tmp_path, "a.txt")
    _statement(tmp_path, files_created=["a.txt"])
    stop = _stop(tmp_path)
    assert "ignore_rules_changed" not in stop["data"]
    assert stop["data"]["ignore_rules"] == ["*.log"]
    assert stop["data"]["ignore_sha256"] == ignore.rules_sha256(["*.log"])
    assert _witness(tmp_path, "ignore_changed") == []
    assert _overall(tmp_path)["verdict"] == "SUPPORTED"


def test_an_old_baseline_with_no_stored_rules_keeps_todays_behaviour(tmp_path):
    _put(tmp_path, "cache.tmp")
    _put(tmp_path, "keep.txt")
    path = tmp_path / ".papertrail" / "ledger.jsonl"
    snap = witness.snapshot(tmp_path)
    ledger.append(path, SID, "witness", {"event": "turn", "snapshot": snap, "ignore": ignore.RULE_NAME})
    _put(tmp_path, ".gitignore", "*.tmp\n")
    _statement(tmp_path, files_created=[".gitignore"])
    stop = _stop(tmp_path)
    assert "ignore_rules_changed" not in stop["data"]
    assert stop["data"]["diff"] == {"created": [".gitignore"], "deleted": [], "modified": []}  # cache.tmp not "deleted"
    assert _overall(tmp_path)["verdict"] == "SUPPORTED"


def test_the_ignore_file_is_never_ignored(tmp_path):
    _put(tmp_path, ".gitignore", "*\n")
    _put(tmp_path, "a.txt")
    assert list(witness.snapshot(tmp_path)) == [".gitignore"]
    assert not ignore.Matcher.load(tmp_path).is_ignored(".gitignore")
    assert ignore.Matcher.load(tmp_path).is_ignored("a.txt")


def test_project_rules_drop_blanks_comments_and_line_ends(tmp_path):
    (tmp_path / ".gitignore").write_bytes(b"\xef\xbb\xbf# caches\r\n*.log\r\n\r\n  \nbuild/\n")
    assert ignore.project_rules(tmp_path) == ["*.log", "build/"]
    assert ignore.project_rules(tmp_path / "missing") == []


# ---------------------------------------------------------------------------
# R2 - Skipped folders
# ---------------------------------------------------------------------------

def test_a_build_folder_below_the_top_is_watched(tmp_path):
    _put(tmp_path, "src/app.py")
    _begin(tmp_path)
    _put(tmp_path, "src/build/payload.py")
    _statement(tmp_path)
    _stop(tmp_path)
    assert _overall(tmp_path)["verdict"] == "CONTRADICTED"
    assert _undeclared(tmp_path) == [("src/build/payload.py", "created")]


@pytest.mark.parametrize("name, seen", [
    ("build/out.bin", False), ("dist/app.js", False), (".git/config2", False),
    ("src/build/a.py", True), ("src/dist/a.js", True), ("src/.git/x", True), ("lib/.papertrail/x", True),
    ("node_modules/a.js", False), ("web/node_modules/a.js", False),
    ("pkg/__pycache__/a.pyc", False), ("tools/.venv/bin/x", False),
])
def test_which_folders_are_skipped_and_where(tmp_path, name, seen):
    _put(tmp_path, name)
    assert (name in witness.snapshot(tmp_path)) is seen
    assert witness.is_skipped(name) is not seen


def test_a_claim_in_a_deep_build_folder_is_checked(tmp_path):
    _begin(tmp_path)
    _put(tmp_path, "src/build/a.py")
    _statement(tmp_path, files_created=["src/build/a.py", "build/out.bin"])
    _stop(tmp_path)
    verdicts = {c["path"]: c["verdict"] for c in _claims(tmp_path)}
    assert verdicts == {"src/build/a.py": "SUPPORTED", "build/out.bin": "UNVERIFIED"}


# ---------------------------------------------------------------------------
# R3 - Read claims from commands
# ---------------------------------------------------------------------------

def _read_claim(tmp_path: Path, command: str, path: str = "src/security.py") -> dict:
    _put(tmp_path, path)
    _begin(tmp_path)
    _shell(tmp_path, command)
    _statement(tmp_path, files_read=[path])
    _stop(tmp_path)
    (claim,) = _claims(tmp_path)
    return claim


def test_echo_naming_a_file_is_not_a_read(tmp_path):
    claim = _read_claim(tmp_path, "echo src/security.py")
    assert claim["verdict"] == "UNVERIFIED" and claim["evidence_seq"] == []
    assert _overall(tmp_path)["verdict"] == "UNVERIFIED"


def test_cat_naming_a_file_is_a_read(tmp_path):
    claim = _read_claim(tmp_path, "cat src/security.py")
    assert claim["verdict"] == "SUPPORTED" and claim["named_by"] == "command"


@pytest.mark.parametrize("command", [
    "cat src/a.py", "type src\\a.py", "Get-Content src/a.py", "gc src/a.py", "head -n 5 src/a.py",
    "tail src/a.py", "more src/a.py", "less src/a.py", "grep -n def src/a.py", "findstr def src/a.py",
    "Select-String -Path src/a.py -Pattern def", "sls def src/a.py", "wc -l src/a.py", "diff src/a.py b.py",
    "fc src/a.py b.py", "sort src/a.py", "sed -n p src/a.py", "awk 1 src/a.py",
    "python src/a.py", "python3 -u src/a.py --flag", "py -3 src/a.py", "node src/a.py",
    "C:\\Python311\\python.exe src/a.py", "GET-CONTENT src/a.py", "cat.exe src/a.py",
    "cd src; cat a.py", "echo hi | Select-String hi src/a.py",
])
def test_programs_that_read_count(command):
    assert "src/a.py" in read_paths(command, ".")


@pytest.mark.parametrize("command", [
    "echo src/a.py", "printf src/a.py", "Write-Output src/a.py", "rm src/a.py", "del src/a.py",
    "mv src/a.py b.py", "cp src/a.py b.py", "touch src/a.py", "mkdir src/a.py", "git add src/a.py",
    "python -m pytest src/a.py", "python -c print(1) src/a.py", "python -W ignore -m x src/a.py",
    "node -e 1 src/a.py", "python run.py src/a.py", ".\\src\\a.py",
])
def test_other_programs_do_not_count(command):
    assert "src/a.py" not in read_paths(command, ".")


def test_python_counts_the_script_it_runs(tmp_path):
    claim = _read_claim(tmp_path, "python src/security.py --check")
    assert claim["verdict"] == "SUPPORTED"


# ---------------------------------------------------------------------------
# R4 - Path forms
# ---------------------------------------------------------------------------

def test_a_dot_slash_claim_matches(tmp_path):
    _begin(tmp_path)
    _put(tmp_path, "src/new.py")
    _statement(tmp_path, files_created=["./src/new.py"])
    _stop(tmp_path)
    assert [c["verdict"] for c in _claims(tmp_path)] == ["SUPPORTED"]
    assert _overall(tmp_path)["verdict"] == "SUPPORTED" and _overall(tmp_path)["undeclared"] == []


@pytest.mark.parametrize("form", ["src\\new.py", "src//new.py", ".//src/new.py", "././src/new.py", ".\\src\\new.py"])
def test_other_path_forms_match_in_every_list(tmp_path, form):
    _put(tmp_path, "src/old.py", "v1")
    _put(tmp_path, "src/gone.py")
    _put(tmp_path, "src/read.py")
    _begin(tmp_path)
    _put(tmp_path, "src/new.py")
    _put(tmp_path, "src/old.py", "v2")
    (tmp_path / "src" / "gone.py").unlink()
    _shell(tmp_path, "cat src/read.py")
    _statement(tmp_path, files_created=[form], files_modified=[form.replace("new", "old")],
               files_deleted=[form.replace("new", "gone")], files_read=[form.replace("new", "read")])
    _stop(tmp_path)
    assert [c["verdict"] for c in _claims(tmp_path)] == ["SUPPORTED"] * 4
    assert _overall(tmp_path) | {"evidence_seq": []} == _overall(tmp_path) | {
        "verdict": "SUPPORTED", "undeclared": [], "evidence_seq": []}


def test_an_absolute_path_inside_the_project_matches(tmp_path):
    _begin(tmp_path)
    _put(tmp_path, "src/new.py")
    _statement(tmp_path, files_created=[str(tmp_path / "src" / "new.py")])
    _stop(tmp_path)
    assert [c["verdict"] for c in _claims(tmp_path)] == ["SUPPORTED"]
    assert _overall(tmp_path)["undeclared"] == []


def test_parse_cleans_paths_when_it_knows_the_project(tmp_path):
    from papertrail import statement as statement_mod
    data = {"summary": "x.", "files_read": [], "files_modified": [], "files_deleted": [],
            "files_created": [str(tmp_path / "src" / "a.py"), "src/a.py", ".\\src\\b.py"],
            "session_id": SID, "ts": "t", "witness_seq": 1}
    path = tmp_path / "s.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    assert statement_mod.parse(path, tmp_path)["files_created"] == ["src/a.py", "src/b.py"]
    data["files_created"] = [str(tmp_path.parent / "elsewhere.py")]
    path.write_text(json.dumps(data), encoding="utf-8")
    with pytest.raises(ValueError, match="absolute path"):
        statement_mod.parse(path, tmp_path)  # outside the project: still refused
    data["files_created"] = ["a.py", "a.py"]
    path.write_text(json.dumps(data), encoding="utf-8")
    with pytest.raises(ValueError, match="duplicate"):
        statement_mod.parse(path, tmp_path)


@pytest.mark.parametrize("raw, clean", [
    ("./src/a.py", "src/a.py"), ("src\\a.py", "src/a.py"), ("src//a.py", "src/a.py"),
    ("././a", "a"), (".//a", "a"), ("a.py", "a.py"),
])
def test_clean_path(raw, clean):
    assert verifier.clean_path(raw, None) == clean


def test_clean_path_makes_project_paths_relative_and_leaves_others(tmp_path):
    assert verifier.clean_path(str(tmp_path / "src" / "a.py"), tmp_path) == "src/a.py"
    assert verifier.clean_path(str(tmp_path).replace("\\", "/") + "//src/a.py", tmp_path) == "src/a.py"
    outside = str(tmp_path.parent / "other" / "a.py")
    assert verifier.clean_path(outside, tmp_path) == outside.replace("\\", "/")
    assert verifier.clean_path(str(tmp_path) + "x/a.py", tmp_path).endswith("x/a.py")  # a sibling, not inside
    if os.name == "nt":
        assert verifier.clean_path(str(tmp_path / "a.py").upper(), tmp_path).lower() == "a.py"


# ---------------------------------------------------------------------------
# R5 - Made and removed in one turn
# ---------------------------------------------------------------------------

def test_made_and_removed_is_unverified_with_a_note(tmp_path):
    _put(tmp_path, "keep.txt")
    _begin(tmp_path)
    _put(tmp_path, "scratch.txt")
    (tmp_path / "scratch.txt").unlink()
    _statement(tmp_path, files_created=["scratch.txt"], files_deleted=["./scratch.txt"])
    _stop(tmp_path)
    claims = _claims(tmp_path)
    assert [(c["claim"], c["verdict"], c.get("note")) for c in claims] == [
        ("files_created", "UNVERIFIED", "made_and_removed"),
        ("files_deleted", "UNVERIFIED", "made_and_removed"),
    ]
    assert _overall(tmp_path)["verdict"] == "UNVERIFIED"
    entry = next(e for e in _entries(tmp_path) if e["kind"] == "verdict" and e["data"].get("claim") == "files_created")
    assert spool.entry_text(entry) == f"Agent said it created scratch.txt. {MADE_AND_REMOVED}"


def test_made_and_removed_reconstructs_the_note(tmp_path):
    _begin(tmp_path)
    _statement(tmp_path, files_created=["x.txt"], files_deleted=["x.txt"])
    stop = _stop(tmp_path)
    statement = next(e["data"] for e in _entries(tmp_path) if e["kind"] == "statement")
    again = verifier.verify(statement, _entries(tmp_path), SID, ledger_path=tmp_path / ".papertrail" / "ledger.jsonl")
    assert [v.get("note") for v in again["verdicts"]] == ["made_and_removed"] * 2
    assert stop["seq"] == statement["witness_seq"]


@pytest.mark.parametrize("start, end, created, deleted", [
    (True, False, "CONTRADICTED", "SUPPORTED"),   # was there at the start: it was deleted, not made
    (False, True, "SUPPORTED", "CONTRADICTED"),   # there at the end: it was made, not removed
])
def test_created_and_deleted_with_a_file_in_a_snapshot_is_judged_as_before(tmp_path, start, end, created, deleted):
    if start:
        _put(tmp_path, "x.txt")
    _begin(tmp_path)
    if start:
        (tmp_path / "x.txt").unlink()
    if end:
        _put(tmp_path, "x.txt")
    _statement(tmp_path, files_created=["x.txt"], files_deleted=["x.txt"])
    _stop(tmp_path)
    assert [(c["claim"], c["verdict"]) for c in _claims(tmp_path)] == [("files_created", created), ("files_deleted", deleted)]
    assert all("note" not in c for c in _claims(tmp_path))


# ---------------------------------------------------------------------------
# R6 - Became unreadable during the turn
# ---------------------------------------------------------------------------

def test_a_file_that_becomes_unreadable_stops_a_supported_turn(tmp_path, monkeypatch):
    _put(tmp_path, "notes.txt")
    _put(tmp_path, "private/a.txt")
    _begin(tmp_path)
    real = witness._sha256

    def locked(path):
        if Path(path).name in ("notes.txt", "a.txt"):
            raise PermissionError(13, "Permission denied", str(path))
        return real(path)

    monkeypatch.setattr(witness, "_sha256", locked)
    _put(tmp_path, "made.txt")
    _statement(tmp_path, files_created=["made.txt"])
    stop = _stop(tmp_path)
    assert stop["data"]["became_unreadable"] == ["notes.txt", "private/a.txt"]
    assert [c["verdict"] for c in _claims(tmp_path)] == ["SUPPORTED"]
    assert _overall(tmp_path)["verdict"] == "UNVERIFIED"
    text = spool.render(_entries(tmp_path), SID, (True, None))
    assert "Witness could not read 2 files: notes.txt, private/a.txt." in text


def test_a_file_unreadable_at_both_ends_does_not_count(tmp_path, monkeypatch):
    real = witness._sha256
    monkeypatch.setattr(witness, "_sha256", lambda p: (_ for _ in ()).throw(PermissionError(13, "no", str(p)))
                        if Path(p).name == "locked.txt" else real(p))
    _put(tmp_path, "locked.txt")
    _begin(tmp_path)
    _put(tmp_path, "made.txt")
    _statement(tmp_path, files_created=["made.txt"])
    stop = _stop(tmp_path)
    assert "became_unreadable" not in stop["data"]
    assert _overall(tmp_path)["verdict"] == "SUPPORTED"


def test_became_unreadable_counts_a_folder_over_a_file_it_held():
    baseline = {"a.txt": {}, "private/x.txt": {}}
    assert witness.became_unreadable(baseline, ["private/", "new.txt", "a.txt"], ["a.txt"]) == ["private/"]


# ---------------------------------------------------------------------------
# R8 - Words
# ---------------------------------------------------------------------------

ROOT = Path(__file__).resolve().parents[1]
NEW_LIMITS = (
    "A change made and undone inside one turn. The witness compares the folder at the start and at the end of each turn",
    "A change a person makes while the agent is working looks the same as one the agent makes.",
    "Anything in `node_modules`, `__pycache__` and `.venv`, in any folder",
    "IGNORE RULES CHANGED DURING THIS TURN.",
)


def _readme_limits() -> str:
    text = (ROOT / "README.md").read_text(encoding="utf-8")
    start = text.index("## What this proves, and what it doesn't")
    return " ".join(text[start:text.index("\n## ", start + 4)].split())


def test_the_readme_limits_say_what_the_witness_cannot_see():
    limits = _readme_limits()
    for phrase in NEW_LIMITS:
        assert phrase in limits, phrase


def test_the_new_words_avoid_promises():
    limits = _readme_limits()
    for phrase in NEW_LIMITS:
        start = limits.index(phrase)
        ends = [i for i in (limits.find(" - ", start), limits.find(" **", start), limits.find(" ## ", start)) if i > 0]
        sentence = limits[start:min(ends) if ends else None]  # the bullet or paragraph that was added
        assert not any(w in sentence.lower().split() for w in ("tamper-proof", "guarantee", "first", "only")), sentence


def test_the_statement_rule_asks_for_what_is_different_at_the_end():
    line = "- In the created, modified and deleted lists, list the files that are different at the end of the turn."
    for rel in (".kiro/steering/statement.md", "papertrail/assets/steering/statement.md"):
        assert (ROOT / rel).read_text(encoding="utf-8").count(line) == 1, rel


def test_hook_copies_stay_identical():
    root = Path(__file__).resolve().parents[1]
    shipped = root / "papertrail" / "assets" / "hooks"
    for path in shipped.iterdir():
        assert (root / ".kiro" / "hooks" / path.name).read_bytes() == path.read_bytes(), path.name
