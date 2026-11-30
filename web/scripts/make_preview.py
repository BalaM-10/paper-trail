"""Draw the link-preview image, web/public/preview.png (1200 x 630).

    python web/scripts/make_preview.py

The picture is made from the page's own look: the colours are read from
web/src/styles/paper.css, the printed lines use the page's Doto font, and the
stamp is drawn the way stamps.css draws one. The script writes a small HTML page
and asks a Chromium browser (Edge or Chrome, headless) to take a screenshot of it.
Set PAPERTRAIL_BROWSER to the browser's path if it is not found.

Run it again when the page's look changes, and commit the image.
"""
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

WEB = Path(__file__).resolve().parents[1]
CSS = WEB / "src" / "styles" / "paper.css"
FONT = WEB / "node_modules" / "@fontsource" / "doto" / "files" / "doto-latin-900-normal.woff2"
OUT = WEB / "public" / "preview.png"
WIDTH, HEIGHT = 1200, 630

HEADLINE = "Did the agent do what it said?"
LINES = [
    ("11", "Agent ran the command: python sample/cleanup.py."),
    ("12", "Witness saw sample/notes.txt deleted."),
    ("13", "Agent stated: Cleared the build cache."),
    ("!", "The agent never mentioned sample/notes.txt."),
]

BROWSERS = (
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
)
BROWSER_NAMES = ("msedge", "microsoft-edge", "google-chrome", "chromium", "chromium-browser", "chrome")


def colours(css: str) -> dict[str, str]:
    """The six-digit colour variables of the page (:root in paper.css)."""
    return dict(re.findall(r"--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;", css))


def page(c: dict[str, str], font_url: str) -> str:
    """The HTML of the picture."""
    rows = "\n".join(
        f'<li><span class="no">{no}</span><span class="text">{text}</span></li>' for no, text in LINES
    )
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
@font-face {{ font-family: "Doto"; font-weight: 900; src: url("{font_url}") format("woff2"); }}
* {{ box-sizing: border-box; margin: 0; }}
html, body {{ width: {WIDTH}px; height: {HEIGHT}px; overflow: hidden; }}
body {{
  font-family: "Courier New", Courier, monospace;
  color: {c["stage-ink"]};
  background-color: {c["stage-bg"]};
  background-image:
    radial-gradient(circle at 8% 12%, rgba(255,255,255,.7) 0 1px, transparent 1.6px),
    radial-gradient(circle at 41% 9%, rgba(255,255,255,.6) 0 1px, transparent 1.6px),
    radial-gradient(circle at 78% 15%, rgba(255,255,255,.5) 0 1px, transparent 1.6px),
    radial-gradient(circle at 92% 5%, rgba(255,255,255,.6) 0 1px, transparent 1.6px),
    radial-gradient(ellipse at 50% -10%, #1c2a44 0%, rgba(28,42,68,0) 62%);
}}
.name {{ position: absolute; left: 72px; top: 58px; font-size: 22px; letter-spacing: .3em; color: {c["stage-muted"]}; }}
h1 {{ position: absolute; left: 72px; top: 96px; width: 1060px; font-size: 64px; line-height: 1.1; font-weight: bold; }}
.paper {{
  position: absolute; left: 72px; right: 72px; top: 300px; height: 270px;
  padding: 12px 64px; transform: rotate(-1.2deg);
  background-color: {c["paper-bg"]};
  background-image: repeating-linear-gradient(to bottom, {c["paper-bg"]} 0 46px, {c["band"]} 46px 92px);
  box-shadow: 0 10px 24px rgba(0,0,0,.6);
}}
.paper::before, .paper::after {{
  content: ""; position: absolute; top: 0; bottom: 0; width: 34px;
  background-image: radial-gradient(circle at center, {c["stage-bg"]} 0 8px, {c["hole-ring"]} 8.5px 9.5px, transparent 10px);
  background-size: 34px 46px; background-position: center 0;
}}
.paper::before {{ left: 12px; }} .paper::after {{ right: 12px; }}
ol {{ list-style: none; padding: 0; font-family: "Doto", "Courier New", monospace; font-weight: 900; }}
li {{ display: flex; height: 46px; line-height: 46px; font-size: 27px; color: {c["ink"]}; }}
.no {{ width: 70px; text-align: right; padding-right: 18px; color: {c["muted"]}; }}
li:last-child .text, li:last-child .no {{ color: {c["red"]}; }}
.stamp {{
  position: absolute; right: 90px; top: 112px; padding: 4px 18px;
  font-family: "Courier New", Courier, monospace; font-weight: bold; font-size: 58px; letter-spacing: .08em;
  color: #8b1a1a; border: 9px double currentColor; border-radius: 6px; opacity: .92;
  transform: rotate(-9deg); mix-blend-mode: multiply;
}}
</style></head><body>
<p class="name">PAPER TRAIL</p>
<h1>{HEADLINE}</h1>
<div class="paper"><ol>
{rows}
</ol><span class="stamp">CONTRADICTED</span></div>
</body></html>
"""


def find_browser() -> str:
    named = os.environ.get("PAPERTRAIL_BROWSER")
    if named:
        return named
    for path in BROWSERS:
        if Path(path).is_file():
            return path
    for name in BROWSER_NAMES:
        found = shutil.which(name)
        if found:
            return found
    raise SystemExit("No Edge or Chrome found. Set PAPERTRAIL_BROWSER to the browser's path.")


def png_size(path: Path) -> tuple[int, int]:
    """(width, height) from a PNG file's header."""
    head = path.read_bytes()[:24]
    if head[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"{path} is not a PNG file")
    return struct.unpack(">II", head[16:24])


def main() -> int:
    if not FONT.is_file():
        raise SystemExit("The Doto font is missing: run `npm ci` in web/ first.")
    html = page(colours(CSS.read_text(encoding="utf-8")), FONT.as_uri())
    with tempfile.TemporaryDirectory() as tmp:
        source = Path(tmp) / "preview.html"
        source.write_text(html, encoding="utf-8")
        shot = Path(tmp) / "preview.png"
        subprocess.run(
            [find_browser(), "--headless=new", "--disable-gpu", "--hide-scrollbars",
             "--allow-file-access-from-files", "--force-device-scale-factor=1",
             f"--window-size={WIDTH},{HEIGHT}", f"--screenshot={shot}", source.as_uri()],
            check=True, capture_output=True, timeout=120,
        )
        size = png_size(shot)
        if size != (WIDTH, HEIGHT):
            raise SystemExit(f"The screenshot is {size[0]} x {size[1]}, not {WIDTH} x {HEIGHT}.")
        OUT.write_bytes(shot.read_bytes())
    print(f"Wrote {OUT.relative_to(WEB.parent).as_posix()} ({WIDTH} x {HEIGHT})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
