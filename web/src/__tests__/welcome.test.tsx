import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { LEGEND } from "../components/StampLegend";
import { rollRangeText, sessionLetter, sessionNames, splitRolls } from "../lib/rolls";
import { DEFAULT_SITE_URL, PAGE_DESCRIPTION, PAGE_TITLE, fillIndexHtml, siteUrl } from "../lib/siteMeta";
import { demoEntries, demoText, ok } from "./demo";

/* paper-trail-welcome: what three new visitors found. */

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = join(HERE, "..", "..");
const paperCss = readFileSync(join(WEB, "src", "styles", "paper.css"), "utf8").replace(/\r\n/g, "\n");
const stampsCss = readFileSync(join(WEB, "src", "styles", "stamps.css"), "utf8").replace(/\r\n/g, "\n");
const indexHtml = readFileSync(join(WEB, "index.html"), "utf8");
const REPO = "https://github.com/BalaM-10/paper-trail";
const INSTALL = "A working tool for Kiro. Install: pip install . then python -m papertrail init your-project";
const PROMISES = /tamper-proof|guarantee|\bfirst\b|\bonly\b/i;

function serve(text = demoText) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (String(input).includes("/api/")) throw new TypeError("no server");
    return ok(text);
  });
}

function reduceMotion(reduce: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: reduce && query.includes("prefers-reduced-motion: reduce"),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }),
  });
}

async function open(repoUrl?: string) {
  render(repoUrl === undefined ? <App /> : <App repoUrl={repoUrl} />);
  await screen.findByRole("button", { name: /Cleared the build cache/ });
  await within(screen.getByRole("status", { name: "Paper status" })).findByText("Paper intact");
}

const flat = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const display = () => document.querySelector(".lcd__state")!.textContent;
const clerk = () => screen.getByRole("complementary", { name: "Ghost clerk" });
/** The block of CSS for a selector, as written (first match). */
const block = (css: string, selector: string) => {
  const found = new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{`).exec(css);
  if (!found) return "";
  return css.slice(found.index, css.indexOf("}", found.index));
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

// ---------------------------------------------------------------------------
// R1 - Say it is a real tool
// ---------------------------------------------------------------------------

describe("the line that says it is a working tool", () => {
  it("sits directly under the header text, with a View on GitHub link", async () => {
    serve();
    await open(REPO);
    const tool = document.querySelector(".page-header__tool")!;
    expect(document.querySelector(".page-header__why")!.nextElementSibling).toBe(tool);
    expect(document.querySelector(".page-header")!.lastElementChild).toBe(tool);
    expect(flat(tool)).toBe(`${INSTALL} View on GitHub`);
    expect(within(tool as HTMLElement).getByRole("link", { name: "View on GitHub" })).toHaveAttribute("href", REPO);
  });

  it("keeps the GitHub link at the bottom of the page too", async () => {
    serve();
    await open(REPO);
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: "View on GitHub" })).toHaveAttribute("href", REPO);
  });

  it("hides the link when no repository address is set, and keeps the install words", async () => {
    serve();
    await open("#");
    expect(flat(document.querySelector(".page-header__tool"))).toBe(INSTALL);
    expect(screen.queryByRole("link", { name: "View on GitHub" })).toBeNull();
  });

  it("is compact: small, one line on a wide screen", () => {
    const css = block(paperCss, ".page-header__tool");
    expect(parseFloat(/font-size:\s*([\d.]+)rem/.exec(css)![1])).toBeLessThanOrEqual(0.8);
    expect(css).not.toMatch(/max-width/); // it runs under the clerk's bubble, not beside it
  });
});

// ---------------------------------------------------------------------------
// R2 - Header order and room
// ---------------------------------------------------------------------------

describe("the header", () => {
  it("reads: the headline, the Git sentence, the line-printer sentence", async () => {
    serve();
    await open();
    const header = document.querySelector(".page-header")!;
    const [h1, git, printer] = Array.from(header.children);
    expect(h1.tagName).toBe("H1");
    expect(flat(h1)).toBe("Did the agent do what it said?");
    expect(flat(git)).toMatch(/^Git records what changed\./);
    expect(flat(printer)).toMatch(/^Security teams once sent audit logs to a line printer/);
  });

  it("has a little room above it, and tighter line spacing so it is no taller", () => {
    const top = /\.app \{[^}]*padding:\s*([\d.]+)rem/.exec(paperCss)!;
    expect(parseFloat(top[1])).toBeGreaterThan(0.6); // it was 0.6rem
    expect(block(paperCss, ".page-header__lede")).toMatch(/line-height:\s*1\.25/); // it was 1.35
    expect(block(paperCss, ".page-header h1")).toMatch(/line-height:\s*1\.1;/); // it was 1.15
    expect(paperCss).not.toMatch(/\.product-name \{/); // the name is on the printer's lid
  });
});

// ---------------------------------------------------------------------------
// R3 - A printout that starts mid-record
// ---------------------------------------------------------------------------

describe("the line range at the top of a roll", () => {
  it("names the roll's real first and last line numbers", () => {
    expect(rollRangeText([{ seq: 9 }, { seq: 12 }, { seq: 14 }])).toBe("This roll is lines 9 to 14 of the record.");
    expect(rollRangeText([{ seq: 3 }])).toBe("This roll is lines 3 to 3 of the record.");
    expect(rollRangeText([])).toBeNull();
  });

  it("is printed before the roll's first line, small, grey and without a number", async () => {
    serve();
    await open();
    const roll = splitRolls(demoEntries).find((r) => r.overallVerdict === "CONTRADICTED")!;
    const seqs = roll.entries.map((e) => e.seq);
    const range = document.querySelector(".paper-roll .roll-range")!;
    expect(flat(range)).toBe(`This roll is lines ${Math.min(...seqs)} to ${Math.max(...seqs)} of the record.`);
    expect(range.compareDocumentPosition(document.querySelector(".print-lines")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(range.closest(".print-line")).toBeNull(); // not a line of the record
    expect(block(paperCss, ".roll-range")).toMatch(/color: var\(--range-ink\)/);
    expect(parseFloat(/font-size:\s*([\d.]+)rem/.exec(block(paperCss, ".roll-range"))![1])).toBeLessThan(0.95);
  });

  it("does not change the line numbers, and follows the roll that is picked", async () => {
    serve();
    await open();
    const numbers = () => Array.from(document.querySelectorAll(".print-line__no[aria-label]"), (b) => b.textContent);
    const roll = splitRolls(demoEntries).find((r) => r.title.startsWith("Read main.py"))!;
    fireEvent.click(screen.getByRole("button", { name: /Read main\.py/ }));
    expect(numbers()).toEqual([]); // nothing printed yet
    fireEvent.click(screen.getByRole("button", { name: "Skip to end" }));
    expect(numbers()).toEqual(roll.entries.map((e) => String(e.seq)));
    expect(flat(document.querySelector(".roll-range"))).toBe(rollRangeText(roll.entries));
  });
});

// ---------------------------------------------------------------------------
// R4 - Roll cards
// ---------------------------------------------------------------------------

describe("roll cards", () => {
  it("letter the sessions in the order they appear in the record", () => {
    expect([0, 1, 25, 26, 27, 51, 52].map(sessionLetter)).toEqual(["A", "B", "Z", "AA", "AB", "AZ", "BA"]);
    const names = sessionNames([{ sessionId: "x" }, { sessionId: "y" }, { sessionId: "x" }, { sessionId: "z" }]);
    expect([...names.entries()]).toEqual([["x", "Session A"], ["y", "Session B"], ["z", "Session C"]]);
  });

  it("show Session A, B and so on with the turn and the date, never the shortened id", async () => {
    serve();
    await open();
    const metas = Array.from(document.querySelectorAll(".spool__meta"), flat);
    const rolls = splitRolls(demoEntries);
    const letters = sessionNames(rolls);
    expect(metas).toEqual(
      rolls.map((r) => [letters.get(r.sessionId), r.count > 1 ? `turn ${r.number} of ${r.count}` : null, r.date].filter(Boolean).join(" \u00b7 ")),
    );
    expect(metas[0]).toMatch(/^Session A \u00b7 /);
    expect(document.querySelector(".session-list")!.textContent).not.toMatch(/demo-ses/);
  });

  it("draw the card's stamp sharp and dark, and leave the paper's stamps as they were", () => {
    const card = block(paperCss, ".spool .stamp");
    expect(card).toMatch(/filter: none/);
    expect(card).toMatch(/mix-blend-mode: normal/);
    expect(card).toMatch(/opacity: 1/);
    expect(card).toMatch(/--tilt: 0deg/);
    const lum = (hex: string) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    for (const kind of ["supported", "contradicted", "unverified", "no-statement"]) {
      const card = /color:\s*(#[0-9a-f]{6})/i.exec(block(paperCss, `.spool .stamp--${kind}`))![1];
      const paper = /color:\s*(#[0-9a-f]{6})/i.exec(block(stampsCss, `.stamp--${kind}`))![1];
      expect(contrast(card, "#f8f6ef"), kind).toBeGreaterThanOrEqual(7);
      expect(contrast(card, "#f8f6ef"), kind).toBeGreaterThan(contrast(paper, "#f8f6ef"));
    }
    // the paper's stamps keep their ink and their rough edge
    expect(block(stampsCss, ".stamp")).toMatch(/filter: url\(#rough-ink\)/);
    expect(block(stampsCss, ".stamp")).toMatch(/mix-blend-mode: multiply/);
  });
});

// ---------------------------------------------------------------------------
// R5 - Picking a roll
// ---------------------------------------------------------------------------

describe("a roll the visitor picks", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));

  it("starts printing by itself after the same short pause", async () => {
    serve();
    await open();
    fireEvent.click(screen.getByRole("button", { name: /Read main\.py/ }));
    expect(clerk()).toHaveTextContent("This roll starts by itself in a moment, or press PLAY.");
    await wait(1000);
    expect(display()).toBe("Ready");
    await wait(700);
    expect(display()).toBe("Printing");
    expect(screen.getByRole("button", { name: "Normal" })).toHaveAttribute("aria-pressed", "true");
  });

  it("starts again for each different roll picked", async () => {
    serve();
    await open();
    fireEvent.click(screen.getByRole("button", { name: /Read main\.py/ }));
    await wait(1700);
    expect(display()).toBe("Printing");
    fireEvent.click(screen.getByRole("button", { name: /Cleared the build cache/ }));
    expect(display()).toBe("Ready");
    await wait(1700);
    expect(display()).toBe("Printing");
  });

  it("does not start when the visitor presses a key or clicks before the pause is over", async () => {
    serve();
    await open();
    fireEvent.click(screen.getByRole("button", { name: /Read main\.py/ }));
    await wait(300);
    fireEvent.keyDown(document.body, { key: "x" });
    await wait(3000);
    expect(display()).toBe("Ready");
  });

  it("does not start when the visitor prefers reduced motion", async () => {
    reduceMotion(true);
    serve();
    await open();
    fireEvent.click(screen.getByRole("button", { name: /Read main\.py/ }));
    await wait(3000);
    expect(display()).toBe("Ready");
    expect(clerk()).not.toHaveTextContent("starts by itself");
  });

  it("does not start in LIVE mode", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input) === "/api/ledger") return ok(JSON.stringify(demoEntries));
      throw new TypeError("unexpected " + String(input));
    });
    render(<App />);
    await screen.findByText("LIVE");
    fireEvent.click(await screen.findByRole("button", { name: /Read main\.py/ }));
    await wait(3000);
    expect(clerk()).not.toHaveTextContent("starts by itself");
    expect(display()).not.toBe("Printing");
  });

  it("does not take over from the tour, which keeps control of its own steps", async () => {
    serve();
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Tour" }));
    expect(screen.getByRole("group", { name: "Tour" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Read main\.py/ }));
    await wait(3000);
    expect(display()).not.toBe("Printing");
    expect(clerk()).not.toHaveTextContent("starts by itself");
  });
});

// ---------------------------------------------------------------------------
// R6 - Stamp legend
// ---------------------------------------------------------------------------

describe("What the stamps mean", () => {
  it("is a small closed line with an arrow above the list of rolls", async () => {
    serve();
    await open();
    const details = document.querySelector("details.stamp-legend") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    const summary = details.querySelector("summary")!;
    expect(flat(summary)).toBe("What the stamps mean");
    expect(paperCss).toMatch(/\.stamp-legend__toggle::before \{ content: "\\25B8"/);
    expect(paperCss).toMatch(/\.stamp-legend\[open\] > \.stamp-legend__toggle::before \{ content: "\\25BE"/);
    expect(details.compareDocumentPosition(document.querySelector(".session-list ul")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(summary);
    details.open = true; // jsdom does not toggle details on click
    expect(screen.getByRole("list", { name: "What the stamps mean" })).toBeVisible();
  });

  it("lays out every row the same way: the stamp on the left, the words on the right", async () => {
    serve();
    await open();
    const rows = Array.from(document.querySelectorAll(".stamp-legend__item"));
    expect(rows).toHaveLength(LEGEND.length);
    for (const [i, row] of rows.entries()) {
      const [left, right] = Array.from(row.children);
      expect(left.className).toBe("stamp-legend__stamp");
      expect(left.querySelector(".stamp")).not.toBeNull();
      expect(right.className).toBe("stamp-legend__meaning");
      expect(flat(right)).toBe(LEGEND[i][1]);
    }
    expect(block(paperCss, ".stamp-legend__item")).toMatch(/display: grid;\s*grid-template-columns: 8\.5rem minmax\(0, 1fr\)/);
  });
});

// ---------------------------------------------------------------------------
// R7 - Link previews and readers without scripts
// ---------------------------------------------------------------------------

describe("link previews", () => {
  const tag = (html: string, attr: "name" | "property", key: string) =>
    new RegExp(`<meta ${attr}="${key.replace(/[:.]/g, "\\$&")}" content="([^"]*)"`).exec(html)?.[1];

  it("have the title, the description, Open Graph and Twitter card tags", () => {
    expect(indexHtml).toContain(`<title>${PAGE_TITLE}</title>`);
    expect(tag(indexHtml, "name", "description")).toBe(PAGE_DESCRIPTION.replace(/'/g, "'"));
    for (const key of ["og:title", "og:description", "og:url", "og:image", "og:type"]) expect(tag(indexHtml, "property", key), key).toBeTruthy();
    for (const key of ["twitter:card", "twitter:title", "twitter:description", "twitter:image"]) expect(tag(indexHtml, "name", key), key).toBeTruthy();
    expect(tag(indexHtml, "property", "og:title")).toBe("Paper Trail: Did the agent do what it said?");
    expect(tag(indexHtml, "name", "twitter:title")).toBe("Paper Trail: Did the agent do what it said?");
    expect(tag(indexHtml, "property", "og:description")).toBe(PAGE_DESCRIPTION);
    expect(tag(indexHtml, "name", "twitter:description")).toBe(PAGE_DESCRIPTION);
    expect(tag(indexHtml, "name", "twitter:card")).toBe("summary_large_image");
    expect(tag(indexHtml, "property", "og:image:width")).toBe("1200");
    expect(tag(indexHtml, "property", "og:image:height")).toBe("630");
  });

  it("use absolute addresses built from the Pages address at build time", () => {
    const built = fillIndexHtml(indexHtml, { siteUrl: "https://balam-10.github.io/paper-trail", repoUrl: REPO });
    expect(built).not.toContain("%SITE_URL%");
    expect(tag(built, "property", "og:url")).toBe("https://balam-10.github.io/paper-trail/");
    expect(tag(built, "property", "og:image")).toBe("https://balam-10.github.io/paper-trail/preview.png");
    expect(tag(built, "name", "twitter:image")).toBe("https://balam-10.github.io/paper-trail/preview.png");
    // without the setting the build still writes absolute addresses: the published site's
    expect(tag(fillIndexHtml(indexHtml, {}), "property", "og:image")).toBe(`${DEFAULT_SITE_URL}preview.png`);
    // the build fills them in before Vite reads the page's links
    const config = readFileSync(join(WEB, "vite.config.ts"), "utf8");
    expect(config).toMatch(/transformIndexHtml: \{\s*order: "pre",[\s\S]*fillIndexHtml\(html, \{ siteUrl: process\.env\.VITE_SITE_URL/);
    expect(siteUrl("not a url")).toBe(DEFAULT_SITE_URL);
    expect(siteUrl("https://example.org/x/")).toBe("https://example.org/x/");
  });

  it("show a 1200 by 630 picture drawn by a script from the page's own look", () => {
    const png = readFileSync(join(WEB, "public", "preview.png"));
    expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    const script = readFileSync(join(WEB, "scripts", "make_preview.py"), "utf8");
    expect(script).toContain('HEADLINE = "Did the agent do what it said?"');
    expect(script).toContain("CONTRADICTED");
    expect(script).toContain('CSS = WEB / "src" / "styles" / "paper.css"'); // the colours are the page's
    expect(script).toMatch(/c\["band"\]/); // green-bar paper
  });
});

describe("readers without scripts", () => {
  const noscript = () => /<noscript>([\s\S]*?)<\/noscript>/.exec(fillIndexHtml(indexHtml, { repoUrl: REPO }))![1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it("get the headline, the two sentences, the install line and the GitHub link", () => {
    expect(noscript()).toContain("Did the agent do what it said?");
    expect(noscript()).toContain("Git records what changed. Paper Trail records what the agent claimed, what actually happened, and whether the two agree.");
    expect(noscript()).toContain("Security teams once sent audit logs to a line printer, because a printed page cannot be quietly edited.");
    expect(noscript()).toContain(INSTALL);
    expect(fillIndexHtml(indexHtml, { repoUrl: REPO })).toMatch(/<noscript>[\s\S]*<a href="https:\/\/github\.com\/BalaM-10\/paper-trail">View on GitHub<\/a>[\s\S]*<\/noscript>/);
  });

  it("get no broken link when the repository address is not set", () => {
    const built = fillIndexHtml(indexHtml, { repoUrl: "#" });
    expect(built).not.toContain("%REPO_LINK%");
    expect(/<noscript>([\s\S]*?)<\/noscript>/.exec(built)![1]).not.toContain("<a ");
  });
});

// ---------------------------------------------------------------------------
// The words
// ---------------------------------------------------------------------------

describe("the new words", () => {
  it("make no promises", async () => {
    serve();
    await open(REPO);
    fireEvent.click(screen.getByRole("button", { name: /Read main\.py/ }));
    for (const text of [
      flat(document.querySelector(".page-header__tool")),
      flat(document.querySelector(".roll-range")),
      flat(clerk()),
      ...Array.from(document.querySelectorAll(".spool__meta"), flat),
      /<noscript>([\s\S]*?)<\/noscript>/.exec(indexHtml)![1],
      PAGE_DESCRIPTION,
    ]) {
      expect(text).not.toMatch(PROMISES);
    }
  });
});
