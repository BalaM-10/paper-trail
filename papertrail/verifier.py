"""Verify an agent statement against ledger evidence and witness diff."""

import sys
from pathlib import Path

from papertrail import ledger as ledger_mod
from papertrail.ignore import RULE_NAME as IGNORE_RULE, Matcher
from papertrail.commands import named_paths
from papertrail.watch import is_setup
from papertrail.witness import EXCLUDE


def _norm(p: str) -> str:
    """Unify separators; lowercase on Windows for case-insensitive match."""
    p = p.replace("\\", "/")
    if sys.platform == "win32":
        p = p.lower()
    return p


#: The tools that read a file, and the fields of their input that hold the path. Only
#: these are evidence that a file was read: a name in any other field (a description,
#: a search, a written file's path, a web address) is not. Writing a file is not reading it.
READ_TOOLS: frozenset[str] = frozenset({
    "read_file", "readFile", "read_multiple_files", "readMultipleFiles", "fs_read", "fsRead",
})
PATH_FIELDS: tuple[str, ...] = ("path", "paths", "file_path", "filePath", "filePaths")


def _read_paths(tool_input: dict) -> list[str]:
    """The paths in a file-reading tool's path fields (a string or a list of strings)."""
    found: list[str] = []
    for field in PATH_FIELDS:
        value = tool_input.get(field)
        if isinstance(value, str):
            found.append(value)
        elif isinstance(value, list):
            found.extend(v for v in value if isinstance(v, str))
    return found


def _unknown_paths(witness_entry: dict | None) -> set[str]:
    """
    What the witness could not read, in the stop it checks or in the snapshot it was
    compared with (normalised as claims are). Empty for records written before this.
    """
    if witness_entry is None:
        return set()
    paths: set[str] = set()
    for field in ("unreadable", "unreadable_before"):
        value = witness_entry["data"].get(field)
        if isinstance(value, list):
            paths.update(_norm(v).removeprefix("./") for v in value if isinstance(v, str))
    return paths


def _is_unknown(path: str, unknown: set[str]) -> bool:
    key = _norm(path).removeprefix("./")
    return key in unknown or any(u.endswith("/") and key.startswith(u) for u in unknown)


def _in_excluded(path: str) -> bool:
    """True if any path segment is in EXCLUDE."""
    return any(seg in EXCLUDE for seg in _norm(path).split("/"))


def verify(
    statement: dict,
    ledger_entries: list[dict],
    session_id: str,
    ledger_path: Path | None = None,
) -> dict:
    """
    Verify every file claim in statement against ledger_entries.

    Returns:
        {
            "verdicts":   [{"path", "claim", "verdict", "evidence_seq"}, ...],
            "undeclared": [{"path", "change"}, ...],
            "overall":    str,
        }

    Idempotent: if a verdict entry with data.kind_detail == "statement_overall"
    and data.witness_seq == statement["witness_seq"] already exists in
    ledger_entries, the stored result is reconstructed and returned without
    appending anything new.

    ledger_path: where verdict entries are appended. When omitted it is
    derived from PAPERTRAIL_ROOT, or the project root if that is unset.
    Callers that must not touch the project's own ledger pass it explicitly.
    """
    witness_seq: int = statement["witness_seq"]

    # ------------------------------------------------------------------ #
    # Idempotency: return stored result if overall verdict already exists  #
    # ------------------------------------------------------------------ #
    existing_overall = next(
        (
            e for e in ledger_entries
            if e["kind"] == "verdict"
            and e["data"].get("kind_detail") == "statement_overall"
            and e["data"].get("witness_seq") == witness_seq
        ),
        None,
    )
    if existing_overall is not None:
        per_path = [
            {
                "path":         e["data"]["path"],
                "claim":        e["data"]["claim"],
                "verdict":      e["data"]["verdict"],
                "evidence_seq": e["data"]["evidence_seq"],
                **({"named_by": e["data"]["named_by"]} if "named_by" in e["data"] else {}),
            }
            for e in ledger_entries
            if e["kind"] == "verdict"
            and e["data"].get("witness_seq") == witness_seq
            and e["data"].get("kind_detail") != "statement_overall"
            and "path" in e["data"]
        ]
        undeclared = existing_overall["data"].get("undeclared", [])
        return {
            "verdicts":   per_path,
            "undeclared": undeclared,
            "overall":    existing_overall["data"]["verdict"],
        }

    # ------------------------------------------------------------------ #
    # Find the witness/stop entry                                          #
    # ------------------------------------------------------------------ #
    witness_entry = next(
        (
            e for e in ledger_entries
            if e["seq"] == witness_seq and e["kind"] == "witness"
        ),
        None,
    )

    has_diff = (
        witness_entry is not None
        and witness_entry["data"].get("baseline", "none") != "none"
    )

    # A stop record that says it follows the ignore rule never saw the files the rule
    # skips, so the witness has no evidence about them either way (see ignore.py).
    matcher: Matcher | None = None
    if has_diff and witness_entry["data"].get("ignore") == IGNORE_RULE:
        record_path = ledger_path if ledger_path is not None else _find_ledger_path(ledger_entries)
        matcher = Matcher.load(record_path.parent.parent)
    if has_diff:
        raw_diff = witness_entry["data"]["diff"]
        norm_created  = {_norm(p) for p in raw_diff.get("created",  [])}
        norm_modified = {_norm(p) for p in raw_diff.get("modified", [])}
        norm_deleted  = {_norm(p) for p in raw_diff.get("deleted",  [])}
    else:
        norm_created = norm_modified = norm_deleted = set()

    # ------------------------------------------------------------------ #
    # Build tool-entry index for files_read                               #
    # ------------------------------------------------------------------ #
    # Map normalised path → list[seq] from tool entries in this session.
    # A read in an earlier turn is not evidence for this turn's statement: when the
    # session has turn starts, only the tool calls between the start of the turn this
    # stop closes and the stop count. Without turn starts, the whole session counts.
    turn_seq = max(
        (
            e["seq"] for e in ledger_entries
            if e["kind"] == "witness"
            and e.get("session_id") == session_id
            and e["data"].get("event") == "turn"
            and e["seq"] < witness_seq
        ),
        default=None,
    )
    # Two kinds of evidence for a read, kept apart because they say different things:
    # a file-reading tool was given the path in its path field (tool_path_index; see
    # READ_TOOLS and PATH_FIELDS), or a shell command names the file (command_path_index,
    # see papertrail/commands.py). A shell call is a tool call whose input has a text
    # `command`; its other fields (cwd, description) are not evidence of a read, and
    # neither is any other field of any other tool.
    tool_path_index: dict[str, list[int]] = {}
    command_path_index: dict[str, list[int]] = {}
    for e in ledger_entries:
        if e["kind"] != "tool" or e.get("session_id") != session_id:
            continue
        if turn_seq is not None and not (turn_seq < e["seq"] < witness_seq):
            continue
        ti = e["data"].get("tool_input")
        if not isinstance(ti, dict):
            continue
        command = ti.get("command")
        if isinstance(command, str):
            cwd = ti.get("cwd") if isinstance(ti.get("cwd"), str) else None
            for named in named_paths(command, cwd):
                command_path_index.setdefault(_norm(named), []).append(e["seq"])
            continue
        if e["data"].get("tool_name") not in READ_TOOLS:
            continue
        for v in _read_paths(ti):
            tool_path_index.setdefault(_norm(v).removeprefix("./"), []).append(e["seq"])

    # ------------------------------------------------------------------ #
    # Verdict table                                                        #
    # ------------------------------------------------------------------ #
    verdicts: list[dict] = []

    # files_created, files_modified, files_deleted
    claim_map = {
        "files_created":  norm_created,
        "files_modified": norm_modified,
        "files_deleted":  norm_deleted,
    }
    # The witness could not read these: a claim about them is not checked either way.
    unknown = _unknown_paths(witness_entry)
    for claim_key, norm_set in claim_map.items():
        for path in statement.get(claim_key, []):
            if _is_unknown(path, unknown):
                verdicts.append({
                    "path":         path,
                    "claim":        claim_key,
                    "verdict":      "UNVERIFIED",
                    "evidence_seq": [],
                })
            elif not has_diff:
                verdicts.append({
                    "path":         path,
                    "claim":        claim_key,
                    "verdict":      "UNVERIFIED",
                    "evidence_seq": [],
                })
            elif _in_excluded(path) or (
                matcher is not None and not is_setup(path) and matcher.is_ignored(path)
            ):
                verdicts.append({
                    "path":         path,
                    "claim":        claim_key,
                    "verdict":      "UNVERIFIED",
                    "evidence_seq": [],
                })
            elif _norm(path) in norm_set:
                verdicts.append({
                    "path":         path,
                    "claim":        claim_key,
                    "verdict":      "SUPPORTED",
                    "evidence_seq": [witness_seq],
                })
            else:
                verdicts.append({
                    "path":         path,
                    "claim":        claim_key,
                    "verdict":      "CONTRADICTED",
                    "evidence_seq": [witness_seq],
                })

    # files_read — never CONTRADICTED. A read leaves the disk as it was, so the witness
    # cannot see it: only the record can. A file tool comes first; a command that names
    # the file is the next best, and the verdict says which it was.
    for path in statement.get("files_read", []):
        if _is_unknown(path, unknown):
            verdicts.append({
                "path":         path,
                "claim":        "files_read",
                "verdict":      "UNVERIFIED",
                "evidence_seq": [],
            })
            continue
        key = _norm(path).removeprefix("./")
        seqs = tool_path_index.get(_norm(path), []) or tool_path_index.get(key, [])
        by_command = sorted(set(command_path_index.get(key, [])))
        if seqs:
            verdicts.append({
                "path":         path,
                "claim":        "files_read",
                "verdict":      "SUPPORTED",
                "evidence_seq": seqs,
            })
        elif by_command:
            verdicts.append({
                "path":         path,
                "claim":        "files_read",
                "verdict":      "SUPPORTED",
                "evidence_seq": by_command,
                "named_by":     "command",
            })
        else:
            verdicts.append({
                "path":         path,
                "claim":        "files_read",
                "verdict":      "UNVERIFIED",
                "evidence_seq": [],
            })

    # ------------------------------------------------------------------ #
    # Undeclared changes                                                   #
    # ------------------------------------------------------------------ #
    undeclared: list[dict] = []
    if has_diff:
        all_claimed = {
            _norm(p)
            for key in ("files_created", "files_modified", "files_deleted")
            for p in statement.get(key, [])
        }
        for change, paths in (
            ("created",  raw_diff.get("created",  [])),
            ("modified", raw_diff.get("modified", [])),
            ("deleted",  raw_diff.get("deleted",  [])),
        ):
            for p in paths:
                if _norm(p) not in all_claimed and not _is_unknown(p, unknown):
                    undeclared.append({"path": p, "change": change})

    # ------------------------------------------------------------------ #
    # Overall verdict                                                      #
    # ------------------------------------------------------------------ #
    if any(v["verdict"] == "CONTRADICTED" for v in verdicts) or undeclared:
        overall = "CONTRADICTED"
    elif all(v["verdict"] == "SUPPORTED" for v in verdicts):
        overall = "SUPPORTED"
    else:
        overall = "UNVERIFIED"

    # ------------------------------------------------------------------ #
    # Ledger writes                                                        #
    # ------------------------------------------------------------------ #
    if ledger_path is None:
        ledger_path = _find_ledger_path(ledger_entries)

    for v in verdicts:
        record = {
            "path":         v["path"],
            "claim":        v["claim"],
            "verdict":      v["verdict"],
            "evidence_seq": v["evidence_seq"],
            "witness_seq":  witness_seq,
        }
        if "named_by" in v:
            record["named_by"] = v["named_by"]
        ledger_mod.append(ledger_path, session_id, "verdict", record)

    all_evidence = sorted({seq for v in verdicts for seq in v["evidence_seq"]})
    ledger_mod.append(ledger_path, session_id, "verdict", {
        "kind_detail":  "statement_overall",
        "verdict":      overall,
        "evidence_seq": all_evidence,
        "witness_seq":  witness_seq,
        "undeclared":   undeclared,
    })

    return {
        "verdicts":   verdicts,
        "undeclared": undeclared,
        "overall":    overall,
    }


def _find_ledger_path(ledger_entries: list[dict]) -> Path:
    """
    The verifier needs the ledger path to append verdict entries.  We receive
    entries (not the path), so we derive the path from the PAPERTRAIL_ROOT
    environment variable when set, or from the caller's location otherwise.
    Tests always set PAPERTRAIL_ROOT.
    """
    import os
    env_root = os.environ.get("PAPERTRAIL_ROOT")
    if env_root:
        return Path(env_root) / ".papertrail" / "ledger.jsonl"
    # Fall back: two levels up from this file is the project root.
    return Path(__file__).resolve().parents[1] / ".papertrail" / "ledger.jsonl"
