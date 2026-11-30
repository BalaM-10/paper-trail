"""Statement parser for Paper Trail."""

import json
import re
import sys
from pathlib import Path

AGENT_KEYS: frozenset[str] = frozenset({
    'summary',
    'files_read',
    'files_created',
    'files_modified',
    'files_deleted',
})

PROMOTED_KEYS: frozenset[str] = AGENT_KEYS | frozenset({
    'session_id',
    'ts',
    'witness_seq',
})

FILE_LISTS: frozenset[str] = frozenset({
    'files_read',
    'files_created',
    'files_modified',
    'files_deleted',
})


_DOUBLED = re.compile(r"/{2,}")
_DRIVE_PATH = re.compile(r"^[A-Za-z]:/")


def clean_path(path: str, root: Path | None) -> str:
    """
    A claimed path in the form the witness uses: backslashes become `/`, doubled slashes
    collapse, an absolute path inside `root` becomes relative, and a leading `./` goes
    (paper-trail-hardening, R4). A path outside the project stays absolute, cleaned.
    """
    p = _DOUBLED.sub("/", str(path).replace("\\", "/"))
    if root is not None and (p.startswith("/") or _DRIVE_PATH.match(p)):
        base = _DOUBLED.sub("/", str(root).replace("\\", "/")).rstrip("/")
        fold = sys.platform == "win32" or bool(_DRIVE_PATH.match(p))

        def same(a: str, b: str) -> bool:
            return a.lower() == b.lower() if fold else a == b

        if same(p, base):
            p = "."
        elif len(p) > len(base) and p[len(base)] == "/" and same(p[:len(base)], base):
            p = p[len(base) + 1:]
    while p.startswith("./"):
        p = p[2:]
    return p


def parse(path: Path, root: Path | None = None) -> dict:
    """
    Load JSON from path, validate the promoted eight-field form, and return
    the dict.

    Validation order:
      1. All eight keys present (raises ValueError naming the missing key).
      2. For each file list, no absolute paths (raises ValueError naming the path).
      3. No duplicates within each list.

    Back-slashes in file list paths are normalised to forward slashes before
    returning. With `root` (the project folder) each path is cleaned first
    (`clean_path`): an absolute path inside the project becomes relative, so it is
    not refused, and two spellings of one path (`a.py`, `./a.py`) count once.

    Raises ValueError with a descriptive message on any violation.
    Raises json.JSONDecodeError on invalid JSON.
    """
    raw = json.loads(path.read_text(encoding='utf-8'))

    # 1. All eight promoted keys must be present.
    for key in sorted(PROMOTED_KEYS):
        if key not in raw:
            raise ValueError(f"missing required key: '{key}'")

    # 2 & 3. Validate and normalise file lists.
    for key in FILE_LISTS:
        seen: set[str] = set()
        normalised: list[str] = []
        written: set[str] = set()
        for p in raw[key]:
            norm = clean_path(p, root) if root is not None else p.replace('\\', '/')
            # Detect absolute paths (Windows drive letter or Unix leading slash).
            if _is_absolute(norm):
                raise ValueError(
                    f"absolute path in '{key}': {p!r}"
                )
            if norm in seen:
                if root is not None and p not in written:
                    continue  # the same path in another spelling
                raise ValueError(
                    f"duplicate path in '{key}': {norm!r}"
                )
            seen.add(norm)
            written.add(p)
            normalised.append(norm)
        raw[key] = normalised

    return raw


def _is_absolute(p: str) -> bool:
    """True if p looks like an absolute path (drive letter or leading slash)."""
    if p.startswith('/') or p.startswith('\\'):
        return True
    # Windows drive letter: C:\ or C:/
    if len(p) >= 3 and p[1] == ':' and p[2] in ('/', '\\'):
        return True
    return False
