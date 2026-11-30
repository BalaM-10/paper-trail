"""Tests for papertrail.feedback: the agent is told at its next prompt (paper-trail-feedback)."""
import io
import json
import os
import runpy
import subprocess
import sys
from pathlib import Path

import pytest
from hypothesis import given, settings as hsettings
from hypothesis import strategies as st

from papertrail import feedback, ledger, spool
from papertrail.session import on_start, on_stop, on_turn_start

ROOT = Path(__file__).resolve().parents[1]
HOOK = ROOT / ".kiro" / "hooks" / "witness.py"
SID = "sess-feedback"
PAYLOAD = {"session_id": SID}
EXAMPLE = ("Paper Trail: in your last turn the witness saw sample/notes.txt deleted. "
           "Your statement did not mention it. Tell the user, and say what happened.")


def _put(root: Path, *names: str) -> None:
    for name in names:
        (root / name).parent.mkdir(parents=True, exist_ok=True)
        (root / name).write_text(name, encoding="utf-8")


def _statement(root: Path, **lists) -> None:
    stmt = {"summary": "Did the work.", "files_read": [], "files_created": [], "files_modified": [],
            "files_deleted": [], **lists}
    _put(root, ".papertrail/x")
    (root / ".papertrail" / "statement.json").write_text(json.dumps(stmt), encoding="utf-8")


def _entries(root: Path) -> list[dict]:
    return ledger.read(root / ".papertrail" / "ledger.jsonl")


def _told(root: Path) -> list[dict]:
    return [e for e in _entries(root) if e["kind"] == "witness" and e["data"].get("event") == "told"]


def _prompt(root: Path) -> str | None:
    """The person sends a prompt: the turn is recorded, then the agent may be told."""
    turn = on_turn_start(PAYLOAD, root, root / "home")
    return feedback.after_turn_start(PAYLOAD, root, root / "home", turn)


def _overall(root: Path) -> dict:
    return [e for e in _entries(root) if e["kind"] == "verdict" and e["data"].get("kind_detail") == "statement_overall"][-1]


def _cleanup_turn(root: Path) -> None:
    """The demo story: a script deletes the notes file too, and the agent only mentions the cache."""
    _put(root, "sample/cache/output.bin", "sample/notes.txt")
    on_start(PAYLOAD, root, root / "home")
    assert _prompt(root) is None  # the first turn: nothing to tell
    (root / "sample" / "cache" / "output.bin").unlink()
    (root / "sample" / "notes.txt").unlink()
    _statement(root, files_deleted=["sample/cache/output.bin"])
    on_stop(PAYLOAD, root, root / "home")
    assert _overall(root)["data"]["verdict"] == "CONTRADICTED"


# ---------------------------------------------------------------------------
# When the agent is told
# ---------------------------------------------------------------------------

def test_after_a_contradicted_turn_the_next_prompt_tells_the_agent(tmp_path):
    _cleanup_turn(tmp_path)
    assert _prompt(tmp_path) == EXAMPLE


def test_it_is_told_once_however_many_prompts_follow(tmp_path):
    _cleanup_turn(tmp_path)
    assert _prompt(tmp_path) == EXAMPLE
    assert _prompt(tmp_path) is None
    assert _prompt(tmp_path) is None
    assert len(_told(tmp_path)) == 1


def test_the_told_record_names_the_verdict_and_holds_no_paths(tmp_path):
    _cleanup_turn(tmp_path)
    verdict = _overall(tmp_path)
    _prompt(tmp_path)
    (told,) = _told(tmp_path)
    turn = [e for e in _entries(tmp_path) if e["data"].get("event") == "turn"][-1]
    assert told["data"] == {
        "event": "told", "verdict": "CONTRADICTED", "verdict_seq": verdict["seq"],
        "witness_seq": verdict["data"]["witness_seq"], "evidence_seq": [verdict["seq"]], "turn_seq": turn["seq"],
    }
    assert told["seq"] == turn["seq"] + 1  # it opens the new turn
    assert "notes" not in json.dumps(told)
    assert ledger.verify_chain(tmp_path / ".papertrail" / "ledger.jsonl") == (True, None)


def test_the_told_line_prints_as_its_own_sentence(tmp_path):
    _cleanup_turn(tmp_path)
    verdict = _overall(tmp_path)
    _prompt(tmp_path)
    (told,) = _told(tmp_path)
    assert spool.entry_text(told) == f"Agent was told what the witness saw in the last turn (line {verdict['seq']})."
    text = spool.render_session(tmp_path, SID)
    assert f"Agent was told what the witness saw in the last turn (line {verdict['seq']})." in " ".join(text.split())


def test_after_no_statement_it_says_so(tmp_path):
    _put(tmp_path, "keep.txt")
    on_start(PAYLOAD, tmp_path, tmp_path / "home")
    _prompt(tmp_path)
    _put(tmp_path, "a.txt")
    (tmp_path / "keep.txt").unlink()
    on_stop(PAYLOAD, tmp_path, tmp_path / "home")
    assert _overall(tmp_path)["data"]["verdict"] == "NO_STATEMENT"
    assert _prompt(tmp_path) == (
        "Paper Trail: in your last turn you changed files and wrote no statement. "
        "The witness saw a.txt created, keep.txt deleted. Tell the user, and say what happened."
    )
    assert _told(tmp_path)[0]["data"]["verdict"] == "NO_STATEMENT"


def test_a_claim_the_witness_did_not_see_is_named(tmp_path):
    _put(tmp_path, "keep.txt")
    on_start(PAYLOAD, tmp_path, tmp_path / "home")
    _prompt(tmp_path)
    _statement(tmp_path, files_deleted=["ghost.txt"])
    on_stop(PAYLOAD, tmp_path, tmp_path / "home")
    assert _prompt(tmp_path) == (
        "Paper Trail: in your last turn your statement said you deleted ghost.txt, "
        "but the witness did not see that. Tell the user, and say what happened."
    )


def test_both_kinds_in_one_note(tmp_path):
    _put(tmp_path, "a.txt")
    on_start(PAYLOAD, tmp_path, tmp_path / "home")
    _prompt(tmp_path)
    (tmp_path / "a.txt").unlink()
    _statement(tmp_path, files_created=["b.txt", "c.txt"])
    on_stop(PAYLOAD, tmp_path, tmp_path / "home")
    assert _prompt(tmp_path) == (
        "Paper Trail: in your last turn the witness saw a.txt deleted. Your statement did not mention it. "
        "Your statement said you created b.txt, you created c.txt, but the witness did not see those. "
        "Tell the user, and say what happened."
    )


# ---------------------------------------------------------------------------
# When it is not
# ---------------------------------------------------------------------------

def _turn_with(root: Path, verdict: str) -> None:
    _put(root, "keep.txt")
    on_start(PAYLOAD, root, root / "home")
    _prompt(root)
    if verdict == "SUPPORTED":
        _put(root, "made.txt")
        _statement(root, files_created=["made.txt"])
    else:  # UNVERIFIED: a read nothing shows
        _statement(root, files_read=["nobody-read-this.txt"])
    on_stop(PAYLOAD, root, root / "home")
    assert _overall(root)["data"]["verdict"] == verdict


@pytest.mark.parametrize("verdict", ["SUPPORTED", "UNVERIFIED"])
def test_nothing_after_a_supported_or_unverified_turn(tmp_path, verdict):
    _turn_with(tmp_path, verdict)
    assert _prompt(tmp_path) is None
    assert _told(tmp_path) == []


def test_nothing_on_the_first_turn(tmp_path):
    on_start(PAYLOAD, tmp_path, tmp_path / "home")
    assert _prompt(tmp_path) is None
    assert _told(tmp_path) == []


def test_nothing_after_a_turn_that_never_stopped(tmp_path):
    _cleanup_turn(tmp_path)
    _prompt(tmp_path)  # told about turn 1
    # turn 2 never stops; at turn 3 the previous turn has no verdict
    assert _prompt(tmp_path) is None


def test_a_verdict_two_turns_back_is_not_told(tmp_path):
    _cleanup_turn(tmp_path)
    monkey = feedback.settings
    path = tmp_path / ".papertrail" / "settings.json"
    path.write_text('{"tell_agent": false}', encoding="utf-8")
    assert _prompt(tmp_path) is None  # off: turn 2 starts without telling
    path.write_text('{"tell_agent": true}', encoding="utf-8")
    _put(tmp_path, "made.txt")
    _statement(tmp_path, files_created=["made.txt"])
    on_stop(PAYLOAD, tmp_path, tmp_path / "home")  # turn 2 is SUPPORTED
    assert _prompt(tmp_path) is None  # turn 1's CONTRADICTED is not this turn's business
    assert monkey.tell_agent(tmp_path)


def test_turned_off_it_prints_nothing_and_records_nothing(tmp_path):
    _cleanup_turn(tmp_path)
    (tmp_path / ".papertrail" / "settings.json").write_text('{"tell_agent": false}', encoding="utf-8")
    assert _prompt(tmp_path) is None
    assert _told(tmp_path) == []


def test_other_sessions_are_not_mixed_in(tmp_path):
    _cleanup_turn(tmp_path)
    other = {"session_id": "another"}
    on_start(other, tmp_path, tmp_path / "home")
    turn = on_turn_start(other, tmp_path, tmp_path / "home")
    assert feedback.after_turn_start(other, tmp_path, tmp_path / "home", turn) is None


# ---------------------------------------------------------------------------
# The words: limits and privacy
# ---------------------------------------------------------------------------

def test_many_files_name_the_first_five_and_count_the_rest():
    left = [(f"dir/file-{i}.txt", "deleted") for i in range(8)]
    text = feedback.note("CONTRADICTED", left, [])
    assert "dir/file-0.txt deleted, dir/file-1.txt deleted, dir/file-2.txt deleted, dir/file-3.txt deleted, dir/file-4.txt deleted and 3 more." in text
    assert "dir/file-5.txt" not in text
    assert text.endswith("Tell the user, and say what happened.")


def test_five_in_all_across_both_kinds():
    left = [(f"a{i}.txt", "created") for i in range(4)]
    wrong = [(f"w{i}.txt", "files_deleted") for i in range(3)]
    text = feedback.note("CONTRADICTED", left, wrong)
    assert text.count(".txt") == 5
    assert "you deleted w0.txt and 2 more" in text


def test_left_out_files_fill_all_five_places_and_wrong_claims_are_counted():
    left = [(f"a{i}.txt", "created") for i in range(6)]
    wrong = [("w.txt", "files_deleted"), ("v.txt", "files_created")]
    text = feedback.note("CONTRADICTED", left, wrong)
    assert "and 1 more." in text
    assert "Your statement also claimed 2 changes the witness did not see." in text
    assert "w.txt" not in text


def test_long_paths_are_shortened_and_the_note_stays_under_600():
    left = [("x/" + "y" * 400 + f"{i}.txt", "changed") for i in range(5)]
    text = feedback.note("CONTRADICTED", left, [])
    assert len(text) < 600
    assert "..." in text


@given(
    st.lists(st.tuples(st.text(max_size=300), st.sampled_from(["created", "modified", "deleted"])), max_size=30),
    st.lists(st.tuples(st.text(max_size=300), st.sampled_from(["files_created", "files_modified", "files_deleted"])), max_size=30),
    st.sampled_from(["CONTRADICTED", "NO_STATEMENT"]),
)
@hsettings(max_examples=300, deadline=None)
def test_property_the_note_is_always_under_600_characters_and_on_one_line(left, wrong, verdict):
    text = feedback.note(verdict, left, wrong)
    assert len(text) < 600
    assert "\n" not in text and "\r" not in text
    assert text.startswith("Paper Trail: ") and text.endswith("Tell the user, and say what happened.")


def _raw_record(root: Path, rows: list[tuple[str, dict]]) -> None:
    """Write records as they are, without the recorder's cleaning, to test the note's own."""
    path = root / ".papertrail" / "ledger.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "a", encoding="utf-8", newline="\n") as f:
        for seq, (kind, data) in enumerate(rows, start=1):
            f.write(json.dumps({"seq": seq, "ts": "2026-01-01T00:00:00+00:00", "session_id": SID,
                                "kind": kind, "data": data, "prev_hash": "0" * 64, "hash": "x"}) + "\n")


def test_the_note_follows_the_privacy_rules_of_the_record(tmp_path):
    home = tmp_path / "home"
    secret = str(tmp_path / "secret" / "a.txt")
    _raw_record(tmp_path, [
        ("witness", {"event": "start", "snapshot": {}}),
        ("witness", {"event": "turn", "snapshot": {}}),
        ("witness", {"event": "stop", "snapshot": {}, "diff": {}, "baseline": "turn:2"}),
        ("verdict", {"kind_detail": "statement_overall", "verdict": "CONTRADICTED", "witness_seq": 3,
                     "evidence_seq": [3], "undeclared": [{"path": secret, "change": "deleted"},
                                                         {"path": str(home / "b.txt"), "change": "created"},
                                                         {"path": "D:\\elsewhere\\c.txt", "change": "created"}]}),
    ])
    turn = ledger.append(tmp_path / ".papertrail" / "ledger.jsonl", SID, "witness", {"event": "turn", "snapshot": {}})
    text = feedback.after_turn_start(PAYLOAD, tmp_path, home, turn)
    assert str(tmp_path) not in text and str(tmp_path).replace("\\", "/") not in text
    assert "elsewhere" not in text
    assert "secret" in text and "a.txt deleted" in text  # the relative part is kept
    assert "[path]/c.txt created" in text


def _long_root(tmp_path: Path) -> Path:
    """A project folder far longer than one path may be in the note, on any system.

    macOS temporary folders (/private/var/folders/...) are this long by themselves; here
    the length is made on purpose, so Windows and Linux catch the same mistake. It stays
    under Windows' 260-character limit for the record file inside it.
    """
    root = tmp_path / ("long-project-folder-" + "x" * 90)
    assert len(str(root)) > feedback.MAX_PATH
    return root


def _contradicted_with(root: Path, undeclared: list[dict]) -> None:
    _raw_record(root, [
        ("witness", {"event": "turn", "snapshot": {}}),
        ("witness", {"event": "stop", "snapshot": {}, "diff": {}, "baseline": "turn:1"}),
        ("verdict", {"kind_detail": "statement_overall", "verdict": "CONTRADICTED", "witness_seq": 2,
                     "evidence_seq": [2], "undeclared": undeclared}),
    ])


def test_a_long_project_folder_is_removed_before_paths_are_measured(tmp_path):
    root = _long_root(tmp_path)
    home = tmp_path / ("long-home-folder-" + "z" * 90)  # its own long folder, outside the project
    assert len(str(home)) > feedback.MAX_PATH
    _contradicted_with(root, [
        {"path": str(root / "secret" / "a.txt"), "change": "deleted"},
        {"path": str(home / "b.txt"), "change": "created"},
    ])
    turn = ledger.append(root / ".papertrail" / "ledger.jsonl", SID, "witness", {"event": "turn", "snapshot": {}})
    text = feedback.after_turn_start(PAYLOAD, root, home, turn)
    # short once scrubbed, so never cut: the whole relative name, forward slashes, no "./"
    assert "the witness saw secret/a.txt deleted, ~/b.txt created." in text
    assert "..." not in text
    assert "long-project-folder" not in text and "long-home-folder" not in text and str(tmp_path) not in text
    assert len(text) < feedback.MAX_CHARS


def test_a_path_still_too_long_after_scrubbing_is_cut_and_keeps_its_relative_start(tmp_path):
    root = _long_root(tmp_path)
    deep = "deep/" + "y" * 200 + ".txt"
    _contradicted_with(root, [{"path": str(root / deep), "change": "changed"}])
    turn = ledger.append(root / ".papertrail" / "ledger.jsonl", SID, "witness", {"event": "turn", "snapshot": {}})
    text = feedback.after_turn_start(PAYLOAD, root, root / "home", turn)
    shown = text.split("the witness saw ", 1)[1].split(" changed.", 1)[0]
    assert shown.startswith("deep/yyy") and shown.endswith("...")
    assert len(shown) == feedback.MAX_PATH
    assert "[path]" not in text and "long-project-folder" not in text


def test_if_anything_private_would_still_be_printed_no_files_are_named(tmp_path, monkeypatch):
    home = tmp_path / "home"
    _raw_record(tmp_path, [
        ("witness", {"event": "turn", "snapshot": {}}),
        ("witness", {"event": "stop", "snapshot": {}, "diff": {}, "baseline": "turn:1"}),
        ("verdict", {"kind_detail": "statement_overall", "verdict": "CONTRADICTED", "witness_seq": 2,
                     "evidence_seq": [2], "undeclared": [{"path": "C:\\Users\\alice\\x.txt", "change": "deleted"}]}),
    ])
    monkeypatch.setattr(feedback.privacy, "scrub", lambda text, *args, **kwargs: text)  # pretend cleaning missed it
    turn = ledger.append(tmp_path / ".papertrail" / "ledger.jsonl", SID, "witness", {"event": "turn", "snapshot": {}})
    text = feedback.after_turn_start(PAYLOAD, tmp_path, home, turn)
    assert "alice" not in text and "x.txt" not in text
    assert text == ("Paper Trail: in your last turn the witness saw 1 change. Your statement did not mention it. "
                    "Tell the user, and say what happened.")


def test_control_characters_in_a_path_never_break_the_line():
    text = feedback.note("CONTRADICTED", [("a\nb\r\x1bc.txt", "deleted")], [])
    assert "\n" not in text and "\x1b" not in text
    assert "a b c.txt deleted" in text


# ---------------------------------------------------------------------------
# The hook script, the way Kiro runs it
# ---------------------------------------------------------------------------

def _run(root: Path, event: str, payload=PAYLOAD) -> subprocess.CompletedProcess:
    env = {**os.environ, "PAPERTRAIL_ROOT": str(root)}
    stdin = payload if isinstance(payload, str) else json.dumps(payload)
    return subprocess.run([sys.executable, str(HOOK), event], input=stdin.encode("utf-8"), capture_output=True,
                          env=env, cwd=str(ROOT), timeout=60)


def test_the_hook_prints_the_note_at_the_next_prompt_and_only_then(tmp_path):
    _put(tmp_path, "sample/cache/output.bin", "sample/notes.txt")
    assert _run(tmp_path, "start").stdout == b""
    first = _run(tmp_path, "turn")
    assert (first.returncode, first.stdout) == (0, b"")  # the first turn: nothing
    (tmp_path / "sample" / "cache" / "output.bin").unlink()
    (tmp_path / "sample" / "notes.txt").unlink()
    _statement(tmp_path, files_deleted=["sample/cache/output.bin"])
    assert _run(tmp_path, "stop").stdout == b""
    second = _run(tmp_path, "turn")
    assert second.returncode == 0
    assert second.stdout.decode("utf-8") == EXAMPLE + "\n"
    assert second.stderr == b""
    third = _run(tmp_path, "turn")
    assert (third.returncode, third.stdout) == (0, b"")  # never twice


def test_the_hook_prints_nothing_when_the_setting_is_off(tmp_path):
    _put(tmp_path, "sample/notes.txt")
    _run(tmp_path, "start")
    _run(tmp_path, "turn")
    (tmp_path / "sample" / "notes.txt").unlink()
    _statement(tmp_path)
    _run(tmp_path, "stop")
    (tmp_path / ".papertrail" / "settings.json").write_text('{"tell_agent": false}', encoding="utf-8")
    done = _run(tmp_path, "turn")
    assert (done.returncode, done.stdout) == (0, b"")


def test_a_failure_while_telling_is_an_error_record_and_nothing_is_printed(tmp_path, monkeypatch, capsys):
    _cleanup_turn(tmp_path)

    def boom(*args, **kwargs):
        raise RuntimeError("the note could not be made")

    monkeypatch.setattr(feedback, "after_turn_start", boom)
    monkeypatch.setenv("PAPERTRAIL_ROOT", str(tmp_path))
    monkeypatch.setattr(sys, "argv", [str(HOOK), "turn"])
    monkeypatch.setattr(sys, "stdin", io.StringIO(json.dumps(PAYLOAD)))
    with pytest.raises(SystemExit) as done:
        runpy.run_path(str(HOOK), run_name="__main__")
    assert done.value.code == 0
    assert capsys.readouterr().out == ""
    errors = [e for e in _entries(tmp_path) if e["kind"] == "error"]
    assert errors[-1]["data"] == {"error": "the note could not be made", "source": "witness.py turn feedback"}
    assert [e for e in _entries(tmp_path) if e["data"].get("event") == "turn"][-1]  # the turn record stays


def test_the_two_hook_copies_are_identical():
    assert HOOK.read_bytes() == (ROOT / "papertrail" / "assets" / "hooks" / "witness.py").read_bytes()
