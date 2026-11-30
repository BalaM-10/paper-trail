import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { demoText, ok } from "./demo";

/*
  paper-trail-clarity, layout: the top of the page stays short, so at 1366 x 768 the whole
  printer and the first six printed lines are in view, and on a phone the printer's keys
  start within the first screen and a half. If one of these fails, the header has grown
  again: move the new words into "About this page" below the paper instead.
*/

const STYLES = join(dirname(fileURLToPath(import.meta.url)), "..", "styles");
const paperCss = readFileSync(join(STYLES, "paper.css"), "utf8").replace(/\r\n/g, "\n");

/**
 * The four blocks allowed above the printer: the headline, the Git sentence, the printer
 * sentence, and the line that says it is a working tool (paper-trail-welcome, R1 and R2).
 */
const HEADER_BLOCKS = ["H1", "page-header__tagline", "page-header__why", "page-header__tool"];
/** The header's words today are 418 characters with the GitHub link; a little room, but not another sentence. */
const HEADER_MAX_CHARS = 440;

afterEach(() => vi.restoreAllMocks());

async function open() {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (String(input).includes("/api/")) throw new TypeError("no server");
    return ok(demoText);
  });
  render(<App repoUrl="https://github.com/BalaM-10/paper-trail" />);
  await within(await screen.findByRole("status", { name: "Paper status" })).findByText("Paper intact");
}

const flat = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
const follows = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("the top of the page", () => {
  it("holds four short blocks: the headline, the Git sentence, the printer sentence and the tool line", async () => {
    await open();
    const header = document.querySelector(".page-header")!;
    const blocks = Array.from(header.children);
    expect(blocks.map((b) => (b.tagName === "H1" ? "H1" : HEADER_BLOCKS.find((c) => b.classList.contains(c)) ?? b.outerHTML.slice(0, 60)))).toEqual(HEADER_BLOCKS);
    // no lists, keys or notes tucked inside; the tool line holds its two commands and its link
    for (const block of blocks.slice(0, 3)) expect(block.children.length, flat(block)).toBe(0);
    expect(Array.from(blocks[3].children, (c) => c.tagName)).toEqual(["CODE", "CODE", "A"]);
  });

  it("has a limit on how much text it carries", async () => {
    await open();
    const words = flat(document.querySelector(".page-header")!);
    expect(words.length, words).toBeLessThanOrEqual(HEADER_MAX_CHARS);
  });

  it("puts nothing but the header and the rolls before the printer", async () => {
    await open();
    const stage = document.querySelector(".stage")!;
    const before = Array.from(stage.children).slice(0, 2).map((c) => c.className);
    expect(before).toEqual(["page-header", "stage__side"]);
    const main = stage.querySelector(".stage__main")!;
    expect(main.firstElementChild!.className).toBe("printer-stand"); // the demo has no notice above it
  });
});

describe("the words moved out of the header", () => {
  it("are in 'About this page', below the paper and above the footer", async () => {
    await open();
    const about = screen.getByRole("region", { name: "About this page" });
    expect(flat(about)).toContain("Pick a roll of paper, press PLAY, and watch what the agent did");
    expect(flat(about)).toContain("The witness is a check of the files on disk");
    expect(follows(document.querySelector(".paper-roll")!, about)).toBe(true);
    // the last thing in the main column; the footer (shown only when there is a web address) comes after it
    expect(document.querySelector(".stage__main")!.lastElementChild).toBe(about);
    expect(document.querySelector(".page-header")!.contains(about)).toBe(false);
  });

  it("include the key to the stamps, above the rolls, closed, and out of the header", async () => {
    await open();
    const legend = screen.getByRole("list", { name: "What the stamps mean" });
    expect(document.querySelector(".page-header")!.contains(legend)).toBe(false);
    const side = document.querySelector(".stage__side")!;
    expect(side.contains(legend)).toBe(true);
    expect(follows(legend, side.querySelector(".session-list")!)).toBe(true); // paper-trail-welcome, R6
    expect(legend.closest("details")!.open).toBe(false);
  });
});

describe("where the key to the stamps sits", () => {
  it("above the rolls: in the left column on a wide screen, above the printer on a narrow one", () => {
    expect(paperCss).toMatch(/\.stage__side \{ display: contents; \}/);
    expect(paperCss).toMatch(/"head"\s*"legend"\s*"rolls"\s*"main"\s*"foot"/);
    expect(paperCss).toMatch(/@media \(min-width: 900px\) \{[^@]*"head head"\s*"side main"\s*"foot foot"[^@]*\.stage__side \{\s*grid-area: side;/);
  });
});

/*
  paper-trail-welcome: "This roll is lines N to M of the record." must sit wholly below the
  printer. jsdom has no layout, so the test reads the numbers that place it: the paper
  starts under the printer by .paper-roll's top margin, the slot hangs below the printer by
  .printer__slot's bottom, and the line starts .roll-range's top margin down the paper.
*/
describe("the roll's line range", () => {
  const rules = (css: string, selector: string) =>
    Array.from(css.matchAll(new RegExp(`(?:^|\\n)\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`, "g")), (m) => m[1]);
  const px = (value: string) => {
    const m = /^(-?[\d.]+)(px|rem)$/.exec(value.trim());
    if (!m) throw new Error(`not a length: ${value}`);
    return parseFloat(m[1]) * (m[2] === "rem" ? 16 : 1);
  };
  /** The top margin a selector's rules end up with (the last rule that sets one). */
  const marginTop = (css: string, selector: string) => {
    let top: number | null = null;
    for (const body of rules(css, selector)) {
      const short = /(?:^|;)\s*margin:\s*([^;]+)/.exec(body);
      if (short) top = px(short[1].trim().split(/\s+/)[0]);
      const long = /margin-top:\s*([^;]+)/.exec(body);
      if (long) top = px(long[1]);
    }
    return top;
  };
  const phone = paperCss.slice(paperCss.indexOf("@media (max-width: 640px)"));
  const wide = paperCss.slice(0, paperCss.indexOf("@media (max-width: 640px)"));

  for (const [name, css] of [["at laptop width", wide], ["at phone width", paperCss]] as const) {
    it(`starts below the printer's bottom edge and below the slot, ${name}`, () => {
      const tuckedUnder = -marginTop(css, ".paper-roll")!; // the paper starts this far under the printer
      const slotBody = rules(css, ".printer__slot").join(";");
      const slotHang = -px(Array.from(slotBody.matchAll(/bottom:\s*([^;]+)/g)).pop()![1]);
      const rangeTop = marginTop(css, ".roll-range")!;
      expect(tuckedUnder).toBeGreaterThan(0);
      expect(rangeTop - tuckedUnder, "the line's top is above the printer's bottom edge").toBeGreaterThanOrEqual(3);
      expect(rangeTop - tuckedUnder - slotHang, "the line's top is under the slot").toBeGreaterThanOrEqual(1);
    });
  }

  it("is not moved back up on a phone", () => {
    expect(rules(phone, ".roll-range")).toEqual([]);
    for (const body of rules(phone, ".paper-roll")) expect(body).not.toMatch(/margin(-top)?:\s*-?[\d.]+(px|rem)\s/);
    for (const body of rules(phone, ".printer__slot")) expect(body).not.toMatch(/bottom/);
  });

  it("has room for its letters, and nothing above it on the paper pulls it up", () => {
    const body = rules(paperCss, ".roll-range")[0];
    const font = px(/font-size:\s*([^;]+)/.exec(body)![1]);
    const line = px(/line-height:\s*([^;]+)/.exec(body)![1]);
    const height = px(/(?:^|[;\n/])\s*height:\s*([^;]+)/.exec(body)![1]);
    expect(line).toBeGreaterThanOrEqual(font);
    expect(height).toBeGreaterThanOrEqual(line);
    expect(body).not.toMatch(/border/); // a border would eat into the text's room
    for (const sheet of [".paper-piece__sheet", ".paper-roll--torn .paper-piece--upper .paper-piece__sheet"]) {
      for (const b of rules(paperCss, sheet)) expect(b).not.toMatch(/padding-top:\s*-|margin-top:\s*-/);
    }
  });

  it("is grey dark enough to read on the paper and on its green bars", () => {
    const vars = Object.fromEntries(Array.from(paperCss.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g), (m) => [m[1], m[2]]));
    const lum = (hex: string) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    expect(rules(paperCss, ".roll-range")[0]).toMatch(/color: var\(--range-ink\)/);
    expect(contrast(vars["range-ink"], vars["paper-bg"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(vars["range-ink"], vars.band)).toBeGreaterThanOrEqual(4.5);
  });

  it("stays at the top of the paper when it is torn, on the piece under the printer", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Skip to end" }));
    fireEvent.click(screen.getByRole("button", { name: "Tamper with the paper" }));
    await within(screen.getByRole("status", { name: "Paper status" })).findByText(/Paper torn at line/);
    expect(document.querySelector(".paper-roll--torn")).not.toBeNull();
    const upper = document.querySelector(".paper-piece--upper .paper-piece__sheet")!;
    const range = upper.querySelector(".roll-range")!;
    expect(range.textContent).toMatch(/^This roll is lines \d+ to \d+ of the record\.$/);
    expect(range.compareDocumentPosition(upper.querySelector(".print-lines")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelectorAll(".roll-range")).toHaveLength(1); // said once per roll
  });
});

describe("rolls on a phone", () => {
  it("are one line of title with the stamp beside it, so the keys come into view sooner", () => {
    const phone = paperCss.slice(paperCss.indexOf("@media (max-width: 640px)"));
    expect(phone).toMatch(/\.spool__title \{[^}]*-webkit-line-clamp: 1;[^}]*line-clamp: 1;/);
    expect(phone).toMatch(/\.spool \{[^}]*min-height: 2\.75rem;/); // still a full-size touch target
  });
});
