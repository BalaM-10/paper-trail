"""Files the witness could not read (paper-trail-clarity, R1).

The tests make a read fail on purpose, by replacing the witness's file reader and the
folder lister for chosen paths, so they behave the same on every system. Case j in
sample/run_cases.py does it for real (tests/test_run_cases.py).
"""
import json
import os
from pathlib import Path

import pytest

from papertrail import ledger, spool, verifier, witness
from papertrail.mcp_server import handle_print_session
from papertrail.session import on_start, on_stop, on_turn_start

SID = "sess-unreadable"
PAYLOAD = {"session_id": SID}


def _put(root: Path, *names: str) -> None:
    for name in names:
        (root / name).parent.mkdir(parents=True, exist_ok=True)
        (root / name).write_text(name, encoding="utf-8")


def _statement(root: Path, **lists) -> None:
    stmt = {"summary": "Did the work.", "files_read": [], "files_created": [], "files_modified": [],
            "files_deleted": [], **lists}
    (root / ".papertrail").mkdir(parents=True, exist_ok=True)
    (root / ".papertrail" / "statement.json").write_text(json.dumps(stmt), encoding="utf-8")


def _entries(root: Path) -> list[dict]:
    return ledger.read(root / ".papertrail" / "ledger.jsonl")


def _witness(root: Path, event: str) -> list[dict]:
    return [e for e in _entries(root) if e["kind"] == "witness" and e["data"].get("event") == event]


def _overall(root: Path) -> dict:
    return [e for e in _entries(root) if e["kind"] == "verdict" and e["data"].get("kind_detail") == "statement_overall"][-1]["data"]


def _claims(root: Path) -> dict[tuple[str, str], str]:
    return {(e["data"]["claim"], e["data"]["path"]): e["data"]["verdict"]
            for e in _entries(root) if e["kind"] == "verdict" and "path" in e["data"]}


class Locks:
    """Which files and folders the witness cannot read right now."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch, root: Path):
        self.root = root
        self.files: set[str] = set()
        self.folders: set[str] = set()
        real_read = witness._sha256
        real_scandir = os.scandir

        def read(path: Path) -> str:
            if Path(path).relative_to(root).as_posix() in self.files:
                raise PermissionError(13, "Permission denied", str(path))
            return real_read(path)

        def scandir(path=None):
            if path is not None:
                try:
                    rel = Path(path).relative_to(root).as_posix()
                except ValueError:
                    rel = None
                if rel in self.folders:
                    raise PermissionError(13, "Permission denied", str(path))
            return real_scandir(path) if path is not None else real_scandir()

        monkeypatch.setattr(witness, "_sha256", read)
        monkeypatch.setattr(os, "scandir", scandir)


@pytest.fixture
def locks(monkeypatch, tmp_path) -> Locks:
    return Locks(monkeypatch, tmp_path)


# ---------------------------------------------------------------------------
# The witness
# ---------------------------------------------------------------------------

def test_a_file_it_cannot_read_is_listed_and_left_out_of_the_snapshot(tmp_path, locks):
    _put(tmp_path, "a.txt", "locked.txt", "src/deep.txt")
    locks.files = {"locked.txt", "src/deep.txt"}
    snap, unreadable = witness.read_project(tmp_path)
    assert sorted(snap) == ["a.txt"]
    assert unreadable == ["locked.txt", "src/deep.txt"]
    assert witness.snapshot(tmp_path) == snap  # the old call still gives the snapshot alone


def test_a_folder_it_cannot_list_is_listed_with_a_slash(tmp_path, locks):
    _put(tmp_path, "a.txt", "private/x.txt", "private/y/z.txt")
    locks.folders = {"private"}
    snap, unreadable = witness.read_project(tmp_path)
    assert sorted(snap) == ["a.txt"]
    assert unreadable == ["private/"]


def test_a_setup_file_it_cannot_read_is_listed_too(tmp_path, locks):
    _put(tmp_path, ".kiro/hooks/record.py")
    (tmp_path / ".gitignore").write_text(".kiro/\n", encoding="utf-8")  # read only through the setup rule
    locks.files = {".kiro/hooks/record.py"}
    snap, unreadable = witness.read_project(tmp_path)
    assert ".kiro/hooks/record.py" not in snap
    assert unreadable == [".kiro/hooks/record.py"]


def test_when_everything_can_be_read_nothing_is_listed_and_records_are_as_before(tmp_path):
    _put(tmp_path, "a.txt")
    assert witness.read_project(tmp_path)[1] == []
    on_start(PAYLOAD, tmp_path, tmp_path / "home")
    on_turn_start(PAYLOAD, tmp_path, tmp_path / "home")
    _statement(tmp_path)
    on_stop(PAYLOAD, tmp_path, tmp_path / "home")
    for e in _entries(tmp_path):
        assert "unreadable" not in e["data"] and "unreadable_before" not in e["data"]


def test_unknown_covers_a_listed_file_and_anything_in_a_listed_folder():
    listed = ["locked.txt", "private/"]
    assert witness.unknown("locked.txt", listed)
    assert witness.unknown("private/a/b.txt", listed)
    assert not witness.unknown("privatefile.txt", listed)
    assert not witness.unknown("a.txt", listed)
    assert not witness.unknown("a.txt", [])


def test_the_comparison_leaves_out_what_could_not_be_read():
    old = {"a.txt": {"size": 1, "sha256": "1"}, "gone.txt": {"size": 1, "sha256": "1"}, "p/x": {"size": 1, "sha256": "1"}}
    new = {"a.txt": {"size": 1, "sha256": "2"}, "came.txt": {"size": 1, "sha256": "1"}}
    assert witness.diff(old, new) == {"created": ["came.txt"], "deleted": ["gone.txt", "p/x"], "modified": ["a.txt"]}
    assert witness.diff(old, new, ["gone.txt", "came.txt", "p/"]) == {"created": [], "deleted": [], "modified": ["a.txt"]}


# ---------------------------------------------------------------------------
# The records
# ---------------------------------------------------------------------------

def test_each_snapshot_record_lists_what_it_could_not_read(tmp_path, locks):
    _put(tmp_path, "a.txt", "locked.txt")
    locks.files = {"locked.txt"}
    start = on_start(PAYLOAD, tmp_path, tmp_path / "home")
    turn = on_turn_start(PAYLOAD, tmp_path, tmp_path / "home")
    _statement(tmp_path)
    stop = on_stop(PAYLOAD, tmp_path, tmp_path / "home")
    assert start["data"]["unreadable"] == ["locked.txt"]
    assert turn["data"]["unreadable"] == ["locked.txt"]
    assert stop["data"]["unreadable"] == ["locked.txt"]
    assert stop["data"]["unreadable_before"] == ["locked.txt"]  # the turn start could not read it either
    text = (tmp_path / ".papertrail" / "ledger.jsonl").read_text(encoding="utf-8")
    assert str(tmp_path) not in text and str(tmp_path).replace("\\", "\\\\") not in text  # relative paths only
    assert ledger.verify_chain(tmp_path / ".papertrail" / "ledger.jsonl") == (True, None)


def test_a_file_that_becomes_unreadable_is_not_called_deleted_or_undeclared(tmp_path, locks):
    _put(tmp_path, "a.txt", "notes.txt")
    on_start(PAYLOAD, tmp_path, tmp_path / "home")
    on_turn_start(PAYLOAD, tmp_path, tmp_path / "home")
    locks.files = {"notes.txt"}  # still there, but the witness cannot open it at the stop
    _put(tmp_path, "made.txt")
    _statement(tmp_path, files_created=["made.txt"])
    stop = on_stop(PAYLOAD, tmp_path, tmp_path / "home")
    assert stop["data"]["diff"] == {"created": ["made.txt"], "deleted": [], "modified": []}
    assert stop["data"]["unreadable"] == ["notes.txt"] and "unreadable_before" not in stop["data"]
    assert stop["data"]["became_unreadable"] == ["notes.txt"]
    overall = _overall(tmp_path)
    # Not undeclared, but not SUPPORTED either: what happened to it is unknown
    # (paper-trail-hardening, R6).
    assert overall["undeclared"] == [] and overall["verdict"] == "UNVERIFIED"


def test_a_file_that_becomes_readable_is_not_called_created(tmp_path, locks):
    _put(tmp_path, "a.txt", "notes.txt")
    locks.files = {"notes.txt"}
    on_start(PAYLOAD, tmp_path, tmp_path / "home")
    on_turn_start(PAYLOAD, tmp_path, tmp_path / "home")
    locks.files = set()
    _statement(tmp_path)
    stop = on_stop(PAYLOAD, tmp_path, tmp_path / "home")
    assert stop["data"]["diff"]["created"] == []
    assert stop["data"]["unreadable_before"] == ["notes.txt"]
    assert _overall(tmp_path)["verdict"] == "SUPPORTED"


def test_an_unreadable_file_alone_never_makes_no_statement(tmp_path, locks):
    _put(tmp_path, "a.txt", "notes.txt")
    on_start(PAYLOAD, tmp_path, tmp_path / "home")
    on_turn_start(PAYLOAD, tmp_path, tmp_path / "home")
    locks.files = {"notes.txt"}
    on_stop(PAYLOAD, tmp_path, tmp_path / "home")  # no statement
    assert [e for e in _entries(tmp_path) if e["kind"] == "verdict"] == []


def test_between_turns_leaves_it_out_too(tmp_path, locks):
    _put(tmp_path, "a.txt", "notes.txt")
    on_start(PAYLOAD, tmp_path, tmp_path / "home")
    on_turn_start(PAYLOAD, tmp_path, tmp_path / "home")
    _statement(tmp_path)
    on_stop(PAYLOAD, tmp_path, tmp_path / "home")
    locks.files = {"notes.txt"}
    on_turn_start(PAYLOAD, tmp_path, tmp_path / "home")
    assert _witness(tmp_path, "between_turns") == []


# ---------------------------------------------------------------------------
# The verdict
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("claim", ["files_created", "files_modified", "files_deleted", "files_read"])
def test_a_claim_about_an_unreadable_file_is_unverified(tmp_path, locks, claim):
    _put(tmp_path, "a.txt", "locked.txt")
    locks.files = {"locked.txt"}
    on_start(PAYLOAD, tmp_path, tmp_path / "home")
    on_turn_start(PAYLOAD, tmp_path, tmp_path / "home")
    _statement(tmp_path, **{claim: ["locked.txt"]})
    on_stop(PAYLOAD, tmp_path, tmp_path / "home")
    assert _claims(tmp_path) == {(claim, "locked.txt"): "UNVERIFIED"}
    assert _overall(tmp_path)["verdict"] == "UNVERIFIED"


def test_a_read_claim_is_unverified_even_with_a_read_on_record(tmp_path, locks):
    from papertrail.recorder import record

    _put(tmp_path, "locked.txt")
    locks.files = {"locked.txt"}
    on_start(PAYLOAD, tmp_path, tmp_path / "home")
    on_turn_start(PAYLOAD, tmp_path, tmp_path / "home")
    record({"session_id": SID, "tool_name": "read_file", "tool_input": {"path": str(tmp_path / "locked.txt")},
            "hook_event_name": "PostToolUse", "tool_response": ""}, tmp_path, tmp_path / "home")
    _statement(tmp_path, files_read=["locked.txt"])
    on_stop(PAYLOAD, tmp_path, tmp_path / "home")
    assert _claims(tmp_path) == {("files_read", "locked.txt"): "UNVERIFIED"}


def test_a_file_in_an_unlisted_folder_is_unverified_too(tmp_path, locks):
    _put(tmp_path, "a.txt", "private/x.txt")
    locks.folders = {"private"}
    on_start(PAYLOAD, tmp_path, tmp_path / "home")
    on_turn_start(PAYLOAD, tmp_path, tmp_path / "home")
    _put(tmp_path, "made.txt")
    _statement(tmp_path, files_modified=["private/x.txt"], files_created=["made.txt"])
    on_stop(PAYLOAD, tmp_path, tmp_path / "home")
    assert _claims(tmp_path) == {("files_modified", "private/x.txt"): "UNVERIFIED", ("files_created", "made.txt"): "SUPPORTED"}


def test_claims_about_readable_files_are_judged_as_before(tmp_path, locks):
    _put(tmp_path, "a.txt", "locked.txt")
    locks.files = {"locked.txt"}
    on_start(PAYLOAD, tmp_path, tmp_path / "home")
    on_turn_start(PAYLOAD, tmp_path, tmp_path / "home")
    _statement(tmp_path, files_created=["ghost.txt"])
    on_stop(PAYLOAD, tmp_path, tmp_path / "home")
    assert _claims(tmp_path) == {("files_created", "ghost.txt"): "CONTRADICTED"}


def test_a_record_written_before_this_change_is_judged_as_before(tmp_path):
    lp = tmp_path / ".papertrail" / "ledger.jsonl"
    lp.parent.mkdir(parents=True)
    stop = ledger.append(lp, SID, "witness", {
        "event": "stop", "snapshot": {}, "baseline": "start",
        "diff": {"created": ["a.txt"], "modified": [], "deleted": []},
    })
    stmt = {"files_read": [], "files_created": ["a.txt"], "files_modified": [], "files_deleted": [], "witness_seq": stop["seq"]}
    assert verifier.verify(stmt, ledger.read(lp), SID, ledger_path=lp)["overall"] == "SUPPORTED"


def test_an_unreadable_path_written_into_a_diff_by_hand_is_not_undeclared(tmp_path):
    lp = tmp_path / ".papertrail" / "ledger.jsonl"
    lp.parent.mkdir(parents=True)
    stop = ledger.append(lp, SID, "witness", {
        "event": "stop", "snapshot": {}, "baseline": "start", "unreadable": ["locked.txt"],
        "diff": {"created": [], "modified": [], "deleted": ["locked.txt"]},
    })
    stmt = {"files_read": [], "files_created": [], "files_modified": [], "files_deleted": [], "witness_seq": stop["seq"]}
    result = verifier.verify(stmt, ledger.read(lp), SID, ledger_path=lp)
    assert result["undeclared"] == [] and result["overall"] == "SUPPORTED"


# ---------------------------------------------------------------------------
# The plain line
# ---------------------------------------------------------------------------

def test_the_line_says_how_many_and_names_the_first_five():
    assert spool.unreadable_text(["locked.txt"]) == "Witness could not read 1 file: locked.txt. Claims about them are not checked."
    assert spool.unreadable_text(list("abcdefg")) == "Witness could not read 7 files: a, b, c, d, e. Claims about them are not checked."


def test_the_print_file_and_print_session_show_it_right_after_the_snapshot(tmp_path, locks):
    _put(tmp_path, "a.txt", "locked.txt")
    locks.files = {"locked.txt"}
    on_start(PAYLOAD, tmp_path, tmp_path / "home")
    turn = on_turn_start(PAYLOAD, tmp_path, tmp_path / "home")
    _statement(tmp_path)
    on_stop(PAYLOAD, tmp_path, tmp_path / "home")
    lines = spool.render_session(tmp_path, SID).splitlines()
    at = next(i for i, line in enumerate(lines) if line.strip().startswith(f"{turn['seq']}  Witness took a snapshot"))
    # the print file wraps at 80 columns: read the "!" line with the rows that continue it
    # (a continuation row starts with spaces and has no line number or "!" of its own)
    wrapped = [lines[at + 1]]
    for line in lines[at + 2:]:
        if not line.startswith(" ") or line.strip()[:1].isdigit() or line.strip().startswith("!"):
            break
        wrapped.append(line)
    assert lines[at + 1].strip().startswith("!  ")
    flat = lambda text: " ".join(text.split())
    assert flat(" ".join(wrapped)) == flat("!  Witness could not read 1 file: locked.txt. Claims about them are not checked.")
    assert sum("Witness could not read" in line for line in lines) == 3  # start, turn start, stop
    assert handle_print_session(tmp_path, SID) == spool.render_session(tmp_path, SID)


def test_no_line_when_everything_could_be_read(tmp_path):
    _put(tmp_path, "a.txt")
    on_start(PAYLOAD, tmp_path, tmp_path / "home")
    assert "could not read" not in spool.render_session(tmp_path, SID)
