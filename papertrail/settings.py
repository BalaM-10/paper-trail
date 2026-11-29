"""A project's Paper Trail settings, in .papertrail/settings.json.

One setting so far: `tell_agent`, whether the turn-start hook tells the agent, at
its next prompt, that its last statement did not match the evidence (see
papertrail/feedback.py). It is on unless the file says `"tell_agent": false`. A
missing file, or one that cannot be read, leaves it on: the setting exists to turn
the feature off on purpose, not by accident.

Standard library only: the hooks import this.
"""
import json
from pathlib import Path

SETTINGS_PATH = ".papertrail/settings.json"
DEFAULTS: dict[str, object] = {"tell_agent": True}


def default_text() -> str:
    """What `init` writes: the defaults, as JSON with LF line endings."""
    return json.dumps(DEFAULTS, indent=2) + "\n"


def read(root: Path) -> tuple[dict[str, object], str | None]:
    """
    The settings over the defaults, and a plain reason when the file is there but
    cannot be used (the defaults then hold). Never raises.
    """
    path = Path(root) / SETTINGS_PATH
    try:
        raw = path.read_bytes()
    except FileNotFoundError:
        return dict(DEFAULTS), None
    except OSError:
        return dict(DEFAULTS), "it cannot be read"
    try:
        data = json.loads(raw.decode("utf-8-sig"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return dict(DEFAULTS), "it is not valid JSON"
    if not isinstance(data, dict):
        return dict(DEFAULTS), "it does not hold a JSON object"
    merged = dict(DEFAULTS)
    if "tell_agent" in data:
        if isinstance(data["tell_agent"], bool):
            merged["tell_agent"] = data["tell_agent"]
        else:
            return merged, '"tell_agent" must be true or false'
    return merged, None


def tell_agent(root: Path) -> bool:
    """True unless the project has turned it off with "tell_agent": false."""
    return read(root)[0]["tell_agent"] is not False
