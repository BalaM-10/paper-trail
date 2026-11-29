"""Line endings: LF in the repository and in every checkout, binary files left alone.

A Windows checkout with core.autocrlf=true once turned LF into CRLF, and tests that
compare files byte for byte (the installer's assets, the README table) failed on the
Windows runner. .gitattributes decides instead of each machine's git settings.
"""
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
ATTRIBUTES = ROOT / ".gitattributes"

needs_git = pytest.mark.skipif(
    shutil.which("git") is None or not (ROOT / ".git").exists(),
    reason="needs git and a git checkout (not an unpacked source archive)",
)


def _git(*args: str) -> str:
    return subprocess.run(
        ["git", *args], cwd=ROOT, capture_output=True, text=True, check=True, encoding="utf-8",
    ).stdout


def _rules() -> list[list[str]]:
    lines = ATTRIBUTES.read_text(encoding="utf-8").splitlines()
    return [line.split() for line in lines if line.strip() and not line.lstrip().startswith("#")]


def test_every_text_file_is_lf_whatever_the_machine_says():
    assert ["*", "text=auto", "eol=lf"] in _rules()


@pytest.mark.parametrize("pattern", ["*.bin", "*.woff", "*.woff2", "*.ttf", "*.otf", "*.png", "*.jpg", "*.gif", "*.ico", "*.webp"])
def test_binary_files_are_marked_binary(pattern):
    assert [pattern, "binary"] in _rules()


def test_the_attributes_file_is_itself_lf_and_has_no_byte_order_mark():
    raw = ATTRIBUTES.read_bytes()
    assert b"\r" not in raw and not raw.startswith(b"\xef\xbb\xbf")


@needs_git
@pytest.mark.parametrize("path", [
    "papertrail/assets/mcp-server.json", "README.md", "web/public/demo/ledger.jsonl",
    ".kiro/hooks/record.py", "web/src/App.tsx", "web/src/styles/paper.css", ".github/workflows/tests.yml",
])
def test_git_checks_out_these_text_files_with_lf(path):
    out = _git("check-attr", "text", "eol", "--", path)
    assert f"{path}: text: set" in out or f"{path}: text: auto" in out, out
    assert f"{path}: eol: lf" in out, out


@needs_git
def test_git_never_converts_the_binary_sample_file():
    out = _git("check-attr", "text", "binary", "--", "sample/cache/output.bin")
    assert "sample/cache/output.bin: text: unset" in out, out
    assert "sample/cache/output.bin: binary: set" in out, out


@needs_git
def test_no_tracked_file_is_stored_with_crlf():
    """`git ls-files --eol` says how each file is stored; `i/crlf` or `i/mixed` would be a CRLF file."""
    stored = [line for line in _git("ls-files", "--eol").splitlines() if line.strip()]
    assert stored, "git listed no files"
    crlf = [line.split("\t")[-1] for line in stored if line.split()[0] in ("i/crlf", "i/mixed")]
    assert crlf == []
