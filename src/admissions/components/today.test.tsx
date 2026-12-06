// @vitest-environment jsdom
// S-today (#69, ADR 0043, ADR 0045, UI): the screen renders what /api/admissions/today answers — the counts on the title
// line, today's visits on a strip, the Do next list as four cards side by side (reply, calls, emails, stuck; each its first
// four, the rest on demand), the calls done folded away, a calm line when nothing waits — and says so when it couldn't load.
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
    row("D"),
    row("E", { late: true, chip: "Overdue 1 d" }),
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
  it("puts the counts on the title line, today's visits on a strip, and the Do next list in four cards by what it takes", async () => {
    await render({ ok: true, json: async () => TODAY });
    expect(container.querySelector("[data-purpose]")?.textContent).toContain("8 to do · 1 visit today · 1 done");
    expect(container.querySelector("[aria-label='Visits today']")?.textContent).toContain("Aarav (Nursery)");
    const groups = [...container.querySelectorAll("[data-group]")];
    expect(groups.map((g) => g.getAttribute("data-group"))).toEqual(["Reply", "Call", "Email", "Nudge"]);
    expect(groups.map((g) => g.querySelector("[data-count]")?.textContent)).toEqual(["1", "5", "1", "1"]);
    const reply = groups[0].textContent!;
    expect(reply).toContain("Kavya (Grade 1)");
    expect(reply).toContain("Parent wrote 2 h ago, no reply");
    const email = groups[2];
    expect(email.textContent).toContain("Overdue 2 d");
    expect(email.querySelector("[data-state]")?.getAttribute("data-state")).toBe("late");
    expect(groups[3].textContent).toContain("14 d over");
    // a card shows its first four, most urgent first
    expect(groups[1].querySelectorAll("button[data-kind]")).toHaveLength(4);
  });

  it("an empty card says so in its own words", async () => {
    await render({ ok: true, json: async () => ({ ...TODAY, next: TODAY.next.filter((r) => r.verb !== "Email") }) });
    expect(container.querySelector("[data-group='Email']")?.textContent).toContain("Nothing to send.");
  });

  it("expands the rest of a card in place with Show all", async () => {
    await render({ ok: true, json: async () => TODAY });
    const calls = container.querySelector("[data-group='Call']")!;
    const more = [...calls.querySelectorAll("button")].find((b) => b.textContent === "Show all (5)")!;
    await act(async () => more.click());
    expect(calls.querySelectorAll("button[data-kind]")).toHaveLength(5);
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
    await act(async () => (rows().find((r) => r.textContent?.includes("Ira")) as HTMLButtonElement).click());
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
