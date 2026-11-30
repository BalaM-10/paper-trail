import { render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { demoText, ok } from "./demo";

/*
  A printer key that is on (EXCEPTIONS ONLY, SOUND, TOUR, SLOW, NORMAL, FAST) must stay
  readable under the mouse and with the keyboard on it. jsdom has no :hover, so this test
  runs its own small cascade over paper.css: each pseudo-class becomes an attribute the
  test can set, each rule is matched with Element.matches, and the winner is the most
  specific rule, then the last one. Every colour of the winning background (each stop of a
  gradient) is checked against the label's colour.
*/

const STYLES = join(dirname(fileURLToPath(import.meta.url)), "..", "styles");
const PAPER_CSS = readFileSync(join(STYLES, "paper.css"), "utf8").replace(/\r\n/g, "\n");

type Rule = { selectors: string[]; decls: Map<string, string>; order: number };
type State = { on: boolean; hover: boolean; focus: boolean };

/** Every style rule, at any depth of @media (not print), in source order. */
function parseRules(css: string): Rule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: Rule[] = [];
  const walk = (start: number, end: number) => {
    let i = start;
    while (i < end) {
      const open = text.indexOf("{", i);
      if (open < 0 || open >= end) return;
      const header = text.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < end && depth > 0) {
        if (text[j] === "{") depth++;
        else if (text[j] === "}") depth--;
        j++;
      }
      const body = text.slice(open + 1, j - 1);
      if (header.startsWith("@media")) {
        if (!/\bprint\b/.test(header)) walk(open + 1, j - 1);
      } else if (!header.startsWith("@")) {
        const decls = new Map<string, string>();
        for (const part of body.split(";")) {
          const at = part.indexOf(":");
          if (at > 0) decls.set(part.slice(0, at).trim(), part.slice(at + 1).trim());
        }
        rules.push({ selectors: header.split(",").map((s) => s.trim()), decls, order: rules.length });
      }
      i = j;
    }
  };
  walk(0, text.length);
  return rules;
}

/** The selector with :hover, :focus-visible, :focus and :active as attributes the test sets. */
function testable(selector: string): string | null {
  if (selector.includes("::")) return null; // a pseudo-element is not the key itself
  return selector
    .replace(/:hover/g, "[data-t-hover]")
    .replace(/:focus-visible|:focus/g, "[data-t-focus]")
    .replace(/:active/g, "[data-t-active]");
}

function specificity(selector: string): number {
  const ids = (selector.match(/#[\w-]+/g) ?? []).length;
  const classes =
    (selector.match(/\.[\w-]+/g) ?? []).length +
    (selector.match(/\[[^\]]+\]/g) ?? []).length +
    (selector.match(/:(?!not\()[\w-]+/g) ?? []).length;
  const types = (selector.replace(/\[[^\]]+\]/g, "").match(/(^|[\s>+~(])[a-z][\w-]*/g) ?? []).length;
  return ids * 10000 + classes * 100 + types;
}

/** The value a property ends up with on the element, or undefined. */
function cascade(rules: Rule[], el: Element, property: string): string | undefined {
  let best: { spec: number; order: number; value: string } | undefined;
  for (const rule of rules) {
    const value = rule.decls.get(property);
    if (value === undefined) continue;
    for (const selector of rule.selectors) {
      const sel = testable(selector);
      if (sel === null) continue;
      let hit = false;
      try {
        hit = el.matches(sel);
      } catch {
        hit = false;
      }
      if (!hit) continue;
      const spec = specificity(sel);
      if (!best || spec > best.spec || (spec === best.spec && rule.order >= best.order)) best = { spec, order: rule.order, value };
    }
  }
  return best?.value;
}

function variables(rules: Rule[]): Map<string, string> {
  const vars = new Map<string, string>();
  for (const rule of rules) if (rule.selectors.includes(":root")) for (const [k, v] of rule.decls) if (k.startsWith("--")) vars.set(k, v);
  return vars;
}

/** The six-digit colours a value paints with: var() resolved, #abc widened, every gradient stop. */
function colours(value: string, vars: Map<string, string>): string[] {
  let v = value;
  for (let n = 0; n < 5 && v.includes("var("); n++) v = v.replace(/var\((--[\w-]+)\)/g, (_, name) => vars.get(name) ?? "");
  return (v.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) ?? []).map((c) =>
    c.length === 4 ? `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}` : c,
  );
}

function luminance(hex: string): number {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The key as it would be in a state: a copy, so the page's own key is never changed. */
function inState(key: HTMLElement, state: State): HTMLElement {
  const copy = key.cloneNode(true) as HTMLElement;
  copy.removeAttribute("disabled"); // a disabled key is faded and answers no mouse
  if (key.hasAttribute("aria-pressed")) copy.setAttribute("aria-pressed", String(state.on));
  if (state.hover) copy.setAttribute("data-t-hover", "");
  if (state.focus) copy.setAttribute("data-t-focus", "");
  key.parentElement!.appendChild(copy);
  return copy;
}

/** What the label is drawn in and on, in a state. */
function look(css: string, key: HTMLElement, state: State) {
  const rules = parseRules(css);
  const vars = variables(rules);
  const el = inState(key, state);
  try {
    const ink = colours(cascade(rules, el, "color") ?? "", vars);
    const ground = colours(cascade(rules, el, "background") ?? cascade(rules, el, "background-color") ?? "", vars);
    return { ink, ground };
  } finally {
    el.remove();
  }
}

function worstContrast(css: string, key: HTMLElement, state: State): number {
  const { ink, ground } = look(css, key, state);
  expect(ink, "the label has a colour").toHaveLength(1);
  expect(ground.length, "the key has a background").toBeGreaterThan(0);
  return Math.min(...ground.map((g) => contrast(ink[0], g)));
}

const STATES: [string, State][] = [
  ["off", { on: false, hover: false, focus: false }],
  ["off and hovered", { on: false, hover: true, focus: false }],
  ["off and focused", { on: false, hover: false, focus: true }],
  ["on", { on: true, hover: false, focus: false }],
  ["on and hovered", { on: true, hover: true, focus: false }],
  ["on and focused", { on: true, hover: false, focus: true }],
  ["on, hovered and focused", { on: true, hover: true, focus: true }],
];

afterEach(() => vi.restoreAllMocks());

async function keys(): Promise<HTMLElement[]> {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    if (String(input).includes("/api/")) throw new TypeError("no server");
    return ok(demoText);
  });
  render(<App />);
  await within(await screen.findByRole("status", { name: "Paper status" })).findByText("Paper intact");
  return Array.from(document.querySelectorAll<HTMLElement>(".printer .key"));
}

const nameOf = (key: HTMLElement) => key.getAttribute("aria-label") ?? key.textContent!.trim();

describe("printer keys", () => {
  it("include every key that has an on state", async () => {
    const onKeys = (await keys()).filter((k) => k.hasAttribute("aria-pressed")).map(nameOf);
    for (const name of ["Slow", "Normal", "Fast", "Exceptions only", "Tour"]) {
      expect(onKeys.some((k) => k.toLowerCase().includes(name.toLowerCase())), name).toBe(true);
    }
    expect(onKeys.some((k) => /sound/i.test(k)), "SOUND").toBe(true);
  });

  it("have a readable label, 4.5:1 or more, off and on, hovered and focused", async () => {
    const all = await keys();
    expect(all.length).toBeGreaterThan(8);
    for (const key of all) {
      for (const [label, state] of STATES) {
        if (state.on && !key.hasAttribute("aria-pressed")) continue; // no on state
        expect(worstContrast(PAPER_CSS, key, state), `${nameOf(key)}, ${label}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keep the dark pressed background while on, under the mouse and with focus", async () => {
    const rules = parseRules(PAPER_CSS);
    const vars = variables(rules);
    const light = colours("linear-gradient(#f0ebdc, var(--key-face))", vars).concat(colours("linear-gradient(#f8f4e8, #e8e2d1)", vars));
    for (const key of (await keys()).filter((k) => k.hasAttribute("aria-pressed"))) {
      for (const [label, state] of STATES.filter(([, s]) => s.on)) {
        const { ground } = look(PAPER_CSS, key, state);
        for (const g of ground) {
          expect(light, `${nameOf(key)}, ${label}: the light key face`).not.toContain(g.toLowerCase());
          expect(luminance(g), `${nameOf(key)}, ${label}: ${g} is not dark`).toBeLessThan(0.1);
        }
      }
    }
  });

  it("no rule for a pressed key under the mouse or with focus gives it the light key face", () => {
    const rules = parseRules(PAPER_CSS);
    const vars = variables(rules);
    const pressedRules = rules.filter((r) =>
      r.selectors.some((s) => s.includes('[aria-pressed="true"]') && /:hover|:focus/.test(s) && s.includes(".key")),
    );
    expect(pressedRules.length).toBeGreaterThan(0);
    for (const rule of pressedRules) {
      const bg = rule.decls.get("background") ?? rule.decls.get("background-color");
      expect(bg, rule.selectors.join(", ")).toBeDefined();
      for (const g of colours(bg!, vars)) expect(luminance(g), `${rule.selectors.join(", ")}: ${g}`).toBeLessThan(0.1);
    }
  });

  it("would catch the old fault: a pressed key under the mouse with the plain hover face", async () => {
    // The rules as they were: the pressed state set pale words, the hover rule won the background.
    const broken = PAPER_CSS.replace(/\.key\[aria-pressed="true"\]:hover:not\(:disabled\) \{[^}]*\}/, "")
      .replace('.key[aria-pressed="true"],\n.key[aria-pressed="true"]:focus-visible {', '.key[aria-pressed="true"] {');
    expect(broken).not.toBe(PAPER_CSS);
    const key = (await keys()).find((k) => nameOf(k) === "Normal")!;
    expect(worstContrast(broken, key, { on: true, hover: true, focus: false })).toBeLessThan(4.5);
    expect(worstContrast(PAPER_CSS, key, { on: true, hover: true, focus: false })).toBeGreaterThanOrEqual(4.5);
  });
});
