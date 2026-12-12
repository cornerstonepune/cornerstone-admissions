// ADR 0055 · POST /api/admissions/leads/[id]/handover: a bad form is 422 and stores nothing; only an Admitted lead the
// caller can see is handed over; a child already in the console is 409; a good form is stored and sent at once.
import { beforeEach, describe, expect, it, vi } from "vitest";

const LEAD = "11111111-1111-4111-8111-111111111111";
const ACC = "22222222-2222-4222-8222-222222222222";
const h = vi.hoisted(() => ({
  lead: null as null | Record<string, unknown>,
  existing: null as null | { status: string },
  upserts: [] as Record<string, unknown>[],
  send: vi.fn(),
}));

vi.mock("@/lib/auth/account", () => ({
  requireRole: vi.fn(async () => ({
    userId: "u1",
    accountId: ACC,
    supabase: {
      auth: { getUser: async () => ({ data: { user: { email: "staff@example.com" } } }) },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: h.lead, error: null }) }) }) }),
    },
  })),
  toErrorResponse: vi.fn(() => Response.json({ error: "auth failed" }, { status: 403 })),
}));
vi.mock("@/lib/automations/admin-client", () => ({
  supabaseAdmin: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: h.existing }), single: async () => ({ data: { status: "sent" } }) }),
      }),
      upsert: async (row: Record<string, unknown>) => (h.upserts.push(row), { error: null }),
    }),
  }),
}));
vi.mock("@/admissions/lib/console-handover", () => ({
  consoleConfig: () => ({ url: "https://e", key: "k" }),
  sendToConsole: h.send,
  record: async () => {},
}));

import { POST } from "./route";

const form = {
  child: { first: "Aarav", last: "Shah", birthday: "2022-05-04" },
  year: (() => {
    const d = new Date();
    const y = d.getMonth() >= 3 ? d.getFullYear() + 1 : d.getFullYear();
    return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
  })(),
  grade: "PG",
  campus: "",
  daycare: false,
  joins_on: "",
  parents: [{ first: "Mira", last: "Shah", phone: "9876543210", email: "", relation: "Mother" }],
};
const post = (body: unknown) =>
  POST(new Request(`http://t/api/admissions/leads/${LEAD}/handover`, { method: "POST", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: LEAD }),
  });

beforeEach(() => {
  h.lead = { id: LEAD, account_id: ACC, admitted_at: "2026-12-12T00:00:00Z" };
  h.existing = null;
  h.upserts.length = 0;
  h.send.mockReset().mockResolvedValue({ status: "sent", result: {} });
});

describe("POST /api/admissions/leads/[id]/handover", () => {
  it("refuses a form without a birthday and stores nothing", async () => {
    const res = await post({ form: { ...form, child: { ...form.child, birthday: "" } } });
    expect(res.status).toBe(422);
    expect(h.upserts).toHaveLength(0);
  });

  it("refuses a lead that is not Admitted, or not the caller's", async () => {
    h.lead = { id: LEAD, account_id: ACC, admitted_at: null };
    expect((await post({ form })).status).toBe(409);
    h.lead = null;
    expect((await post({ form })).status).toBe(404);
    expect(h.upserts).toHaveLength(0);
  });

  it("refuses a child already in the console", async () => {
    h.existing = { status: "sent" };
    expect((await post({ form })).status).toBe(409);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("stores the form as pending with who asked, then sends it at once", async () => {
    const res = await post({ form });
    expect(res.status).toBe(200);
    expect(h.upserts[0]).toMatchObject({ lead_id: LEAD, account_id: ACC, status: "pending", requested_by: "u1", requested_by_email: "staff@example.com" });
    expect(h.send).toHaveBeenCalledTimes(1);
  });
});
