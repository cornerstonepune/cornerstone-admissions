// Opening a parent's chat (Nimish, 11 Dec): the existing chat when there is one, a new one otherwise; nothing is sent.
import { describe, expect, it, vi } from "vitest";

import { createFakeDb } from "@/lib/flows/fake-db.test-helper";

const requireRole = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/account", () => ({ requireRole, toErrorResponse: vi.fn() }));

import { POST } from "./route";

const C = "11111111-1111-4111-8111-111111111111";
const open = (body: unknown) => POST(new Request("http://test", { method: "POST", body: JSON.stringify(body) }));

describe("POST /api/admissions/chat", () => {
  it("refuses a bad id before touching the database", async () => {
    expect((await open({ contact_id: "x" })).status).toBe(400);
    expect(requireRole).not.toHaveBeenCalled();
  });

  it("returns the parent's existing chat and makes no second one", async () => {
    const tables = {
      contacts: [{ id: C, account_id: "a1", phone: "+919800000000" }],
      conversations: [{ id: "conv-1", account_id: "a1", contact_id: C, created_at: "2026-12-01T00:00:00Z" }],
    };
    requireRole.mockResolvedValueOnce({ supabase: createFakeDb(tables), accountId: "a1", userId: "u1" });
    const res = await open({ contact_id: C });
    expect(await res.json()).toEqual({ conversation_id: "conv-1", created: false });
    expect(tables.conversations).toHaveLength(1);
  });

  it("makes the chat for a family who never wrote (imported or added by staff)", async () => {
    const tables = {
      contacts: [{ id: C, account_id: "a1", phone: "+919800000000" }],
      conversations: [] as Record<string, unknown>[],
    };
    requireRole.mockResolvedValueOnce({ supabase: createFakeDb(tables), accountId: "a1", userId: "u1" });
    const res = await open({ contact_id: C });
    expect(res.status).toBe(200);
    expect((await res.json()).created).toBe(true);
    expect(tables.conversations[0]).toMatchObject({ account_id: "a1", contact_id: C, user_id: "u1" });
  });

  it("finds no parent from another account", async () => {
    const tables = { contacts: [{ id: C, account_id: "other", phone: "+919800000000" }], conversations: [] };
    requireRole.mockResolvedValueOnce({ supabase: createFakeDb(tables), accountId: "a1", userId: "u1" });
    expect((await open({ contact_id: C })).status).toBe(404);
  });
});
