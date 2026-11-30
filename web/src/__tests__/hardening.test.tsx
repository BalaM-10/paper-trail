import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AboutPage } from "../components/AboutPage";
import { PrintLine } from "../components/PrintLine";
import { entryText, IGNORE_CHANGED_LINE, isIgnoreChanged } from "../lib/entryText";
import { isException } from "../lib/exceptions";
import type { DisplayEntry } from "../lib/synthesiseUndeclared";

/* paper-trail-hardening: the ignore-rules line, the made-and-removed note, the limits. */

const ignoreLine = {
  seq: 9,
  ts: "2026-05-01T09:00:09Z",
  session_id: "s",
  kind: "witness",
  data: { event: "ignore_changed", baseline: "turn:3", witness_seq: 8, evidence_seq: [8] },
  prev_hash: "0".repeat(64),
  hash: "1".repeat(64),
} as unknown as DisplayEntry;

describe("the ignore-rules line", () => {
  it("says the turn was checked with the rules it started with", () => {
    expect(entryText(ignoreLine)).toBe(
      "IGNORE RULES CHANGED DURING THIS TURN. This turn was checked with the rules in force when it started.",
    );
    expect(IGNORE_CHANGED_LINE).toBe(entryText(ignoreLine));
    expect(isIgnoreChanged(ignoreLine)).toBe(true);
  });

  it("is printed as loud as the setup line", () => {
    const { container } = render(
      <ul>
        <PrintLine entry={ignoreLine} visible isNext={false} selected={false} fresh={false} onSelect={() => {}} />
      </ul>,
    );
    expect(container.querySelector(".print-line--setup")).toHaveTextContent(IGNORE_CHANGED_LINE);
  });

  it("stays on the paper with EXCEPTIONS ONLY", () => {
    expect(isException(ignoreLine, null)).toBe(true);
  });
});

describe("a file made and removed within the turn", () => {
  it("says the witness only sees the start and the end, not that there is no evidence", () => {
    const verdict = {
      ...ignoreLine,
      kind: "verdict",
      data: { path: "tmp.txt", claim: "files_created", verdict: "UNVERIFIED", evidence_seq: [], note: "made_and_removed" },
    } as unknown as DisplayEntry;
    expect(entryText(verdict)).toBe(
      "Agent said it created tmp.txt. Made and removed within the turn. The witness only sees the start and the end.",
    );
  });
});

describe("About this page", () => {
  it("says what the witness cannot see, in plain words", () => {
    render(<AboutPage />);
    const about = screen.getByRole("region", { name: "About this page" });
    const words = about.textContent!.replace(/\s+/g, " ");
    expect(words).toContain("compares the folder at the start and at the end of each turn");
    expect(words).toContain("a change made and undone inside one turn is not seen");
    expect(words).toContain("A change a person makes during a turn looks the same as one the agent makes");
    expect(words).toContain("node_modules, __pycache__ and .venv are not checked");
  });

  it("keeps the two sentences it already had", () => {
    render(<AboutPage />);
    const words = screen.getByRole("region", { name: "About this page" }).textContent!.replace(/\s+/g, " ");
    expect(words).toContain("Pick a roll of paper, press PLAY");
    expect(words).toContain("The witness is a check of the files on disk, taken outside the agent's own account, on the same machine.");
  });

  it("avoids the words that promise too much", () => {
    render(<AboutPage />);
    const words = screen.getByRole("region", { name: "About this page" }).textContent!;
    expect(words).not.toMatch(/tamper-proof|guarantee|\bfirst\b|\bonly\b/i);
  });
});
