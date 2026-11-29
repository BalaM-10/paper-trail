"""The test workflow in .github/workflows/tests.yml (read as text, no YAML package)."""

import re
from pathlib import Path

import pytest

WORKFLOW = Path(__file__).resolve().parents[1] / ".github" / "workflows" / "tests.yml"


def _text() -> str:
    return WORKFLOW.read_text(encoding="utf-8")


def test_runs_on_all_three_systems():
    text = _text()
    match = re.search(r"os:\s*\[([^\]]+)\]", text)
    assert match, "no os matrix found"
    systems = {s.strip() for s in match.group(1).split(",")}
    assert systems == {"ubuntu-latest", "windows-latest", "macos-latest"}
    assert "runs-on: ${{ matrix.os }}" in text


def test_one_system_failing_does_not_hide_the_others():
    assert re.search(r"fail-fast:\s*false", _text())


def test_runs_on_push_and_pull_request():
    text = _text()
    assert re.search(r"^on:\s*\n\s+push:", text, re.M)
    assert re.search(r"^\s+pull_request:", text, re.M)


def test_uses_the_pinned_versions():
    text = _text()
    assert 'python-version: "3.11"' in text
    assert re.search(r"node-version:\s*20\b", text)


# Each of these declares `runs: using: node24` in its action.yml (upload-pages-artifact is a
# composite action and wraps upload-artifact v7). Older majors run on Node 20, which GitHub
# warns about.
NODE24_ACTIONS = {
    "actions/checkout": "v6",
    "actions/setup-python": "v6",
    "actions/setup-node": "v6",
    "actions/upload-pages-artifact": "v5",
    "actions/deploy-pages": "v5",
}
PAGES = WORKFLOW.parent / "pages.yml"


def _actions(text: str) -> list[tuple[str, str]]:
    return re.findall(r"uses:\s*([\w.-]+/[\w.-]+)@(\S+)", text)


@pytest.mark.parametrize("workflow", [WORKFLOW, PAGES], ids=lambda p: p.name)
def test_every_action_is_a_version_that_runs_on_node_24(workflow):
    used = _actions(workflow.read_text(encoding="utf-8"))
    assert used, f"no actions found in {workflow.name}"
    for name, version in used:
        assert name in NODE24_ACTIONS, f"{name} is not known to run on Node 24"
        assert version == NODE24_ACTIONS[name], f"{name}@{version}: use {NODE24_ACTIONS[name]}"


def test_the_test_workflow_uses_checkout_python_and_node():
    names = {name for name, _ in _actions(_text())}
    assert names == {"actions/checkout", "actions/setup-python", "actions/setup-node"}


def test_runs_the_python_and_web_checks():
    text = _text()
    for command in (
        "pip install -r requirements.txt",
        "python -m pytest tests/ -q",
        "npm ci",
        "npx vitest run",
        "npm run build",
    ):
        assert f"run: {command}" in text, command


def test_web_steps_run_in_the_web_folder():
    text = _text()
    for command in ("npm ci", "npx vitest run", "npm run build"):
        step = re.search(rf"run: {re.escape(command)}\n(\s+)working-directory: web", text)
        assert step, f"{command} must run in web/"


def test_nothing_secret_is_used():
    assert "secrets." not in _text()