"""A files_read claim shown by a shell command that names the file (paper-trail-trust, Task 14).

Each test plays a turn through the real recorder and the real stop hook, with the
command's cwd given as an absolute path, the way Kiro sends it.
"""
import json
from pathlib import Path

from papertrail import ledger, spool, verifier
from papertrail.recorder import record
from papertrail.session import on_start, on_stop, on_turn_start

SID = "sess-read-commands"
PAYLOAD = {"session_id": SID}


def _put(root: Path, name: str, text: str = "x") -> None:
    (root / name).parent.mkdir(parents=True, exist_ok=True)
    (root / name).write_text(text, encoding="utf-8")


def _shell(root: Path, command, cwd: Path | None = None) -> dict:
    tool_input = {"command": command, "description": "look at a file"}
    if cwd is not None:
        tool_input["cwd"] = str(cwd)
    return record({"session_id": SID, "hook_event_name": "PostToolUse", "tool_name": "execute_pwsh",
                   "tool_input": tool_input, "tool_response": ""}, root, root / "home")


def _read_tool(root: Path, path: str) -> dict:
    return record({"session_id": SID, "hook_event_name": "PostToolUse", "tool_name": "read_file",
                   "tool_input": {"path": str(root / path)}, "tool_response": ""}, root, root / "home")


def _statement(root: Path, **lists) -> None:
    stmt = {"summary": "Looked at some files.", "files_read": [], "files_created": [], "files_modified": [],
            "files_deleted": [], **lists}
    _put(root, ".papertrail/statement.json", json.dumps(stmt))


def _reads(root: Path) -> dict[str, dict]:
    return {
        e["data"]["path"]: e["data"]
        for e in ledger.read(root / ".papertrail" / "ledger.jsonl")
        if e["kind"] == "verdict" and e["data"].get("claim") == "files_read"
    }


def _overall(root: Path) -> str:
    return [
        e for e in ledger.read(root / ".papertrail" / "ledger.jsonl")
        if e["kind"] == "verdict" and e["data"].get("kind_detail") == "statement_overall"
    ][-1]["data"]["verdict"]


def _turn(root: Path, *calls, reads: list[str]) -> list[dict]:
    """Start a session and a turn, make the calls, declare the reads, stop. Returns the tool records."""
    on_start(PAYLOAD, root, root / "home")
    on_turn_start(PAYLOAD, root, root / "home")
    made = [call() for call in calls]
    _statement(root, files_read=reads)
    on_stop(PAYLOAD, root, root / "home")
    return made


def test_a_read_by_a_shell_command_is_supported_and_points_at_the_command(tmp_path):
    _put(tmp_path, "notes.txt")
    (cmd,) = _turn(tmp_path, lambda: _shell(tmp_path, "Get-Content notes.txt", tmp_path), reads=["notes.txt"])
    verdict = _reads(tmp_path)["notes.txt"]
    assert verdict["verdict"] == "SUPPORTED"
    assert verdict["named_by"] == "command"
    assert verdict["evidence_seq"] == [cmd["seq"]]
    assert _overall(tmp_path) == "SUPPORTED"
    assert spool.verdict_sentence(verdict) == (
        f"Agent said it read notes.txt. The record shows a command that names it (line {cmd['seq']})."
    )


def test_a_read_by_a_command_run_from_a_subfolder(tmp_path):
    _put(tmp_path, "web/src/App.tsx")
    (cmd,) = _turn(tmp_path, lambda: _shell(tmp_path, "Get-Content src\\App.tsx", tmp_path / "web"),
                   reads=["web/src/App.tsx"])
    assert cmd["data"]["tool_input"]["cwd"] == "web"  # stored relative, never absolute
    verdict = _reads(tmp_path)["web/src/App.tsx"]
    assert (verdict["verdict"], verdict.get("named_by"), verdict["evidence_seq"]) == ("SUPPORTED", "command", [cmd["seq"]])


def test_a_read_after_cd_in_the_same_command(tmp_path):
    _put(tmp_path, "web/package.json")
    _turn(tmp_path, lambda: _shell(tmp_path, "cd web; Get-Content package.json", tmp_path), reads=["web/package.json"])
    assert _reads(tmp_path)["web/package.json"]["verdict"] == "SUPPORTED"


def test_an_absolute_path_in_the_command_is_found_after_the_recorder_removed_the_project_folder(tmp_path):
    _put(tmp_path, "docs/a.md")
    (cmd,) = _turn(tmp_path, lambda: _shell(tmp_path, f"Get-Content {tmp_path / 'docs' / 'a.md'}", tmp_path),
                   reads=["docs/a.md"])
    assert str(tmp_path) not in json.dumps(cmd["data"])
    assert _reads(tmp_path)["docs/a.md"]["verdict"] == "SUPPORTED"


def test_two_commands_that_name_the_file_are_both_cited(tmp_path):
    _put(tmp_path, "a.txt")
    first, second = _turn(
        tmp_path,
        lambda: _shell(tmp_path, "cat a.txt", tmp_path),
        lambda: _shell(tmp_path, "Select-String -Path a.txt -Pattern x", tmp_path),
        reads=["a.txt"],
    )
    verdict = _reads(tmp_path)["a.txt"]
    assert verdict["evidence_seq"] == [first["seq"], second["seq"]]
    assert spool.verdict_sentence(verdict).endswith(
        f"The record shows commands that name it (lines {first['seq']}, {second['seq']})."
    )


def test_a_file_tool_read_comes_first_and_keeps_its_own_sentence(tmp_path):
    _put(tmp_path, "a.txt")
    tool, _cmd = _turn(tmp_path, lambda: _read_tool(tmp_path, "a.txt"),
                       lambda: _shell(tmp_path, "cat a.txt", tmp_path), reads=["a.txt"])
    verdict = _reads(tmp_path)["a.txt"]
    assert verdict["evidence_seq"] == [tool["seq"]]
    assert "named_by" not in verdict
    assert spool.verdict_sentence(verdict).endswith(f"The record shows the agent read it (line {tool['seq']}).")


def test_nothing_names_the_file_so_it_stays_unverified(tmp_path):
    _put(tmp_path, "a.txt")
    _turn(tmp_path, lambda: _shell(tmp_path, "Get-Content b.txt", tmp_path), reads=["a.txt"])
    verdict = _reads(tmp_path)["a.txt"]
    assert (verdict["verdict"], verdict["evidence_seq"]) == ("UNVERIFIED", [])
    assert "named_by" not in verdict
    assert _overall(tmp_path) == "UNVERIFIED"


def test_a_glob_does_not_name_the_file(tmp_path):
    _put(tmp_path, "src/a.py")
    _turn(tmp_path, lambda: _shell(tmp_path, "Select-String -Path src/*.py -Pattern def", tmp_path), reads=["src/a.py"])
    assert _reads(tmp_path)["src/a.py"]["verdict"] == "UNVERIFIED"


def test_a_command_from_a_subfolder_does_not_name_the_same_name_at_the_top(tmp_path):
    _put(tmp_path, "web/notes.txt")
    _put(tmp_path, "notes.txt")
    _turn(tmp_path, lambda: _shell(tmp_path, "cat notes.txt", tmp_path / "web"), reads=["notes.txt"])
    assert _reads(tmp_path)["notes.txt"]["verdict"] == "UNVERIFIED"


def test_the_description_and_cwd_of_a_command_are_not_evidence(tmp_path):
    _put(tmp_path, "web/x.txt")
    _turn(tmp_path, lambda: _shell(tmp_path, "npm run build", tmp_path / "web"), reads=["web", "look at a file"])
    assert {p: v["verdict"] for p, v in _reads(tmp_path).items()} == {"web": "UNVERIFIED", "look at a file": "UNVERIFIED"}


def test_a_command_in_an_earlier_turn_is_not_evidence_for_this_one(tmp_path):
    _put(tmp_path, "a.txt")
    on_start(PAYLOAD, tmp_path, tmp_path / "home")
    on_turn_start(PAYLOAD, tmp_path, tmp_path / "home")
    _shell(tmp_path, "cat a.txt", tmp_path)
    _statement(tmp_path, files_read=["a.txt"])
    on_stop(PAYLOAD, tmp_path, tmp_path / "home")
    on_turn_start(PAYLOAD, tmp_path, tmp_path / "home")
    _statement(tmp_path, files_read=["a.txt"])  # claims the read again, without a new command
    on_stop(PAYLOAD, tmp_path, tmp_path / "home")
    per_claim = [
        e["data"]["verdict"] for e in ledger.read(tmp_path / ".papertrail" / "ledger.jsonl")
        if e["kind"] == "verdict" and e["data"].get("claim") == "files_read"
    ]
    assert per_claim == ["SUPPORTED", "UNVERIFIED"]


def test_a_command_kept_only_as_a_size_and_fingerprint_names_nothing(tmp_path):
    _put(tmp_path, "a.txt")
    _turn(tmp_path, lambda: _shell(tmp_path, "cat a.txt; " + "#" * 2100, tmp_path), reads=["a.txt"])
    assert _reads(tmp_path)["a.txt"]["verdict"] == "UNVERIFIED"


def test_checking_the_statement_again_gives_the_same_result(tmp_path):
    _put(tmp_path, "notes.txt")
    _turn(tmp_path, lambda: _shell(tmp_path, "type notes.txt", tmp_path), reads=["notes.txt"])
    path = tmp_path / ".papertrail" / "ledger.jsonl"
    stmt = next(e["data"] for e in ledger.read(path) if e["kind"] == "statement")
    before = len(ledger.read(path))
    again = verifier.verify(stmt, ledger.read(path), SID, ledger_path=path)
    assert len(ledger.read(path)) == before  # nothing new is written
    (read,) = again["verdicts"]
    assert (read["verdict"], read["named_by"]) == ("SUPPORTED", "command")


def test_the_print_file_and_print_session_carry_the_sentence(tmp_path):
    _put(tmp_path, "notes.txt")
    (cmd,) = _turn(tmp_path, lambda: _shell(tmp_path, "Get-Content notes.txt", tmp_path), reads=["notes.txt"])
    from papertrail.mcp_server import handle_print_session

    text = " ".join(spool.render_session(tmp_path, SID).split())
    assert f"SUPPORTED: Agent said it read notes.txt. The record shows a command that names it (line {cmd['seq']})." in text
    assert handle_print_session(tmp_path, SID) == spool.render_session(tmp_path, SID)
