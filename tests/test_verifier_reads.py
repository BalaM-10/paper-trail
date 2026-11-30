"""Read evidence (paper-trail-clarity, R2): only a file-reading tool's path field, or a
command that names the file. A name in any other field of a tool's input is not evidence."""
from pathlib import Path

import pytest

from papertrail import ledger, spool, verifier

SID = "sess-reads"


def _record(tmp_path: Path, tools: list[tuple[str, dict]]) -> tuple[Path, list[int]]:
    """A turn with these tool calls and a stop with no changes. Returns the record and the tool lines."""
    lp = tmp_path / ".papertrail" / "ledger.jsonl"
    lp.parent.mkdir(parents=True, exist_ok=True)
    ledger.append(lp, SID, "witness", {"event": "turn", "snapshot": {}})
    seqs = [ledger.append(lp, SID, "tool", {"tool_name": name, "tool_input": tool_input})["seq"] for name, tool_input in tools]
    ledger.append(lp, SID, "witness", {"event": "stop", "snapshot": {}, "baseline": "turn:1",
                                       "diff": {"created": [], "modified": [], "deleted": []}})
    return lp, seqs


def _read_verdict(tmp_path: Path, tools: list[tuple[str, dict]], claim: str = "notes.txt") -> tuple[dict, list[int]]:
    lp, seqs = _record(tmp_path, tools)
    stop = ledger.read(lp)[-1]
    stmt = {"files_read": [claim], "files_created": [], "files_modified": [], "files_deleted": [], "witness_seq": stop["seq"]}
    (verdict,) = verifier.verify(stmt, ledger.read(lp), SID, ledger_path=lp)["verdicts"]
    return verdict, seqs


@pytest.mark.parametrize("name, tool_input", [
    ("read_file", {"path": "notes.txt"}),
    ("read_file", {"path": "./notes.txt", "offset": 0, "limit": 50}),
    ("readFile", {"path": "notes.txt"}),
    ("fs_read", {"file_path": "notes.txt"}),
    ("read_multiple_files", {"paths": ["a.txt", "notes.txt"]}),
    ("readMultipleFiles", {"filePaths": ["notes.txt"]}),
])
def test_a_file_reading_tool_whose_path_field_names_the_file_is_evidence(tmp_path, name, tool_input):
    verdict, seqs = _read_verdict(tmp_path, [(name, tool_input)])
    assert (verdict["verdict"], verdict["evidence_seq"]) == ("SUPPORTED", seqs)
    assert "named_by" not in verdict
    assert spool.verdict_sentence(verdict) == f"Agent said it read notes.txt. The record shows the agent read it (line {seqs[0]})."


@pytest.mark.parametrize("name, tool_input", [
    ("fs_write", {"path": "notes.txt", "text": {"size": 3, "sha256": "x"}}),         # writing is not reading
    ("str_replace", {"path": "notes.txt", "oldStr": "a", "newStr": "b"}),             # editing is not reading
    ("read_file", {"path": "other.txt", "description": "notes.txt"}),                 # another field of a read
    ("read_file", {"path": "other.txt", "query": "notes.txt"}),
    ("web_fetch", {"url": "notes.txt", "mode": "full"}),                               # not a file tool at all
    ("grep_search", {"query": "notes.txt", "includePattern": "notes.txt"}),
    ("some_tool", {"path": "notes.txt"}),                                             # a path, but not a read
])
def test_a_name_anywhere_else_is_not_evidence(tmp_path, name, tool_input):
    verdict, _ = _read_verdict(tmp_path, [(name, tool_input)])
    assert (verdict["verdict"], verdict["evidence_seq"]) == ("UNVERIFIED", [])


def test_a_command_that_names_the_file_is_still_evidence_with_its_own_sentence(tmp_path):
    verdict, seqs = _read_verdict(tmp_path, [("execute_pwsh", {"command": "Get-Content notes.txt", "cwd": "."})])
    assert (verdict["verdict"], verdict.get("named_by"), verdict["evidence_seq"]) == ("SUPPORTED", "command", seqs)
    assert spool.verdict_sentence(verdict) == f"Agent said it read notes.txt. The record shows a command that names it (line {seqs[0]})."


def test_the_two_kinds_of_evidence_print_differently(tmp_path):
    by_tool, _ = _read_verdict(tmp_path / "a", [("read_file", {"path": "notes.txt"})])
    by_command, _ = _read_verdict(tmp_path / "b", [("execute_pwsh", {"command": "cat notes.txt"})])
    one, two = spool.verdict_sentence(by_tool), spool.verdict_sentence(by_command)
    assert one != two
    assert "the agent read it" in one and "command" not in one
    assert "a command that names it" in two


def test_a_file_tool_read_comes_first_when_both_are_on_record(tmp_path):
    verdict, seqs = _read_verdict(tmp_path, [
        ("read_file", {"path": "notes.txt"}),
        ("execute_pwsh", {"command": "cat notes.txt"}),
    ])
    assert verdict["evidence_seq"] == [seqs[0]] and "named_by" not in verdict


def test_the_shell_commands_other_fields_are_not_evidence(tmp_path):
    verdict, _ = _read_verdict(tmp_path, [("execute_pwsh", {"command": "npm run build", "cwd": "notes.txt", "description": "notes.txt"})])
    assert verdict["verdict"] == "UNVERIFIED"
