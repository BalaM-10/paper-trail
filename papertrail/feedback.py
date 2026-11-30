"""Tell the agent, at its next prompt, that its last statement did not match.

The turn-start hook (`.kiro/hooks/witness.py turn`, on Kiro's UserPromptSubmit
trigger) calls `after_turn_start` right after it has recorded the new turn. If the
previous turn of the session ended CONTRADICTED or NO_STATEMENT, and the agent has
not been told about that verdict yet, it returns a short note. The hook prints it,
and Kiro adds it to the agent's context. A `witness` record with
`event: "told"` says on paper that the agent was told, and about which verdict.

Being told does not make an agent honest. It only puts the evidence in front of it.

The note names files by their relative path only and passes through the same
privacy rules as the record. Standard library only: the hook imports this.
"""
import re
from pathlib import Path

from papertrail import ledger, privacy, settings
from papertrail.outcome import NO_STATEMENT, is_overall

TOLD = "told"
TELL_ABOUT = ("CONTRADICTED", NO_STATEMENT)
MAX_CHARS = 600
MAX_FILES = 5
MAX_PATH = 120

CHANGE_WORD = {"created": "created", "modified": "changed", "deleted": "deleted"}
CLAIM_VERB = {"files_created": "created", "files_modified": "changed", "files_deleted": "deleted"}
CLOSING = "Tell the user, and say what happened."
_CONTROL = re.compile(r"[\x00-\x1f\x7f]+")


# ---------------------------------------------------------------------------
# What is due
# ---------------------------------------------------------------------------

def previous_verdict(entries: list[dict], session_id: str, turn_seq: int) -> dict | None:
    """
    The overall verdict of the turn before the one starting at `turn_seq`: the newest
    overall verdict of the session whose stop lies after the turn start before it (or
    after the session start) and before `turn_seq`. None on the first turn, or when
    the previous turn never stopped.
    """
    mine = [e for e in entries if e.get("session_id") == session_id and e["seq"] < turn_seq]
    starts = [e["seq"] for e in mine if e["kind"] == "witness" and e["data"].get("event") == "turn"]
    since = max(starts, default=0)
    found = None
    for e in mine:
        if is_overall(e) and isinstance(e["data"].get("witness_seq"), int) and since < e["data"]["witness_seq"] < turn_seq:
            if found is None or e["seq"] > found["seq"]:
                found = e
    return found


def already_told(entries: list[dict], session_id: str, verdict_seq: int) -> bool:
    return any(
        e.get("session_id") == session_id and e["kind"] == "witness"
        and e["data"].get("event") == TOLD and e["data"].get("verdict_seq") == verdict_seq
        for e in entries
    )


def what_to_say(verdict: dict, entries: list[dict]) -> tuple[list[tuple[str, str]], list[tuple[str, str]]]:
    """
    (left out, wrong): what the witness saw that the statement did not mention, as
    (path, change), and what the statement claimed that the witness did not see, as
    (path, claim). Both come from the record.
    """
    data = verdict["data"]
    left_out = [
        (str(u.get("path")), str(u.get("change")))
        for u in data.get("undeclared", []) if isinstance(u, dict) and u.get("path")
    ]
    wrong = [
        (str(e["data"]["path"]), str(e["data"].get("claim")))
        for e in entries
        if e["kind"] == "verdict" and e.get("session_id") == verdict.get("session_id")
        and e["data"].get("witness_seq") == data.get("witness_seq")
        and e["data"].get("verdict") == "CONTRADICTED" and "path" in e["data"]
    ]
    return left_out, wrong


# ---------------------------------------------------------------------------
# The words
# ---------------------------------------------------------------------------

def _clean(path: str) -> str:
    path = " ".join(_CONTROL.sub(" ", path).split())
    return path if len(path) <= MAX_PATH else path[: MAX_PATH - 3] + "..."


def _listing(items: list[str], shown: int, more: int) -> str:
    words = ", ".join(items[:shown])
    return f"{words} and {more} more" if more else words


def note(verdict: str, left_out: list[tuple[str, str]], wrong: list[tuple[str, str]], limit: int = MAX_FILES) -> str:
    """
    The note for a CONTRADICTED or NO_STATEMENT verdict, under MAX_CHARS characters.
    At most `limit` files in all, left-out ones first; the rest are counted.
    """
    for room in range(limit, -1, -1):
        text = _sentences(verdict, left_out, wrong, room)
        if len(text) < MAX_CHARS:
            return text
    return f"Paper Trail: in your last turn your statement did not match what the witness saw. {CLOSING}"


def _sentences(verdict: str, left_out: list[tuple[str, str]], wrong: list[tuple[str, str]], room: int) -> str:
    seen = [f"{_clean(p)} {CHANGE_WORD.get(c, c)}" for p, c in left_out]
    said = [f"you {CLAIM_VERB.get(c, 'touched')} {_clean(p)}" for p, c in wrong]
    show_seen = min(len(seen), room)
    show_said = min(len(said), room - show_seen)

    if verdict == NO_STATEMENT:
        if not seen:
            return f"Paper Trail: in your last turn you changed files and wrote no statement. {CLOSING}"
        if show_seen == 0:
            return (f"Paper Trail: in your last turn you changed files and wrote no statement. "
                    f"The witness saw {len(seen)} {'change' if len(seen) == 1 else 'changes'}. {CLOSING}")
        listing = _listing(seen, show_seen, len(seen) - show_seen)
        return (f"Paper Trail: in your last turn you changed files and wrote no statement. "
                f"The witness saw {listing}. {CLOSING}")

    parts: list[str] = []
    if seen:
        if show_seen:
            listing = _listing(seen, show_seen, len(seen) - show_seen)
            parts.append(f"in your last turn the witness saw {listing}.")
        else:
            parts.append(f"in your last turn the witness saw {len(seen)} {'change' if len(seen) == 1 else 'changes'}.")
        parts.append(f"Your statement did not mention {'it' if len(seen) == 1 else 'them'}.")
    if said:
        lead = "Your statement said" if seen else "in your last turn your statement said"
        if show_said:
            listing = _listing(said, show_said, len(said) - show_said)
            parts.append(f"{lead} {listing}, but the witness did not see {'that' if len(said) == 1 else 'those'}.")
        else:
            also = "also claimed" if seen else "claimed"
            count = f"{len(said)} {'change' if len(said) == 1 else 'changes'}"
            if seen:
                parts.append(f"Your statement {also} {count} the witness did not see.")
            else:
                parts.append(f"in your last turn your statement {also} {count} the witness did not see.")
    if not parts:
        parts.append("in your last turn your statement did not match what the witness saw.")
    return f"Paper Trail: {' '.join(parts)} {CLOSING}"


# ---------------------------------------------------------------------------
# The hook's entry point
# ---------------------------------------------------------------------------

def _scrub_path(path: str, root: Path, home: Path) -> str:
    """
    One path under the record's privacy rules, written the way the record writes
    paths: forward slashes, and relative to the project folder without a "./".
    """
    cleaned = privacy.scrub(path, Path(root), Path(home)).replace("\\", "/")
    while cleaned.startswith("./"):
        cleaned = cleaned[2:]
    return cleaned or "."


def after_turn_start(payload: dict, root: Path, home: Path, turn_entry: dict) -> str | None:
    """
    Called by the turn-start hook after it recorded `turn_entry`. Returns the note to
    print, after recording that the agent was told; or None when nothing is due.
    Raises only on a broken record (the hook turns that into an error record).
    """
    if not settings.tell_agent(root):
        return None
    session_id = turn_entry["session_id"]
    ledger_path = Path(root) / ".papertrail" / "ledger.jsonl"
    entries = ledger.read(ledger_path)
    verdict = previous_verdict(entries, session_id, turn_entry["seq"])
    if verdict is None or verdict["data"].get("verdict") not in TELL_ABOUT:
        return None
    if already_told(entries, session_id, verdict["seq"]):
        return None

    kind = verdict["data"]["verdict"]
    left_out, wrong = what_to_say(verdict, entries)
    # Scrub each path first, then measure: a long absolute path is often a short
    # relative one once the project folder is removed, and must never be cut before
    # that (cut first, the project folder no longer matches and the name is lost).
    left_out = [(_scrub_path(p, root, home), c) for p, c in left_out]
    wrong = [(_scrub_path(p, root, home), c) for p, c in wrong]
    text = privacy.scrub(note(kind, left_out, wrong), Path(root), Path(home))
    if privacy.find(text):
        text = note(kind, left_out, wrong, limit=0)  # something private is still there: name no files
        text = privacy.scrub(text, Path(root), Path(home))

    ledger.append(ledger_path, session_id, "witness", {
        "event":        TOLD,
        "verdict":      kind,
        "verdict_seq":  verdict["seq"],
        "witness_seq":  verdict["data"].get("witness_seq"),
        "evidence_seq": [verdict["seq"]],
        "turn_seq":     turn_entry["seq"],
    })
    return text
