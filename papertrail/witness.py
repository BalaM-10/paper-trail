"""Folder snapshot and diff for Paper Trail."""

import hashlib
import os
from pathlib import Path

from papertrail.ignore import GITIGNORE, Matcher
from papertrail.watch import is_setup, setup_paths

#: Folders skipped at the top of the project only: `src/build/` is still watched.
TOP_LEVEL_SKIP: frozenset[str] = frozenset({'.git', '.papertrail', 'build', 'dist'})
#: Folders skipped at any depth: installed packages and caches.
ANY_DEPTH_SKIP: frozenset[str] = frozenset({'node_modules', '__pycache__', '.venv'})
#: Every skipped folder name, for callers that list them.
EXCLUDE: frozenset[str] = TOP_LEVEL_SKIP | ANY_DEPTH_SKIP


def is_skipped(path: str) -> bool:
    """True if the relative path lies in a skipped folder (see TOP_LEVEL_SKIP, ANY_DEPTH_SKIP)."""
    parts = [p for p in path.replace('\\', '/').split('/') if p not in ('', '.')]
    folders = parts[:-1]
    return bool(folders) and (folders[0] in TOP_LEVEL_SKIP or any(p in ANY_DEPTH_SKIP for p in folders))


def snapshot(root: Path, matcher: Matcher | None = None) -> dict[str, dict[str, int | str]]:
    """The snapshot alone, for callers that do not need the list of unreadable paths."""
    return read_project(root, matcher)[0]


def read_project(root: Path, matcher: Matcher | None = None) -> tuple[dict[str, dict[str, int | str]], list[str]]:
    """
    Walk root, skipping the folders in TOP_LEVEL_SKIP at the top and those in
    ANY_DEPTH_SKIP at any depth, and anything the project's .gitignore or the
    built-in list of caches ignores
    (see papertrail/ignore.py). `matcher` is for tests; by default it is built from root.

    Returns (snapshot, unreadable).
    snapshot:   {forward_slash_relative_path: {"size": int, "sha256": str}}, where the
                SHA-256 covers the file's full contents (read in 64 KB chunks).
    unreadable: the sorted relative paths the witness could not read: a file whose
                size or contents could not be read, or a folder it could not list
                (with a trailing "/"). They are not in the snapshot, and the record says
                so, so a claim about them is never taken as checked.
    """
    if matcher is None:
        matcher = Matcher.load(root)
    result: dict[str, dict[str, int | str]] = {}
    unreadable: set[str] = set()

    def cannot_list(error: OSError) -> None:
        name = getattr(error, "filename", None)
        if name is None:
            return
        try:
            rel = Path(name).relative_to(root).as_posix()
        except ValueError:
            return
        if rel not in (".", ""):
            unreadable.add(rel.rstrip("/") + "/")

    for dirpath, dirs, files in os.walk(root, topdown=True, onerror=cannot_list):
        here = Path(dirpath).relative_to(root).as_posix()
        here = "" if here == "." else here + "/"
        # Prune excluded and ignored directories in-place so os.walk won't descend into
        # them. Nothing below a pruned folder is asked about, so `matches` is enough.
        skip = ANY_DEPTH_SKIP | (TOP_LEVEL_SKIP if not here else frozenset())
        dirs[:] = [d for d in dirs if d not in skip and not matcher.matches(here + d, True)]

        for filename in files:
            if matcher.matches(here + filename, False):
                continue
            abs_path = Path(dirpath) / filename
            rel = abs_path.relative_to(root).as_posix()
            try:
                size = abs_path.stat().st_size
                sha256 = _sha256(abs_path)
            except OSError:
                unreadable.add(rel)
                continue
            result[rel] = {'size': size, 'sha256': sha256}

    # The recording setup and the ignore rules are always snapshotted, even where
    # .gitignore would skip them.
    always = list(setup_paths(root)) + ([GITIGNORE] if (Path(root) / GITIGNORE).is_file() else [])
    for rel in always:
        if rel in result:
            continue
        abs_path = Path(root) / rel
        try:
            result[rel] = {'size': abs_path.stat().st_size, 'sha256': _sha256(abs_path)}
        except OSError:
            unreadable.add(rel)
            continue
        unreadable.discard(rel)

    return result, sorted(unreadable)


def unknown(path: str, unreadable) -> bool:
    """True if the witness could not read this path, or it lies in a folder it could not list."""
    if not unreadable:
        return False
    return path in unreadable or any(u.endswith("/") and path.startswith(u) for u in unreadable)


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()


def without_ignored(snap: dict[str, dict], root: Path, matcher: Matcher | None = None) -> dict[str, dict]:
    """
    A snapshot taken before the ignore rule existed still lists cache files. Drop what
    the rule skips, so comparing it with a newer snapshot does not report them as deleted.
    `matcher` is the rule to read it with; by default the project's current one.
    """
    if matcher is None:
        matcher = Matcher.load(root)
    return {p: v for p, v in snap.items() if is_setup(p) or not matcher.is_ignored(p, False)}


def became_unreadable(baseline: dict[str, dict], unreadable_now, unreadable_before=()) -> list[str]:
    """
    The paths the witness could read at the baseline and cannot read now: a file the
    baseline snapshot held, or a folder under which it held a file. Sorted.
    """
    before = set(unreadable_before)
    found = []
    for u in unreadable_now:
        if u in before:
            continue
        if u in baseline or (u.endswith('/') and any(p.startswith(u) for p in baseline)):
            found.append(u)
    return sorted(found)


def diff(
    old: dict[str, dict],
    new: dict[str, dict],
    unreadable=(),
) -> dict[str, list[str]]:
    """
    Return {"created": [...], "deleted": [...], "modified": [...]}.

    "modified" means same path, different sha256 (the fingerprint of its full contents,
    so any change to a file is seen). All lists are sorted. A path either snapshot
    could not read (`unreadable`) is left out: the witness cannot say what happened to it.
    """
    skip = set(unreadable)
    old_keys = {p for p in old if not unknown(p, skip)}
    new_keys = {p for p in new if not unknown(p, skip)}

    created = sorted(new_keys - old_keys)
    deleted = sorted(old_keys - new_keys)
    modified = sorted(
        p for p in old_keys & new_keys
        if old[p]['sha256'] != new[p]['sha256']
    )

    return {'created': created, 'deleted': deleted, 'modified': modified}
