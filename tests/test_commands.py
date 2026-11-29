"""Tests for papertrail.commands: which project files a recorded shell command names."""
import re

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from papertrail.commands import named_paths


@pytest.mark.parametrize("command, cwd, expected", [
    # the reads Kiro makes most often, from the project folder
    ("Get-Content README.md", ".", {"README.md"}),
    ("cat sample/notes.txt", ".", {"sample/notes.txt"}),
    ("type sample\\notes.txt", ".", {"sample/notes.txt"}),
    ("Select-String -Path papertrail/ledger.py -Pattern def", ".", {"papertrail/ledger.py", "def"}),
    ("Get-Content -Path ./docs/a.md -TotalCount 40", ".", {"docs/a.md"}),
    # several files, quotes, commas and pipes
    ('Get-Content "docs/a b.md", notes.txt | Select-Object -First 5', ".", {"docs/a b.md", "notes.txt"}),
    ("cat 'x.txt' y.txt; Get-Content z.txt", ".", {"x.txt", "y.txt", "z.txt"}),
    # run from a subfolder: the tool call's cwd
    ("Get-Content src/App.tsx", "web", {"web/src/App.tsx"}),
    ("cat ../README.md", "web", {"README.md"}),
    # run from a subfolder: cd and friends earlier in the same command
    ("cd web; Get-Content src\\App.tsx", ".", {"web/src/App.tsx"}),
    ("cd web && cat src/main.tsx", ".", {"web/src/main.tsx"}),
    ("Set-Location web; Get-Content package.json", ".", {"web/package.json"}),
    ("sl web; cat index.html", ".", {"web/index.html"}),
    ("pushd sample; cat notes.txt; popd; cat README.md", ".", {"sample/notes.txt", "README.md"}),
    ("cd ..; cat README.md", "web", {"README.md"}),
    ("cd src/lib; cat ../App.tsx", "web", {"web/src/App.tsx"}),
    # the recorder wrote the project folder as "."
    ("Get-Content .\\web\\src\\App.tsx", ".", {"web/src/App.tsx"}),
    ("cd .\\web; cat src/a.ts", ".", {"web/src/a.ts"}),
    # a value glued to an option is a word too
    ("Get-Content -Path:secret.txt", ".", {"secret.txt"}),
    ("tool --file=x.txt --count=3", ".", {"x.txt"}),
    # a script named as a path is a word of the command too
    (".\\tools\\check.ps1 -All", ".", {"tools/check.ps1"}),
])
def test_names_the_files_a_command_names(command, cwd, expected):
    assert named_paths(command, cwd) == expected


@pytest.mark.parametrize("command, cwd", [
    ("Select-String -Path src/*.py -Pattern zzz", "."),  # a glob does not name one file
    ("cat src/?.py data/[ab].csv", "."),
    ("cat [path]/x.txt", "."),                            # outside the project, already replaced
    ("cat ~/notes.txt", "."),
    ("cat $env:USERPROFILE", "."),
    ("curl https://example.org/a.md", "."),
    ("cat /etc/hosts", "."),
    ("cat C:/Windows/win.ini", "."),
    ("cat \\\\server\\share\\x.txt", "."),
    ("cat ../../outside.txt", "web"),                     # leaves the project
    ("cat ../outside.txt", "."),
    ("cd ..; cat outside.txt", "."),
    ("cd; cat notes.txt", "."),                           # a bare cd goes home
    ("cat x.txt", "[path]/elsewhere"),                    # ran outside the project
    ("", "."),
    ("   ", "."),
])
def test_names_nothing(command, cwd):
    assert named_paths(command, cwd) - {"zzz"} == set()


def test_the_program_itself_is_not_a_file():
    assert "python" not in named_paths("python -m pytest tests/ -q", ".")
    assert "tests" in named_paths("python -m pytest tests/ -q", ".")
    assert named_paths("Get-Content", ".") == set()
    assert named_paths("git; npm", ".") == set()


def test_counts_are_not_files():
    assert named_paths("Get-Content a.txt -TotalCount 40 | Select-Object -First 5", ".") == {"a.txt"}


def test_a_missing_cwd_is_read_as_the_project_folder():
    assert named_paths("cat notes.txt", None) == {"notes.txt"}


def test_not_text_names_nothing():
    assert named_paths({"size": 10, "sha256": "x"}, ".") == set()  # a long command kept as a digest
    assert named_paths(None, ".") == set()


@given(st.text(max_size=80), st.one_of(st.none(), st.text(max_size=20)))
@settings(max_examples=300, deadline=None)
def test_property_never_raises_and_only_names_paths_inside_the_project(command, cwd):
    for path in named_paths(command, cwd):
        assert path and not path.startswith(("/", "../")) and path != ".."
        assert "\\" not in path
        assert not any(c in path for c in "*?[")
        assert not re.match(r"^[A-Za-z]:", path)  # never a drive path such as C:\x or c:/x


@pytest.mark.parametrize("command, named", [
    ("cat 0: notes:v2", {"0:", "notes:v2"}),  # a colon after a digit, or later in a name, is not a drive
    ("cat C:x c:/y D:\\z a:b", set()),          # a letter and a colon is a drive (a:b is drive a:, folder-relative)
])
def test_only_a_letter_and_a_colon_is_a_drive(command, named):
    assert named_paths(command, ".") == named


WORD = st.text(alphabet="abcxyz", min_size=1, max_size=5)
REL = st.lists(WORD, min_size=1, max_size=3).map("/".join)


@given(REL, st.sampled_from(["Get-Content", "cat", "type", "Select-String -Path"]))
@settings(max_examples=150, deadline=None)
def test_property_a_relative_path_is_named_from_the_project_folder(path, program):
    assert path in named_paths(f"{program} {path}", ".")


@given(WORD, REL)
@settings(max_examples=150, deadline=None)
def test_property_cwd_and_cd_give_the_same_answer(folder, path):
    assert named_paths(f"cat {path}", folder) == named_paths(f"cd {folder}; cat {path}", ".")
    assert f"{folder}/{path}" in named_paths(f"cat {path}", folder)
