// ADR 0061: a chat from an ad form makes no lead by itself, and staff make it from the chat.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFakeDb } from "@/lib/flows/fake-db.test-helper";
import { campusOfGrade, needsLead } from "./ad-enquiry";

const lead = (day: string, over = {}) => ({ created_at: `2026-12-${day}T00:00:00Z`, exit: null, admitted_at: null, ...over });
const ad = { at: "2026-12-20T00:00:00Z" };

describe("needsLead", () => {
  it("is any chat with no lead, and an over family's newer ad form", () => {
    expect(needsLead(null, [])).toBe(true);
    expect(needsLead(ad, [lead("01")])).toBe(false); // open
    expect(needsLead(null, [lead("01", { exit: "lost" })])).toBe(false);
    expect(needsLead(ad, [lead("01", { admitted_at: "2026-12-05" })])).toBe(true); // a second child, perhaps
    expect(needsLead(ad, [lead("25", { exit: "lost" })])).toBe(false); // already made from this form, then lost
    expect(needsLead({ ...ad, on_lead: true }, [lead("01", { exit: "lost" })])).toBe(false); // the form went onto that lead
  });
});

it("reads the campus from a grade or a band", () => {
  expect(["K1", "Nursery - SKG", "Grade 3", "Grades 1–5", "Grades 6 and above.", ""].map(campusOfGrade)).toEqual([
    "neev", "neev", "gurukul", "gurukul", undefined, undefined,
  ]);
});

describe("a WhatsApp message", async () => {
  const { intakeFromWhatsApp } = await import("./intake");
  let tables: Record<string, Record<string, unknown>[]>;
  const rpc = vi.fn(() => ({ data: { lead_id: "l" }, error: null }));
  const say = (source: string | null, flowRunId?: string) =>
    intakeFromWhatsApp(createFakeDb(tables, new Set(), rpc) as never, { accountId: "a", contactId: "c", source, flowRunId });
  beforeEach(() => {
    rpc.mockClear();
    tables = {
      conversations: [{ id: "chat", account_id: "a", contact_id: "c", ad_enquiry: ad }],
      leads: [], notifications: [], admissions_settings: [], lead_activity: [],
      profiles: [{ user_id: "lakshmi", account_id: "a" }],
      flow_runs: [{ id: "run", vars: { menu: "call_back" } }],
    };
  });
  it("makes no lead for an ad family, and rings the bell once for a call back", async () => {
    await say(null);
    expect(tables.notifications).toHaveLength(0);
    await say(null, "run");
    await say(null, "run");
    expect(rpc).not.toHaveBeenCalled();
    expect(tables.notifications).toHaveLength(1);
    expect(tables.notifications[0]).toMatchObject({ user_id: "lakshmi", type: "call_back", conversation_id: "chat" });
  });
  it("rings again for a call asked for days later", async () => {
    tables.notifications = [{ conversation_id: "chat", type: "call_back", created_at: "2026-01-01T00:00:00Z", read_at: null }];
    await say(null, "run");
    expect(tables.notifications).toHaveLength(2);
  });
  it("still opens the lead when the ad form can't be looked up", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const db = createFakeDb(tables, new Set(["conversations"]), rpc);
    await intakeFromWhatsApp(db as never, { accountId: "a", contactId: "c", source: null });
    expect(rpc).toHaveBeenCalledOnce();
  });
  it("still opens the lead for a scanned QR, and for everyone else", async () => {
    await say("neev_qr");
    expect(rpc).toHaveBeenCalledOnce();
    tables.conversations = [{ id: "chat", account_id: "a", contact_id: "c", ad_enquiry: null }];
    await say(null);
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});
