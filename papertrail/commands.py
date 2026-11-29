"""Which project files a recorded shell command names.

Kiro often reads a file with a shell command (Get-Content, cat, type, Select-String)
rather than its file tool. The verifier then has no file-tool record for the read.
This module finds the files a command names, so a `files_read` claim can point at
the command line in the record.

A command *names* a file when one of its words, read as a path from the folder the
command ran in, is that file. The folder is the tool call's `cwd`, changed by any
`cd`, `chdir`, `Set-Location`, `sl`, `pushd` or `Push-Location` earlier in the same
command (and back by `popd` or `Pop-Location`). A value glued to an option
(`-Path:x.txt`, `--file=x.txt`) is a word too. Not counted:
- the program itself (the first word of each statement), unless it is written as a
  path (`.\\run.ps1`);
- options (`-Path`, `--file`), and words made only of digits (counts such as `-First 5`);
- globs (`*`, `?`, `[...]`): a pattern does not name one file;
- anything outside the project folder, and what the recorder already replaced
  (`[path]/...`, `~/...`), variables (`$x`) and addresses (`http://...`).

The recorder writes the project folder as `.`, so `C:\\proj\\src\\a.py` reaches the
record as `.\\src\\a.py`. A word that starts with `./` is therefore read both from
the command's folder and from the project folder: the record cannot tell which one
the agent typed.

Standard library only: the stop hook imports this through the verifier. Pure
functions, no file access: a command naming a file is not proof that it was read,
and the sentence on the page says only that the record shows such a command.
"""
import posixpath
import re

#: Words that change the folder for the rest of the command.
_CHANGE_DIR = frozenset({"cd", "chdir", "set-location", "sl", "pushd", "push-location"})
_BACK_DIR = frozenset({"popd", "pop-location"})

# Between statements; between words; never part of a path.
_STATEMENT_ENDS = ";|&\n\r"
_WORD_ENDS = " \t,(){}<>"
_COUNT = re.compile(r"^\d+$")
_OPTION_VALUE = re.compile(r"^--?[\w-]+[=:](.+)$")
_GLOB = re.compile(r"[*?\[]")
_DRIVE = re.compile(r"^[A-Za-z]:")
_NOT_A_PATH = re.compile(r"^(?:\$|~|\[(?:path|user|machine)\]|[a-z][a-z0-9+.-]*://)", re.IGNORECASE)


def _statements(command: str) -> list[list[str]]:
    """The command as statements, each a list of words with quotes removed."""
    statements: list[list[str]] = [[]]
    word: list[str] = []
    quote = ""
    started = False  # a quoted empty string is still a word

    def end_word() -> None:
        nonlocal word, started
        if word or started:
            statements[-1].append("".join(word))
        word, started = [], False

    for char in command:
        if quote:
            if char == quote:
                quote = ""
            else:
                word.append(char)
        elif char in "'\"":
            quote, started = char, True
        elif char in _STATEMENT_ENDS:
            end_word()
            if statements[-1]:
                statements.append([])
        elif char in _WORD_ENDS:
            end_word()
        else:
            word.append(char)
    end_word()
    return [s for s in statements if s]


def _clean(word: str) -> str | None:
    """The word as a forward-slash relative path, or None if it cannot name a project file."""
    glued = _OPTION_VALUE.match(word)
    if glued:  # -Path:notes.txt, --file=notes.txt
        word = glued.group(1)
    if not word or word.startswith("-") or _GLOB.search(word) or _COUNT.match(word):
        return None
    if _NOT_A_PATH.match(word) or _DRIVE.match(word) or word.startswith(("\\\\", "//")):
        return None
    path = word.replace("\\", "/")
    if path.startswith("/"):
        return None  # absolute: the recorder already removed the project folder from these
    return path


def _join(folder: str, path: str) -> str | None:
    """`path` read from `folder` (both project-relative), or None if it leaves the project."""
    joined = posixpath.normpath(posixpath.join(folder, path))
    if joined == "." or joined == ".." or joined.startswith("../"):
        return None
    return joined


def _readings(folders: set[str], word: str) -> set[str]:
    """Every project path the word can stand for, from any of the folders it may be read from."""
    path = _clean(word)
    if path is None:
        return set()
    found = {p for folder in folders if (p := _join(folder, path)) is not None}
    if path.startswith("./") or path == ".":
        root = _join(".", path)
        if root is not None:
            found.add(root)
    return found


def _move(folders: set[str], target: str | None) -> set[str]:
    """The folders after `cd target`. Leaving the project gives an empty set (unknown)."""
    if target is None:
        return set()  # a bare `cd` goes to the home folder, outside the project
    path = _clean(target)
    if path is None:
        return set()
    starts = set(folders) | ({"."} if path.startswith("./") or path == "." else set())
    moved = {posixpath.normpath(posixpath.join(folder, path)) for folder in starts}
    return {m for m in moved if m != ".." and not m.startswith("../")}


def _is_program(word: str) -> bool:
    """The first word of a statement is the program, unless it is written as a path (.\\run.ps1)."""
    return "/" not in word and "\\" not in word


def _folder_of(cwd: str | None) -> set[str]:
    """Where the command started, as a set of possible project folders (empty if unknown)."""
    if cwd is None:
        return {"."}
    path = _clean(cwd) if cwd not in (".", "") else "."
    if path is None:
        return set()  # outside the project, or replaced by the recorder: relative words cannot be read
    joined = posixpath.normpath(path)
    return set() if joined.startswith("..") else {joined}


def named_paths(command: str, cwd: str | None = ".") -> set[str]:
    """
    The project files a command names, as forward-slash paths relative to the project.

    `cwd` is the folder the command ran in, relative to the project ("." for the project
    folder itself), as the recorder stores it. None means it was not recorded, and the
    command is taken to have run in the project folder.
    """
    if not isinstance(command, str) or not command.strip():
        return set()
    folders = _folder_of(cwd)
    stack: list[set[str]] = []
    named: set[str] = set()
    for words in _statements(command):
        verb = words[0].lower()
        if verb in _CHANGE_DIR:
            target = next((w for w in words[1:] if not w.startswith("-")), None)
            stack.append(folders)
            folders = _move(folders, target)
            continue
        if verb in _BACK_DIR:
            if stack:
                folders = stack.pop()
            continue
        for word in words[1:] if _is_program(words[0]) else words:
            named |= _readings(folders, word)
    return named
