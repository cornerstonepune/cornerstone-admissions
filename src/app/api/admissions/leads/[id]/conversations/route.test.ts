// ADR 0044: a meeting set by hand while logging a conversation is booked first; a refused one logs nothing.
import { describe, expect, it, vi } from "vitest";

const requireRole = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/account", () => ({ requireRole, toErrorResponse: vi.fn() }));
vi.mock("@/admissions/lib/booking", () => ({ sendTemplate: vi.fn() }));
vi.mock("@/lib/automations/admin-client", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/admissions/lib/conversations", () => ({ OPEN_STATUSES: [], processConversation: vi.fn() }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: vi.fn() }));

import { POST } from "./route";

const LEAD = "11111111-1111-4111-8111-111111111111";
const SOON = new Date(Date.now() + 2 * 86_400_000).toISOString();
const log = (body: unknown) =>
  POST(new Request("http://test", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: LEAD }) });

/** insert(...).select().single() records the row; rpc answers book_meeting. */
function db(rpc: (name: string, args: unknown) => { data: unknown; error: unknown }) {
  const inserted: Record<string, unknown>[] = [];
  const chain = { select: () => chain, single: async () => ({ data: { id: "c-1" }, error: null }) };
  return { inserted, rpc, from: () => ({ insert: (row: Record<string, unknown>) => (inserted.push(row), chain) }) };
}

describe("logging a conversation with a meeting set by hand", () => {
  it("books the meeting, then logs the conversation", async () => {
    const rpc = vi.fn(() => ({ data: [{ created: false }], error: null }));
    const supabase = db(rpc);
    requireRole.mockResolvedValueOnce({ supabase, accountId: "acct-1", userId: "u-1" });
    const res = await log({ kind: "call", typed_note: "Coming on Saturday", meeting: { starts_at: SOON, kind: "campus" } });
    expect(res.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith("book_meeting", expect.objectContaining({ p_lead_id: LEAD, p_kind: "campus" }));
    expect(supabase.inserted).toEqual([expect.objectContaining({ lead_id: LEAD, typed_note: "Coming on Saturday" })]);
  });

  it("logs nothing when the meeting is invalid or refused", async () => {
    const supabase = db(() => ({ data: null, error: { code: "42501", message: "You cannot book meetings" } }));
    requireRole.mockResolvedValue({ supabase, accountId: "acct-1", userId: "u-1" });
    expect((await log({ kind: "call", typed_note: "x", meeting: { starts_at: "2020-01-01T00:00:00Z", kind: "campus" } })).status).toBe(422);
    expect((await log({ kind: "call", typed_note: "x", meeting: { starts_at: SOON, kind: "campus" } })).status).toBe(403);
    expect(supabase.inserted).toEqual([]);
  });
});
