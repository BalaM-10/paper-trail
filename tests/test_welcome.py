"""paper-trail-welcome: the README's opening lines, the Pages build and the preview image."""
import re
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
README = ROOT / "README.md"
PAGES = ROOT / ".github" / "workflows" / "pages.yml"
LIVE = "Live demo: https://balam-10.github.io/paper-trail/"


def _lines() -> list[str]:
    return README.read_text(encoding="utf-8").split("\n")


def test_the_live_demo_sits_next_to_the_tests_badge():
    badge = next(line for line in _lines() if line.startswith("[![Tests]("))
    assert badge.endswith(") " + LIVE)
    assert README.read_text(encoding="utf-8").count(LIVE) == 1


def test_the_video_line_is_left_as_it_was():
    lines = _lines()
    i = lines.index("Video: (link added at submission)")
    assert lines[i - 1] == "<!-- video: replace the next line with the link at submission -->"


def test_the_live_demo_line_makes_no_promises():
    assert not re.search(r"tamper-proof|guarantee|\bfirst\b|\bonly\b", LIVE, re.IGNORECASE)


def test_the_pages_build_is_given_the_sites_absolute_address():
    text = PAGES.read_text(encoding="utf-8")
    assert 'echo "VITE_SITE_URL=https://${owner}.github.io/${GITHUB_REPOSITORY#*/}/" >> "$GITHUB_ENV"' in text
    assert 'owner="${GITHUB_REPOSITORY_OWNER,,}"' in text  # Pages addresses are lower case
    assert text.index("VITE_SITE_URL") < text.index("run: npm run build")
    assert "VITE_REPO_URL: https://github.com/${{ github.repository }}" in text


def test_the_preview_image_is_1200_by_630_and_drawn_by_a_script():
    png = (ROOT / "web" / "public" / "preview.png").read_bytes()
    assert png[:8] == b"\x89PNG\r\n\x1a\n"
    assert struct.unpack(">II", png[16:24]) == (1200, 630)
    script = (ROOT / "web" / "scripts" / "make_preview.py").read_text(encoding="utf-8")
    assert "python web/scripts/make_preview.py" in script


def test_the_preview_script_takes_its_colours_from_the_page():
    import importlib.util
    spec = importlib.util.spec_from_file_location("make_preview", ROOT / "web" / "scripts" / "make_preview.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    colours = module.colours((ROOT / "web" / "src" / "styles" / "paper.css").read_text(encoding="utf-8"))
    html = module.page(colours, "file:///font.woff2")
    for name in ("stage-bg", "paper-bg", "band", "ink"):
        assert colours[name] in html, name
    assert "Did the agent do what it said?" in html and "CONTRADICTED" in html
    assert module.png_size(ROOT / "web" / "public" / "preview.png") == (1200, 630)
