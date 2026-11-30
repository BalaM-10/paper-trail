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

/** The four blocks allowed above the printer: name, Git sentence, headline, printer sentence. */
const HEADER_BLOCKS = ["product-name", "page-header__tagline", "H1", "page-header__why"];
/** The header's words today are 321 characters; a little room, but not another sentence. */
const HEADER_MAX_CHARS = 340;

afterEach(() => vi.restoreAllMocks());

async function open() {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (String(input).includes("/api/")) throw new TypeError("no server");
    return ok(demoText);
  });
  render(<App />);
  await within(await screen.findByRole("status", { name: "Paper status" })).findByText("Paper intact");
}

const flat = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
const follows = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("the top of the page", () => {
  it("holds only four short blocks: the name, the Git sentence, the headline and the printer sentence", async () => {
    await open();
    const header = document.querySelector(".page-header")!;
    const blocks = Array.from(header.children);
    expect(blocks.map((b) => (b.tagName === "H1" ? "H1" : HEADER_BLOCKS.find((c) => b.classList.contains(c)) ?? b.outerHTML.slice(0, 60)))).toEqual(HEADER_BLOCKS);
    for (const block of blocks) expect(block.children.length, flat(block)).toBe(0); // no lists, keys or notes tucked inside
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

  it("include the key to the stamps, under the rolls and out of the header", async () => {
    await open();
    const legend = screen.getByRole("list", { name: "What the stamps mean" });
    expect(document.querySelector(".page-header")!.contains(legend)).toBe(false);
    const side = document.querySelector(".stage__side")!;
    expect(side.contains(legend)).toBe(true);
    expect(follows(side.querySelector(".session-list")!, legend)).toBe(true);
  });
});

describe("where the key to the stamps sits", () => {
  it("under the rolls in the left column on a wide screen, below the paper on a narrow one", () => {
    expect(paperCss).toMatch(/\.stage__side \{ display: contents; \}/);
    expect(paperCss).toMatch(/"head"\s*"rolls"\s*"main"\s*"legend"\s*"foot"/);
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
