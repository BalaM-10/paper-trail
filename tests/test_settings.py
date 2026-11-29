"""Tests for papertrail.settings: .papertrail/settings.json."""
import json

import pytest

from papertrail import settings


def _write(root, text: str) -> None:
    path = root / ".papertrail" / "settings.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def test_no_file_means_on(tmp_path):
    assert settings.read(tmp_path) == ({"tell_agent": True}, None)
    assert settings.tell_agent(tmp_path) is True


def test_false_turns_it_off(tmp_path):
    _write(tmp_path, '{"tell_agent": false}')
    assert settings.tell_agent(tmp_path) is False
    assert settings.read(tmp_path) == ({"tell_agent": False}, None)


def test_true_keeps_it_on_and_other_keys_are_left_alone(tmp_path):
    _write(tmp_path, '{"tell_agent": true, "something_else": 3}')
    assert settings.tell_agent(tmp_path) is True


@pytest.mark.parametrize("text, problem", [
    ("{not json", "it is not valid JSON"),
    ("[1, 2]", "it does not hold a JSON object"),
    ('{"tell_agent": "no"}', '"tell_agent" must be true or false'),
    ('{"tell_agent": 0}', '"tell_agent" must be true or false'),
])
def test_a_file_that_cannot_be_used_leaves_it_on_and_says_why(tmp_path, text, problem):
    _write(tmp_path, text)
    values, reason = settings.read(tmp_path)
    assert values["tell_agent"] is True
    assert reason == problem
    assert settings.tell_agent(tmp_path) is True


def test_a_byte_order_mark_is_tolerated(tmp_path):
    path = tmp_path / ".papertrail" / "settings.json"
    path.parent.mkdir(parents=True)
    path.write_bytes(b'\xef\xbb\xbf{"tell_agent": false}')
    assert settings.tell_agent(tmp_path) is False


def test_a_folder_where_the_file_should_be_is_a_problem_not_a_crash(tmp_path):
    (tmp_path / ".papertrail" / "settings.json").mkdir(parents=True)
    values, reason = settings.read(tmp_path)
    assert values["tell_agent"] is True and reason == "it cannot be read"


def test_the_default_text_is_the_defaults_with_lf():
    text = settings.default_text()
    assert json.loads(text) == {"tell_agent": True}
    assert text.endswith("\n") and "\r" not in text
