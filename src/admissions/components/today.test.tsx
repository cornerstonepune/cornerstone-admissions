// @vitest-environment jsdom
// S-today (#69, ADR 0043, UI): the screen renders what /api/admissions/today answers — one quiet summary line, today's
// visits on a line, the Do next list (verb, family, why, chip; top five, the rest on demand), the calls done folded away,
// a calm line when nothing waits — and says so when it couldn't load.
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRow, Today } from "@/admissions/lib/today";

vi.mock("./lead-panel", () => ({ LeadPanel: ({ leadId }: { leadId: string | null }) => <aside data-open-lead={leadId ?? ""} /> }));
import { TodayScreen } from "./today";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const row = (leadId: string, o: Partial<NextRow> = {}): NextRow => ({
  key: `k-${leadId}`,
  leadId,
  kind: "due",
  verb: "Call",
  family: `${leadId} (Grade 1)`,
  parent: `Parent ${leadId}`,
  line: "Call back",
  late: false,
  chip: null,
  dueAt: "2026-11-25T05:30:00Z",
  order: 0,
  ...o,
});

const TODAY: Today = {
  untouchedHours: 24,
  calls: [],
  counts: { untouched: 0, due: 0, fromRules: 0, visits: 1, stuck: 0 },
  visits: [{ id: "v1", lead_id: "lv", starts_at: "2026-11-25T04:30:00Z", status: "booked", campus: { label: "Neev" }, lead: { child_name: "Aarav", grade: "Nursery" } }],
  stuck: [],
  done: [{ id: "d1", leadId: "ld", family: "Meera (Grade 3)", outcome: "Talked", notes: "Coming Saturday", doneAt: "2026-11-25T05:00:00Z" }],
  next: [
    row("Kavya", { kind: "wrote", verb: "Reply", line: "Parent wrote 2 h ago, no reply", chip: "2 h", late: false }),
    row("Ira", { kind: "overdue", verb: "Email", line: "Email the fee structure to Priya", chip: "Overdue 2 d", late: true }),
    row("Kabir", { kind: "stuck", verb: "Nudge", line: "Stuck 21 d in Visited", chip: "14 d over" }),
    row("A"),
    row("B"),
    row("C"),
  ],
};

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function render(res: Partial<Response>) {
  vi.stubGlobal("fetch", vi.fn(async () => res));
  await act(async () => root.render(<TodayScreen />));
}
const rows = () => [...container.querySelectorAll("button[data-kind]")];

describe("TodayScreen", () => {
  it("shows one quiet summary line, today's visits on a line, and the top five to do with verb, why and chip", async () => {
    await render({ ok: true, json: async () => TODAY });
    expect(container.querySelector("[data-summary]")?.textContent).toBe("6 to do · 1 visit today · 1 done");
    expect(container.querySelector("[aria-label='Visits today']")?.textContent).toContain("Aarav (Nursery)");
    expect(container.querySelector("[data-block='AttentionStrip']")).toBeNull();
    const shown = rows().map((r) => r.textContent);
    expect(shown).toHaveLength(5);
    expect(shown[0]).toContain("Reply");
    expect(shown[0]).toContain("Kavya (Grade 1)");
    expect(shown[0]).toContain("Parent wrote 2 h ago, no reply");
    expect(shown[1]).toContain("Email");
    expect(shown[1]).toContain("Overdue 2 d");
    expect(rows()[1].querySelector("[data-state]")?.getAttribute("data-state")).toBe("late");
    expect(shown[2]).toContain("Nudge");
    expect(shown[2]).toContain("14 d over");
  });

  it("expands the rest in place with Show all", async () => {
    await render({ ok: true, json: async () => TODAY });
    const more = [...container.querySelectorAll("button")].find((b) => b.textContent === "Show all (6)")!;
    await act(async () => more.click());
    expect(rows()).toHaveLength(6);
  });

  it("folds the calls done today away until opened", async () => {
    await render({ ok: true, json: async () => TODAY });
    const details = container.querySelector("details")!;
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")?.textContent).toBe("1 done today");
  });

  it("says nothing is waiting in one calm line", async () => {
    await render({ ok: true, json: async () => ({ ...TODAY, next: [], visits: [], done: [] }) });
    expect(container.textContent).toContain("Nothing waiting. New enquiries will show here.");
    expect(container.querySelector("details")).toBeNull();
  });

  it("opens the lead panel for the row chosen", async () => {
    await render({ ok: true, json: async () => TODAY });
    await act(async () => (rows()[1] as HTMLButtonElement).click());
    expect(container.querySelector("aside")?.getAttribute("data-open-lead")).toBe("Ira");
  });

  it("uses tokens only: no raw colour or arbitrary px value", () => {
    const src = readFileSync("src/admissions/components/today.tsx", "utf8");
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|oklch\(/);
    expect(src).not.toMatch(/-\[[^\]]*\d+px[^\]]*\]/);
  });

  it("says it couldn't load, with a way to try again", async () => {
    await render({ ok: false });
    expect(container.textContent).toContain("Couldn't load today's list");
    expect(container.textContent).toContain("Try again");
  });
});
