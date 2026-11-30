import { render, screen, within } from "@testing-library/react";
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

describe("rolls on a phone", () => {
  it("are one line of title with the stamp beside it, so the keys come into view sooner", () => {
    const phone = paperCss.slice(paperCss.indexOf("@media (max-width: 640px)"));
    expect(phone).toMatch(/\.spool__title \{[^}]*-webkit-line-clamp: 1;[^}]*line-clamp: 1;/);
    expect(phone).toMatch(/\.spool \{[^}]*min-height: 2\.75rem;/); // still a full-size touch target
  });
});
