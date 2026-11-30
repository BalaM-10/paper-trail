"""The README's first screen and its exact words (paper-trail-clarity, R3, R5, R6)."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
README = (ROOT / "README.md").read_text(encoding="utf-8")
GIT = "Git records what changed. Paper Trail records what the agent claimed, what actually happened, and whether the two agree."
WHY = ("Security teams once sent audit logs to a line printer, because a printed page cannot be quietly edited. "
       "Paper Trail brings that habit back for AI coding agents.")
WITNESS = "a check of the files on disk, taken outside the agent's own account, on the same machine"


def _flat(text: str) -> str:
    return " ".join(text.split())


def _first_screen() -> str:
    return README[: README.index("**Did the agent do what it said?**")]


def test_the_two_sentences_open_the_readme_in_order():
    top = _flat(_first_screen())
    assert top.index(GIT) < top.index(WHY)
    assert _flat(README.split("\n", 1)[1]).startswith(GIT)  # still first, right under the title


def test_a_badge_for_the_tests_workflow():
    badge = re.search(r"\[!\[Tests\]\((https://github\.com/[^)]+/actions/workflows/tests\.yml/badge\.svg)\)\]\(([^)]+)\)", _first_screen())
    assert badge, "no Tests badge on the first screen"
    assert badge.group(2).endswith("/actions/workflows/tests.yml")
    assert (ROOT / ".github" / "workflows" / "tests.yml").is_file()


def test_the_video_line_is_marked_for_submission():
    lines = _first_screen().splitlines()
    at = lines.index("Video: (link added at submission)")
    assert lines[at - 1].startswith("<!--") and "video" in lines[at - 1].lower()


def test_a_three_line_quick_start():
    block = re.search(r"\*\*Quick start\*\*[^\n]*\n\n```powershell\n(.*?)\n```", _first_screen(), re.S)
    assert block, "no quick start"
    commands = block.group(1).splitlines()
    assert len(commands) == 3
    assert commands[0] == "pip install ."
    assert commands[1].startswith("python -m papertrail init ")
    assert commands[2].startswith("python -m papertrail doctor ")


def test_a_three_line_limits_box_that_links_to_the_full_section():
    box = [line for line in _first_screen().splitlines() if line.startswith("> ")]
    assert len(box) == 3
    assert box[0].startswith("> **Limits.**")
    assert "](#what-this-proves-and-what-it-doesnt)" in box[-1]
    assert "## What this proves, and what it doesn't" in README


def test_the_witness_is_described_in_exact_words_and_never_as_independent():
    assert WITNESS in _flat(README)
    assert not re.search(r"independen", README, re.I)
    proves = _flat(README[README.index("## What this proves"): README.index("## How this differs")])
    # there it describes the snapshot the witness takes, in the same exact words
    assert "a snapshot of the files on disk, taken outside the agent's own account, on the same machine" in proves


def test_the_fingerprint_covers_full_contents_which_are_never_stored():
    proves = _flat(README[README.index("## What this proves"): README.index("## How this differs")])
    assert "the fingerprint (SHA-256) covers each file's full contents" in proves
    assert "any change to a file is seen" in proves
    assert "The contents themselves are never stored" in proves


def test_files_the_witness_could_not_read_are_a_stated_limit():
    does_not = _flat(README[README.index("**It does not prove**"): README.index("## How this differs")])
    assert "Anything about a file the witness could not read" in does_not
    assert "claims about it are UNVERIFIED" in does_not
