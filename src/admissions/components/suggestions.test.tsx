// @vitest-environment jsdom
// ADR 0044: the "Suggested from this call — approve?" box. The meeting and the school's tasks start ticked, a stage move
// never does, the parent's own action points are not offered, and Approve sends exactly what is ticked.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Suggestions, type Conversation } from "./lead-conversations";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const future = new Date(Date.now() + 10 * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const conversation = (over: Partial<Conversation> = {}): Conversation => ({
  id: "c-1",
  kind: "call",
  happened_at: new Date().toISOString(),
  by_name: null,
  has_audio: false,
  audio_url: null,
  audio_deleted_at: null,
  duration_s: null,
  typed_note: null,
  status: "done",
  error: null,
  transcript_en: null,
  summary: "Mother wants a campus visit.",
  concerns: [],
  questions: [],
  action_points: [
    { text: "Send the fee sheet", owner: "school", due: future },
    { text: "Bring the birth certificate", owner: "parent", due: null },
  ],
  interest: "warm",
  suggested_stage: "Visit booked",
  follow_up: { date: future, time: "11:30", kind: "campus" },
  actions_reviewed_at: null,
  ...over,
});
const stages = [
  { id: "s-1", name: "Enquiry" },
  { id: "s-2", name: "Visit booked" },
];

let container: HTMLDivElement;
let root: Root;
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({ ok: true }), { status: 201 }));
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function render(c: Conversation, bookedDay: string | null = null) {
  const onDone = vi.fn();
  await act(async () => {
    root.render(
      <Suggestions leadId="l-1" c={c} stages={stages} currentStageId="s-1" campusId="campus-1" bookedDay={bookedDay} onDone={onDone} />,
    );
  });
  return onDone;
}
const button = (words: RegExp) => [...container.querySelectorAll("button")].find((b) => words.test(b.textContent ?? ""))!;

describe("Suggestions", () => {
  it("ticks the meeting and the school's task, not the stage move, and offers nothing the parent owns", async () => {
    await render(conversation());
    expect(container.textContent).toContain("Suggested from this call — approve?");
    expect(container.textContent).not.toContain("birth certificate");
    expect(button(/Approve/).textContent).toBe("Approve 2");
    const stageBox = [...container.querySelectorAll("label")].find((l) => /Move to Visit booked/.test(l.textContent ?? ""))!;
    expect(stageBox.querySelector("input")!.checked).toBe(false);
  });

  it("sends exactly what is ticked, the meeting in India time at the campus", async () => {
    const onDone = await render(conversation());
    await act(async () => button(/Approve/).click());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/admissions/leads/l-1/conversations/c-1/actions");
    expect(JSON.parse(String(init!.body))).toEqual({
      meeting: { starts_at: new Date(`${future}T11:30:00+05:30`).toISOString(), kind: "campus", campus_id: "campus-1" },
      tasks: [{ text: "Send the fee sheet", due: future }],
    });
    expect(onDone).toHaveBeenCalled();
  });

  it("leaves the meeting unticked when one is already booked that day", async () => {
    await render(conversation(), future);
    expect(button(/Approve/).textContent).toBe("Approve 1");
  });

  it("Dismiss sends dismiss only", async () => {
    await render(conversation());
    await act(async () => button(/Dismiss/).click());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]!.body))).toEqual({ dismiss: true });
  });
});
