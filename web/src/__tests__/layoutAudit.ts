/*
  A small width audit for the page at a given screen width.

  jsdom has no layout, so it cannot say how wide anything is. This module does the next
  best thing: it reads the real style sheets, works out which rules apply to each element
  of the rendered page at that width (media queries included), and computes the SMALLEST
  width each element can be given: fixed minimum widths, text that cannot wrap, buttons that
  cannot shrink, a row of flex items that does not wrap. An element is too wide when that
  smallest width does not fit in the screen minus the padding, border and margin of the
  boxes around it. A box that clips its content (overflow hidden, clip, auto, scroll) holds
  back everything inside it.

  It is a model, not a browser: it is checked against a real one (see phoneWidth.test.tsx,
  where the same audit must also notice width problems made on purpose). It treats a
  character as 0.6 em wide, as in the page's monospace fonts.
*/

type Decls = Record<string, string>;
type Rule = { selector: string; spec: number; order: number; decls: Decls };

export type Offender = { path: string; needs: number; room: number };

const BLOCK_TAGS = new Set([
  "html", "body", "div", "p", "section", "ul", "ol", "li", "nav", "header", "main", "aside", "footer",
  "h1", "h2", "h3", "h4", "h5", "h6", "form", "pre", "dl", "dd", "dt", "figure", "details", "summary",
]);
const ATOMIC_TAGS = new Set(["button", "input", "select", "textarea"]);
const NEVER_SHOWN = new Set(["head", "script", "style", "template", "noscript", "link", "meta", "title"]);
const INHERITED = ["font-size", "white-space", "overflow-wrap", "word-break", "letter-spacing"];
const CHAR = 0.6; // em per character, for the monospace fonts the page uses

/* ---- reading the style sheets -------------------------------------------- */

function stripComments(css: string): string {
  // @import, @charset and @namespace are statements that end at ";" and carry no rules
  return css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@(import|charset|namespace)\b[^;{]*;/g, "");
}

function matchBrace(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return i;
  }
  return text.length - 1;
}

function mediaApplies(query: string, width: number): boolean {
  return query.split(",").some((alternative) =>
    alternative
      .split(/\band\b/)
      .map((part) => part.trim())
      .every((part) => {
        if (part === "screen" || part === "all") return true;
        const m = part.match(/^\(\s*(min|max)-width\s*:\s*([\d.]+)px\s*\)$/);
        if (!m) return false; // print, reduced motion and the like: not about width
        return m[1] === "min" ? width >= Number(m[2]) : width <= Number(m[2]);
      }),
  );
}

function splitTop(text: string, separator: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === separator && depth === 0) {
      out.push(text.slice(start, i));
      start = i + 1;
    }
  }
  out.push(text.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}

function specificity(selector: string): number {
  const ids = (selector.match(/#[\w-]+/g) ?? []).length;
  const classes = (selector.match(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+/g) ?? []).length;
  const types = (selector.replace(/\[[^\]]*\]|[.#:][\w-]+(\([^)]*\))?/g, " ").match(/(^|[\s>+~])[a-z][\w-]*/gi) ?? []).length;
  return ids * 10000 + classes * 100 + types;
}

function sides(values: string[]): [string, string, string, string] {
  const [a, b = a, c = a, d = b] = values;
  return [a, b, c, d]; // top, right, bottom, left
}

function expand(decls: Decls): Decls {
  const out: Decls = {};
  for (const [prop, value] of Object.entries(decls)) {
    const v = value.replace(/\s*!important\s*$/, "").trim();
    const parts = splitTop(v.replace(/\s+/g, " "), " ");
    if (prop === "padding" || prop === "margin") {
      const [t, r, b, l] = sides(parts);
      Object.assign(out, { [`${prop}-top`]: t, [`${prop}-right`]: r, [`${prop}-bottom`]: b, [`${prop}-left`]: l });
    } else if (prop === "padding-inline" || prop === "margin-inline") {
      const base = prop.replace("-inline", "");
      const [s, e = s] = parts;
      Object.assign(out, { [`${base}-left`]: s, [`${base}-right`]: e });
    } else if (prop === "border-width") {
      const [t, r, b, l] = sides(parts);
      Object.assign(out, { "border-top-width": t, "border-right-width": r, "border-bottom-width": b, "border-left-width": l });
    } else if (prop === "border" || /^border-(top|right|bottom|left)$/.test(prop)) {
      const width = parts.find((p) => /^[\d.]+(px|rem|em)$/.test(p)) ?? (parts.includes("none") ? "0" : "3px");
      const names = prop === "border" ? ["top", "right", "bottom", "left"] : [prop.slice(7)];
      for (const side of names) out[`border-${side}-width`] = width;
    } else if (prop === "flex") {
      if (v === "none") Object.assign(out, { "flex-grow": "0", "flex-shrink": "0", "flex-basis": "auto" });
      else if (v === "auto") Object.assign(out, { "flex-grow": "1", "flex-shrink": "1", "flex-basis": "auto" });
      else {
        const [grow, second, third] = parts;
        out["flex-grow"] = grow;
        if (second !== undefined && /^[\d.]+$/.test(second)) {
          out["flex-shrink"] = second;
          out["flex-basis"] = third ?? "0";
        } else {
          out["flex-shrink"] = "1";
          out["flex-basis"] = second ?? "0";
        }
      }
    } else if (prop === "gap") {
      out["row-gap"] = parts[0];
      out["column-gap"] = parts[1] ?? parts[0];
    } else if (prop === "overflow") {
      out["overflow-x"] = parts[0];
    } else {
      out[prop] = v;
    }
  }
  return out;
}

function parseDeclarations(body: string): Decls {
  const decls: Decls = {};
  for (const piece of splitTop(body, ";")) {
    const colon = piece.indexOf(":");
    if (colon > 0) decls[piece.slice(0, colon).trim().toLowerCase()] = piece.slice(colon + 1).trim();
  }
  return expand(decls);
}

export function parseRules(css: string, width: number, startOrder = 0): Rule[] {
  const rules: Rule[] = [];
  let order = startOrder;
  const walk = (text: string) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf("{", i);
      if (open === -1) break;
      const prelude = text.slice(i, open).trim();
      const close = matchBrace(text, open);
      const inner = text.slice(open + 1, close);
      if (prelude.startsWith("@media")) {
        if (mediaApplies(prelude.slice(6).trim(), width)) walk(inner);
      } else if (prelude.startsWith("@supports") || prelude.startsWith("@layer")) {
        walk(inner); // the rules inside apply as usual
      } else if (!prelude.startsWith("@")) {
        // @font-face, @keyframes, @page and the like hold no rules for elements
        const decls = parseDeclarations(inner);
        for (const selector of splitTop(prelude, ",")) {
          rules.push({ selector, spec: specificity(selector), order: order++, decls });
        }
      }
      i = close + 1;
    }
  };
  walk(stripComments(css));
  return rules;
}

/* ---- the page's computed styles ------------------------------------------ */

export class Page {
  private cache = new Map<Element, Decls>();
  private boxes = new Map<Element, number>();
  readonly rootFont: number;

  constructor(
    private readonly root: Element,
    private readonly rules: Rule[],
    private readonly screen: number,
  ) {
    const html = this.own(root.ownerDocument.documentElement);
    this.rootFont = this.px(html["font-size"], 16, 16) ?? 16;
  }

  /** The declarations that apply to this element itself, the most specific last. */
  own(el: Element): Decls {
    const hit = this.cache.get(el);
    if (hit) return hit;
    const matched: Rule[] = [];
    for (const rule of this.rules) {
      try {
        if (el.matches(rule.selector)) matched.push(rule);
      } catch {
        // a selector jsdom cannot read (a state such as :hover never applies on a phone anyway)
      }
    }
    matched.sort((a, b) => a.spec - b.spec || a.order - b.order);
    const decls: Decls = {};
    for (const rule of matched) Object.assign(decls, rule.decls);
    const inline = el.getAttribute("style");
    if (inline) Object.assign(decls, parseDeclarations(inline));
    this.cache.set(el, decls);
    return decls;
  }

  private variable(el: Element | null, name: string): string | undefined {
    for (let e: Element | null = el; e; e = e.parentElement) {
      const v = this.own(e)[name];
      if (v !== undefined) return v;
    }
    return undefined;
  }

  private resolveVars(el: Element, value: string): string {
    let out = value;
    for (let n = 0; n < 6 && out.includes("var("); n++) {
      out = out.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/g, (_m, name: string, fallback?: string) => {
        return this.variable(el, name) ?? fallback ?? "0";
      });
    }
    return out;
  }

  /** The inherited properties the audit needs. */
  inherited(el: Element, prop: string): string | undefined {
    for (let e: Element | null = el; e; e = e.parentElement) {
      const v = this.own(e)[prop];
      if (v !== undefined && v !== "inherit") return v;
    }
    return undefined;
  }

  fontSize(el: Element): number {
    const parent = el.parentElement;
    const base = parent ? this.fontSize(parent) : this.rootFont;
    const value = this.own(el)["font-size"];
    if (value === undefined) return base;
    return this.px(this.resolveVars(el, value), base, this.rootFont) ?? base;
  }

  /** A length in px, or null when it depends on the parent's size (a percentage, auto). */
  length(el: Element, prop: string): number | null {
    const raw = this.own(el)[prop];
    if (raw === undefined) return null;
    return this.px(this.resolveVars(el, raw), this.fontSize(el), this.rootFont);
  }

  px(value: string | undefined, em: number, rem: number): number | null {
    if (value === undefined) return null;
    const v = value.trim();
    if (/^-?[\d.]+$/.test(v)) return Number(v) === 0 ? 0 : null;
    const calc = v.match(/^calc\((.*)\)$/);
    if (calc) return this.calc(calc[1], em, rem);
    const clamp = v.match(/^clamp\((.*)\)$/);
    if (clamp) {
      const [lo, mid, hi] = splitTop(clamp[1], ",").map((s) => this.px(s, em, rem));
      if (lo === null || mid === null || hi === null) return null;
      return Math.max(lo, Math.min(mid, hi));
    }
    const m = v.match(/^(-?[\d.]+)(px|rem|em|vw|ch|%)$/);
    if (!m) return null;
    const n = Number(m[1]);
    switch (m[2]) {
      case "px": return n;
      case "rem": return n * rem;
      case "em": return n * em;
      case "vw": return (n * this.screen) / 100;
      case "ch": return n * CHAR * em;
      default: return null; // a percentage of something we do not know
    }
  }

  private calc(expr: string, em: number, rem: number): number | null {
    // only + and - between terms, and * or / by a plain number
    const tokens = expr.match(/\(|\)|[+\-*/]|[^\s()+\-*/]+(?:\s*[^\s()+\-*/]+)*/g)?.map((t) => t.trim()) ?? [];
    let pos = 0;
    const term = (): number | null => {
      let left = factor();
      while (tokens[pos] === "*" || tokens[pos] === "/") {
        const op = tokens[pos++];
        const right = factor();
        if (left === null || right === null) left = null;
        else left = op === "*" ? left * right : left / right;
      }
      return left;
    };
    const factor = (): number | null => {
      const t = tokens[pos++];
      if (t === "(") {
        const inner = sum();
        pos++; // the closing bracket
        return inner;
      }
      if (t === "-") {
        const inner = factor();
        return inner === null ? null : -inner;
      }
      if (/^-?[\d.]+$/.test(t ?? "")) return Number(t);
      return this.px(t, em, rem);
    };
    const sum = (): number | null => {
      let left = term();
      while (tokens[pos] === "+" || tokens[pos] === "-") {
        const op = tokens[pos++];
        const right = term();
        if (left === null || right === null) left = null;
        else left = op === "+" ? left + right : left - right;
      }
      return left;
    };
    return sum();
  }

  display(el: Element): string {
    const set = this.own(el).display;
    if (set) return set;
    const tag = el.tagName.toLowerCase();
    if (BLOCK_TAGS.has(tag)) return "block";
    if (ATOMIC_TAGS.has(tag)) return "inline-block";
    return "inline";
  }

  clips(el: Element): boolean {
    return /hidden|clip|auto|scroll/.test(this.own(el)["overflow-x"] ?? "visible");
  }

  /** Space the box adds around its content on the left and right (padding, border, margin). */
  inner(el: Element): number {
    const get = (p: string) => this.length(el, p) ?? 0;
    return get("padding-left") + get("padding-right") + get("border-left-width") + get("border-right-width");
  }

  margins(el: Element): number {
    const get = (p: string) => this.length(el, p) ?? 0;
    return get("margin-left") + get("margin-right");
  }

  /** The width of the text that cannot be broken, in px. */
  private textMin(el: Element, text: string): number {
    const fs = this.fontSize(el);
    const spacing = this.px(this.resolveVars(el, this.inherited(el, "letter-spacing") ?? "0"), fs, this.rootFont) ?? 0;
    const per = CHAR * fs + spacing;
    const wrap = this.inherited(el, "overflow-wrap") ?? "normal";
    const breakWord = this.inherited(el, "word-break") ?? "normal";
    const nowrap = /nowrap|pre/.test(this.inherited(el, "white-space") ?? "normal");
    if (nowrap) return text.trim().length * per;
    if (wrap === "anywhere" || wrap === "break-word" || breakWord === "break-all") return 0;
    return Math.max(0, ...text.split(/\s+/).map((w) => w.length)) * per;
  }

  /** The smallest width this element's box can have, margins included. */
  minOuter(el: Element): number {
    const hit = this.boxes.get(el);
    if (hit !== undefined) return hit;
    const outer = this.compute(el);
    this.boxes.set(el, outer);
    return outer;
  }

  /** Not drawn on screen at all: nothing inside it can make the page wider. */
  notShown(el: Element): boolean {
    if (NEVER_SHOWN.has(el.tagName.toLowerCase())) return true;
    if (el.hasAttribute("hidden")) return true;
    return this.display(el) === "none";
  }

  private outOfFlow(el: Element): boolean {
    if (this.notShown(el)) return true;
    const position = this.own(el).position ?? "static";
    return position === "absolute" || position === "fixed";
  }

  private compute(el: Element): number {
    if (this.outOfFlow(el)) return 0;
    const own = this.own(el);
    const tag = el.tagName.toLowerCase();
    const display = this.display(el);
    const extras = this.inner(el);
    let content = 0;

    if (tag === "svg" || tag === "img") {
      const capped = own["max-width"] === "100%";
      const fixed = this.length(el, "width") ?? Number(el.getAttribute("width") ?? 0);
      content = capped ? 0 : Number.isFinite(fixed) ? fixed : 0;
      return Math.max(0, content + this.margins(el));
    }

    if (!this.clips(el)) {
      const kids = Array.from(el.childNodes);
      const items: number[] = [];
      for (const kid of kids) {
        if (kid.nodeType === 3) {
          const text = kid.textContent ?? "";
          if (text.trim()) items.push(this.textMin(el, text));
        } else if (kid.nodeType === 1) {
          items.push(this.itemMin(el, kid as Element));
        }
      }
      const gap = this.length(el, "column-gap") ?? 0;
      const nowrap = /nowrap|pre/.test(this.inherited(el, "white-space") ?? "normal");
      if (display.endsWith("flex")) {
        const column = (own["flex-direction"] ?? "row").startsWith("column");
        const wraps = (own["flex-wrap"] ?? "nowrap") !== "nowrap";
        content = column || wraps ? Math.max(0, ...items) : items.reduce((a, b) => a + b, 0) + gap * Math.max(0, items.length - 1);
      } else if (nowrap && !display.endsWith("grid")) {
        content = items.reduce((a, b) => a + b, 0);
      } else {
        content = Math.max(0, ...items);
      }
    }

    // a width the box was given outright does not shrink, unless it is a flex item that may
    const width = this.length(el, "width");
    const minWidth = this.length(el, "min-width") ?? 0;
    let box = extras + content;
    const parent = el.parentElement;
    const shrinks = parent !== null && this.display(parent).endsWith("flex") && (own["flex-shrink"] ?? "1") !== "0";
    if (width !== null && !shrinks) box = Math.max(box, width);
    box = Math.max(box, minWidth);
    return Math.max(0, box + this.margins(el));
  }

  /** What a child adds to its parent's minimum width. */
  private itemMin(parent: Element, child: Element): number {
    const outer = this.minOuter(child);
    if (!this.display(parent).endsWith("flex") || this.outOfFlow(child)) return outer;
    const own = this.own(child);
    const shrink = own["flex-shrink"] ?? "1";
    if (shrink !== "0") return outer; // it can shrink down to its own minimum
    const basis = this.length(child, "flex-basis") ?? this.length(child, "width");
    return basis === null ? outer : Math.max(outer, basis + this.margins(child));
  }

  private name(el: Element): string {
    const cls = typeof el.className === "string" && el.className ? "." + el.className.split(/\s+/)[0] : "";
    return el.tagName.toLowerCase() + cls;
  }

  private pathOf(el: Element): string {
    const names: string[] = [];
    for (let e: Element | null = el; e && e !== this.root.parentElement; e = e.parentElement) names.unshift(this.name(e));
    return names.slice(-4).join(" > ");
  }

  /**
   * Every element whose smallest width does not fit the room it has.
   *
   * A box that clips (overflow hidden, clip, auto, scroll) keeps what is inside it from
   * widening the page, so its own need stops there. What is inside is still checked
   * against the room inside the box: a line cut off at the paper's edge cannot be read,
   * which is as bad as a page that scrolls sideways. Only decoration hidden from
   * readers (aria-hidden) may run under a clipped edge, such as the "tear here" dashes.
   */
  audit(): Offender[] {
    const found: Offender[] = [];
    const visit = (el: Element, room: number, clipped: boolean) => {
      if (this.outOfFlow(el)) return;
      if (clipped && el.getAttribute("aria-hidden") === "true") return;
      const needs = this.minOuter(el);
      if (needs > room + 0.5) found.push({ path: this.pathOf(el), needs: Math.round(needs), room: Math.round(room) });
      const next = room - this.inner(el) - this.margins(el);
      const clips = clipped || this.clips(el);
      for (const child of Array.from(el.children)) visit(child, next, clips);
    };
    visit(this.root, this.screen, false);
    // report each cause once: an element is a cause when none of its children is
    return found.filter((o, i) => !found.slice(i + 1).some((n) => n.path.startsWith(o.path)));
  }
}

/** Audit the rendered page under `root` against the style sheets, at a screen `width` px wide. */
export function auditWidth(root: Element, sheets: string[], width: number): Offender[] {
  let order = 0;
  const rules: Rule[] = [];
  for (const css of sheets) {
    const parsed = parseRules(css, width, order);
    order += parsed.length;
    rules.push(...parsed);
  }
  return new Page(root, rules, width).audit();
}
