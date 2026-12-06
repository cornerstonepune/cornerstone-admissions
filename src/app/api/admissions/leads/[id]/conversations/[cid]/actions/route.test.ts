// ADR 0044: staff approve what Claude suggested from a conversation. Once per conversation, stamped before anything is
// created, everything checked first, a failure after the stamp reported item by item.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeTables } from "@/lib/flows/fake-db.test-helper";

const requireRole = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/account", () => ({ requireRole, toErrorResponse: vi.fn() }));
const send = vi.hoisted(() => vi.fn());
vi.mock("@/admissions/lib/booking", () => ({ sendTemplate: send }));
const admin = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/lib/automations/admin-client", () => ({ supabaseAdmin: () => admin.db }));

import { POST } from "./route";

const LEAD = "11111111-1111-4111-8111-111111111111";
const CONV = "33333333-3333-4333-8333-333333333333";
const STAGE = "44444444-4444-4444-8444-444444444444";
const OTHER_STAGE = "55555555-5555-4555-8555-555555555555";
const SOON = new Date(Date.now() + 2 * 86_400_000).toISOString();
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const makeRpc = () =>
  vi.fn((name: string): { data?: unknown; error: unknown } =>
    name === "book_meeting"
      ? { data: [{ visit_id: "v-1", created: true, account_id: "acct-1", contact_id: "c-1", owner_id: "o-1" }], error: null }
      : { error: null },
  );
let tables: FakeTables;
let rpc: ReturnType<typeof makeRpc>;
beforeEach(() => {
  tables = {
    lead_conversations: [{ id: CONV, lead_id: LEAD, account_id: "acct-1", status: "done", actions_reviewed_at: null }],
    leads: [{ id: LEAD, deal: { pipeline_id: "p-1" } }],
    pipeline_stages: [{ id: STAGE, pipeline_id: "p-1" }, { id: OTHER_STAGE, pipeline_id: "p-2" }],
    lead_activity: [],
  };
  rpc = makeRpc();
  const db = createFakeDb(tables, new Set(), rpc);
  admin.db = db;
  requireRole.mockResolvedValue({ supabase: db, accountId: "acct-1", userId: "u-1" });
  send.mockClear();
});

const approve = (body: unknown, cid = CONV) =>
  POST(new Request("http://test", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: LEAD, cid }) });

describe("approving a conversation's suggestions", () => {
  it("books the meeting, adds the tasks as call tasks, moves the stage, and stamps who reviewed it", async () => {
    const res = await approve({
      meeting: { starts_at: SOON, kind: "phone" },
      tasks: [{ text: " Send the fee sheet ", due: day(3) }, { text: "Share the bus routes" }],
      stage_id: STAGE,
    });
    expect(res.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith("book_meeting", expect.objectContaining({ p_lead_id: LEAD, p_kind: "phone" }));
    expect(send).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ created: true }), "visit_confirmed");
    expect(rpc).toHaveBeenCalledWith("move_lead", { p_lead_id: LEAD, p_stage_id: STAGE });
    expect(tables.lead_activity).toEqual([
      expect.objectContaining({ kind: "call_task", lead_id: LEAD, account_id: "acct-1", notes: "Send the fee sheet", due_at: `${day(3)}T10:00:00+05:30`, created_by: "u-1", assigned_to: "u-1" }),
      expect.objectContaining({ notes: "Share the bus routes", due_at: `${day(1)}T10:00:00+05:30` }), // no day: tomorrow
    ]);
    expect(tables.lead_conversations[0]).toMatchObject({ actions_reviewed_by: "u-1" });
    expect(tables.lead_conversations[0].actions_reviewed_at).toBeTruthy();
  });

  it("a second click is refused and creates nothing twice", async () => {
    expect((await approve({ tasks: [{ text: "Call back" }] })).status).toBe(201);
    expect((await approve({ tasks: [{ text: "Call back" }] })).status).toBe(409);
    expect(tables.lead_activity).toHaveLength(1);
  });

  it("loses the race cleanly: when another review stamped it first, nothing is created", async () => {
    // the caller's read still shows it unreviewed; the service-role stamp finds it already taken
    admin.db = createFakeDb({ lead_conversations: [{ ...tables.lead_conversations[0], actions_reviewed_at: "2026-12-06T00:00:00Z" }] });
    expect((await approve({ meeting: { starts_at: SOON, kind: "campus" }, tasks: [{ text: "Call back" }] })).status).toBe(409);
    expect(rpc).not.toHaveBeenCalled();
    expect(tables.lead_activity).toEqual([]);
  });

  it("dismiss stamps it and creates nothing", async () => {
    expect((await approve({ dismiss: true, tasks: [{ text: "ignored" }], stage_id: STAGE })).status).toBe(200);
    expect(tables.lead_conversations[0].actions_reviewed_at).toBeTruthy();
    expect(tables.lead_activity).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a conversation it can't see (another account's, or another lead's) and one still being read", async () => {
    expect((await approve({ tasks: [] }, "66666666-6666-4666-8666-666666666666")).status).toBe(404);
    tables.lead_conversations[0].lead_id = "another-lead";
    expect((await approve({ tasks: [] })).status).toBe(404);
    tables.lead_conversations[0].lead_id = LEAD;
    tables.lead_conversations[0].status = "analysing";
    expect((await approve({ tasks: [] })).status).toBe(409);
    expect(tables.lead_conversations[0].actions_reviewed_at).toBeNull();
  });

  it("checks everything before stamping: tasks, days, the meeting, the stage", async () => {
    for (const body of [
      { tasks: Array.from({ length: 6 }, () => ({ text: "x" })) },
      { tasks: [{ text: "  " }] },
      { tasks: [{ text: "x".repeat(301) }] },
      { tasks: [{ text: "x", due: day(-1) }] },
      { tasks: [{ text: "x", due: day(370) }] },
      { tasks: [{ text: "x", due: "2026-02-30" }] },
      { tasks: "Send it" },
      { meeting: { starts_at: "2020-01-01T00:00:00Z", kind: "campus" } },
      { meeting: { starts_at: SOON, kind: "virtual", url: "http://x.example" } },
      { stage_id: OTHER_STAGE },
      { stage_id: "not-a-uuid" },
    ]) {
      expect((await approve(body)).status).toBe(422);
    }
    expect(tables.lead_conversations[0].actions_reviewed_at).toBeNull();
    expect(tables.lead_activity).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("reports what failed after the stamp, keeps the stamp, and still does the rest", async () => {
    const db = createFakeDb(tables, new Set(["lead_activity"]), rpc);
    admin.db = db;
    requireRole.mockResolvedValue({ supabase: db, accountId: "acct-1", userId: "u-1" });
    const res = await approve({ tasks: [{ text: "Call back" }], stage_id: STAGE });
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.failed).toEqual(["tasks"]);
    expect(body.error).toMatch(/the tasks weren't added/);
    expect(rpc).toHaveBeenCalledWith("move_lead", expect.anything());
    expect(tables.lead_conversations[0].actions_reviewed_at).toBeTruthy();
  });

  it("refuses malformed ids before touching the database", async () => {
    requireRole.mockClear();
    const res = await POST(new Request("http://test", { method: "POST", body: "{}" }), { params: Promise.resolve({ id: LEAD, cid: "x" }) });
    expect(res.status).toBe(400);
    expect(requireRole).not.toHaveBeenCalled();
  });
});
