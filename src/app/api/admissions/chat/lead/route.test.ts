// "Make this a lead" in a chat (ADR 0061): filled in from the ad form and the WhatsApp answers, one lead, own account.
import { beforeEach, expect, it, vi } from "vitest";

import { createFakeDb } from "@/lib/flows/fake-db.test-helper";

const requireRole = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/account", () => ({ requireRole, toErrorResponse: () => Response.json({ error: "x" }, { status: 500 }) }));

import { GET, POST } from "./route";

const ID = "11111111-1111-4111-8111-111111111111";
let tables: Record<string, Record<string, unknown>[]>;
const rpc = vi.fn((_n: string, _a: Record<string, unknown>) => ({ data: { lead_id: "new", created: true }, error: null }));
const get = () => GET(new Request(`http://t/?conversation_id=${ID}`));
const post = (body: object) => POST(new Request("http://t", { method: "POST", body: JSON.stringify({ conversation_id: ID, ...body }) }));

beforeEach(() => {
  rpc.mockClear();
  const ad = { at: "2026-12-30T00:00:00Z", parent: "Asha", grade: "Grades 1–5", campus: "gurukul", answers: "x" };
  tables = {
    conversations: [{ id: ID, account_id: "a", contact_id: "c", last_inbound_at: null, ad_enquiry: ad, contact: { name: "+91 98000 00001", phone: "+919800000001", leads: [] } }],
    contacts: [{ id: "c", name: "+91 98000 00001" }],
    flow_runs: [{ contact_id: "c", vars: { child_name: "Mira", child_dob: "14/03/2019" } }],
    admissions_settings: [
      { id: "s", account_id: "a", kind: "source", active: true, key: "insta_fb", label: "Instagram and Facebook" },
      { id: "g", account_id: "a", kind: "campus", active: true, key: "gurukul", value: {} },
    ],
  };
  requireRole.mockResolvedValue({ supabase: createFakeDb(tables, new Set(), rpc), accountId: "a", userId: "u" });
});

it("fills the form in from the ad form and what the parent told the menu", async () => {
  expect(await (await get()).json()).toMatchObject({ parent: "Asha", child: "Mira", dob: "2019-03-14", grade: "", source: "insta_fb" });
});

it("makes the lead with what staff checked, the campus following the grade", async () => {
  const res = await post({ parent: "Asha Test", child: "Mira", dob: "2019-03-14", grade: "Grade 2", source: "insta_fb" });
  expect(res.status).toBe(201);
  expect(tables.contacts[0].name).toBe("Asha Test");
  expect(rpc.mock.calls[0][1]).toMatchObject({
    p_account_id: "a",
    p_lead: { contact_id: "c", child: "Mira", grade: "Grade 2", campus_id: "g", source_keys: ["insta_fb"] },
  });
});

it("makes no second lead, and changes nothing, when one is open", async () => {
  tables.conversations[0].contact = { name: "Asha", phone: "1", leads: [{ id: "l", created_at: "2026-12-30", exit: null, admitted_at: null }] };
  expect(await (await post({ parent: "Other" })).json()).toEqual({ lead_id: "l", created: false });
  expect(rpc).not.toHaveBeenCalled();
  expect(tables.contacts[0].name).toBe("+91 98000 00001");
});

it("refuses a missing name, a made-up grade and another account's chat", async () => {
  expect((await post({ parent: " " })).status).toBe(400);
  expect((await post({ parent: "A", grade: "Grade 9" })).status).toBe(400);
  tables.conversations[0].account_id = "b";
  expect((await post({ parent: "A" })).status).toBe(404);
  expect((await get()).status).toBe(404);
});
