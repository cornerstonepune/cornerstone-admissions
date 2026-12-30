import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeTables } from "./fake-db.test-helper";

// ============================================================
// The admissions welcome menu (ADR 0035), driven through the real
// dispatchInboundToFlows and admissions intake against a fake database:
// a scanned QR starts it even for a known number, a tap is kept in the
// run's vars, a call back puts one call on the Today list, a campus tap
// sets the lead's campus, and the booking link carries the parent's
// number and the child's name.
// ============================================================

const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  intakeCalls: [] as Record<string, unknown>[],
  sent: [] as string[],
  /** The family's lead has closed: intake_lead opens a new one only when asked to reopen (migration 123). */
  closed: false,
  /** The family has had no first message for an ad form (claim_meta_reply). */
  replyFree: true,
}));

vi.mock("./admin-client", async () => {
  const { createFakeDb } = await import("./fake-db.test-helper");
  return {
    supabaseAdmin: () =>
      createFakeDb(h.tables as FakeTables, new Set(), (name, args) => {
        if (name === "claim_meta_reply") return { data: h.replyFree, error: null };
        if (name !== "intake_lead") return { error: null };
        const lead = args.p_lead as Record<string, unknown>;
        h.intakeCalls.push(lead);
        const leadId = h.closed && !lead.reopen ? null : "lead-1";
        return { data: { contact_id: "c-1", lead_id: leadId, created: h.intakeCalls.length === 1 }, error: null };
      }),
  };
});

vi.mock("./meta-send", () => ({
  engineSendText: vi.fn(async (a: { text: string }) => (h.sent.push(a.text), { whatsapp_message_id: "w1" })),
  engineSendMedia: vi.fn(async () => ({ whatsapp_message_id: "w2" })),
  engineSendInteractiveButtons: vi.fn(async (a: { bodyText: string; buttons: { title: string }[] }) => (
    h.sent.push(`${a.bodyText} [${a.buttons.map((b) => b.title).join(" | ")}]`), { whatsapp_message_id: "w3" })),
  engineSendInteractiveList: vi.fn(async () => ({ whatsapp_message_id: "w4" })),
}));

import { CALL_BACK_NOTE, prefilledText } from "@/admissions/lib/intake";
import { engineSendInteractiveButtons } from "./meta-send";
import { dispatchInboundToFlows } from "./engine";
import { getFlowTemplate } from "./templates";
import type { ParsedInbound } from "./types";

const ACCOUNT = "acct-1";
let seq = 0;
const send = (message: Record<string, string>, isFirstInboundMessage = false) =>
  dispatchInboundToFlows({
    accountId: ACCOUNT,
    userId: "u-1",
    contactId: "c-1",
    conversationId: "conv-1",
    message: { ...message, meta_message_id: `wamid.${++seq}` } as ParsedInbound,
    isFirstInboundMessage,
  });
const say = (text: string, first = false) => send({ kind: "text", text }, first);
const tap = (reply_id: string) => send({ kind: "interactive_reply", reply_id, reply_title: reply_id });
const run = () => h.tables.flow_runs.at(-1)!;
const callTasks = () => h.tables.lead_activity.filter((a) => a.kind === "call_task");

beforeEach(() => {
  const flow = getFlowTemplate("admissions_welcome")!;
  h.tables = {
    flows: [{ id: "flow-w", account_id: ACCOUNT, user_id: "u-1", status: "active", trigger_type: flow.trigger_type,
      trigger_config: flow.trigger_config, entry_node_id: flow.entry_node_id, fallback_policy: {}, created_at: "2026-11-26T00:00:00Z" }],
    flow_nodes: flow.nodes.map((n, i) => ({ id: `n${i}`, flow_id: "flow-w", ...n })),
    flow_runs: [],
    flow_run_events: [],
    contacts: [{ id: "c-1", account_id: ACCOUNT, phone_normalized: "919876543210" }],
    admissions_settings: [{ id: "camp-neev", account_id: ACCOUNT, kind: "campus", key: "neev", active: true, value: {} },
      { id: "camp-gurukul", account_id: ACCOUNT, kind: "campus", key: "gurukul", active: true, value: {} }],
    lead_activity: [],
  };
  h.intakeCalls = [];
  h.sent = [];
  h.closed = false;
  h.replyFree = true;
});

// The message Meta writes for a parent who presses "Chat on WhatsApp" after the ad form (ADR 0061).
describe("an ad form's own WhatsApp message", () => {
  const FORM = `Hello! I filled in your form and would like to know more about your business.

Which grade are you applying for?: Grades 1–5
When are you planning admission?: Upcoming intake
Where does your child study currently?: Test School
Full name: Asha Test
Phone number: +919876543210`;
  const chat = () => h.tables.conversations[0].ad_enquiry as Record<string, unknown> | null;
  beforeEach(() => {
    h.tables.accounts = [{ id: ACCOUNT, owner_user_id: "u-1" }];
    h.tables.conversations = [{ id: "conv-1", account_id: ACCOUNT, contact_id: "c-1", ad_enquiry: null }];
    Object.assign(h.tables, { leads: [], contact_notes: [], meta_leads: [] });
  });

  it("goes on the chat as the form, makes no lead, and opens the welcome menu once", async () => {
    await say(FORM, true);
    expect(chat()).toMatchObject({ on_lead: false, parent: "Asha Test", campus: "gurukul" });
    expect(JSON.stringify(chat())).not.toContain("9876543210");
    expect(h.tables.contact_notes).toHaveLength(1);
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toContain("[Request a call back | Visit the school | Online meeting]");
    expect(h.intakeCalls).toEqual([]);
    expect(h.tables.meta_leads).toEqual([expect.objectContaining({ status: "done", reply_error: null })]);
    expect(h.tables.meta_leads[0].leadgen_id).toMatch(/^0[0-9]{1,29}$/); // the table's check; Meta's own never start with 0
    await say("Thank you");
    expect(h.intakeCalls).toEqual([]);
  });

  it("is not greeted or filed again when the form came first and had its first WhatsApp", async () => {
    h.replyFree = false;
    // as Meta's API spells the same answers
    const filed = { at: new Date().toISOString(), answers: "which grade are you applying for?: grades_1–5; when are you planning admission?: upcoming_intake; where does your child study currently?: Test School; full name: Asha Test" };
    h.tables.conversations[0].ad_enquiry = filed;
    expect((await say(FORM, true)).consumed).toBe(true);
    expect(h.sent).toEqual([]);
    expect(chat()).toEqual(filed);
    expect(h.tables.contact_notes).toEqual([]);
    expect(h.intakeCalls).toEqual([]);
  });

  it("keeps the number typed on the form when they write from another", async () => {
    await say(FORM.replace("+919876543210", "98000 00001"), true);
    expect(JSON.stringify(h.tables.contact_notes)).toContain("phone on the form: 919800000001");
  });

  it("stays on the open lead of a family already with us", async () => {
    h.tables.leads = [{ id: "lead-1", contact_id: "c-1", exit: null, admitted_at: null }];
    await say(FORM);
    expect(chat()).toMatchObject({ on_lead: true });
    expect(h.intakeCalls.filter((c) => c.note)).toHaveLength(1);
  });

  it("still gets the menu when the form's own first WhatsApp had been refused", async () => {
    h.replyFree = false;
    h.tables.meta_leads = [{ leadgen_id: "1", contact_id: "c-1", reply_at: new Date().toISOString(), reply_error: "WhatsApp refused it" }];
    await say(FORM);
    expect(h.sent).toHaveLength(1);
    expect(h.tables.meta_leads[0]).toMatchObject({ reply_error: null });
    await say(FORM);
    expect(h.sent).toHaveLength(1);
  });

  it("asks staff to call when the menu does not go out", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(engineSendInteractiveButtons).mockRejectedValueOnce(new Error("refused"));
    await say(FORM, true);
    expect(JSON.stringify(h.tables.contact_notes)).toContain("Please call them");
    expect(h.tables.meta_leads[0]).toMatchObject({ reply_error: "the welcome menu did not go out" });
  });

  it("makes a lead when its answers can't be put on the chat", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.tables.accounts = [];
    await say(FORM, true);
    expect(h.sent).toHaveLength(1);
    expect(h.intakeCalls).toHaveLength(1);
  });

  it("leaves a parent's own words alone", async () => {
    for (const own of ["Hello, I filled out your form on the website last week. When can we visit?", "Hello! I filled in your form and would like to know more about your business."])
      await say(own);
    expect(chat()).toBeNull();
    expect(h.sent).toEqual([]);
    expect(h.intakeCalls).toHaveLength(2);
  });
});

describe("admissions welcome menu", () => {
  it("a scanned QR from a number we already know opens the menu, and the run knows the parent's number", async () => {
    const r = await say(prefilledText("gate_qr"));
    expect(r.consumed).toBe(true);
    expect(h.sent[0]).toContain("[Request a call back | Visit the school | Online meeting]");
    expect(run().vars).toEqual({ contact_phone: "919876543210" });
  });

  it("a plain message from a known number does not open it", async () => {
    expect((await say("Thank you!")).consumed).toBe(false);
    expect(h.sent).toEqual([]);
  });

  it("call back: the tap is kept, one call lands on Today, and the parent is promised 24 hours", async () => {
    await say("Hi", true);
    await tap("call_back");
    expect(run().vars).toMatchObject({ menu: "call_back" });
    expect(callTasks()).toEqual([expect.objectContaining({ lead_id: "lead-1", account_id: ACCOUNT, notes: CALL_BACK_NOTE })]);
    await say("Aarav Shah");
    expect(h.sent.at(-1)).toContain("Aarav Shah's birthday");
    await say("14/03/2022");
    expect(h.sent.at(-1)).toContain("within 24 hours");
    expect(callTasks()).toHaveLength(1); // intake ran on every message; still one call
    expect(h.intakeCalls.at(-1)).toMatchObject({ child: "Aarav Shah", child_dob: "2022-03-14" });
  });

  it("visit: the campus tap sets the campus and the link opens that campus's calendar for this family", async () => {
    await say("Hi", true);
    await tap("visit");
    await say("Aarav Shah");
    await say("14/03/2022");
    expect(h.sent.at(-1)).toContain("[Neev (Playgroup–KG) | Gurukul (Grade 1–5)]");
    await tap("neev");
    expect(h.sent.at(-1)).toContain(
      "https://cal.com/nimish-shah-zp0z89/school-visit-neev?attendeePhoneNumber=%2B919876543210&child-first-name=Aarav%20Shah");
    expect(h.intakeCalls.at(-1)).toMatchObject({ campus_id: "camp-neev" });
    expect(callTasks()).toEqual([]);
    expect(run().status).toBe("completed");
  });

  it("a family whose lead had closed asks for a call back: the lead reopens and the call lands on Today", async () => {
    h.closed = true;
    await say("Hello", true);
    await tap("call_back");
    expect(h.intakeCalls.at(-1)).toMatchObject({ reopen: true });
    expect(callTasks()).toHaveLength(1);
  });

  it("a QR scanned halfway through starts the menu again and is not taken as the child's name", async () => {
    await say("Hi", true);
    await tap("visit");
    const first = run();
    await say(prefilledText("gate_qr"));
    expect(first.status).toBe("cancelled");
    expect(run()).not.toBe(first);
    expect(h.sent.at(-1)).toContain("[Request a call back | Visit the school | Online meeting]");
    expect(h.intakeCalls.every((c) => c.child === undefined)).toBe(true);
  });

  it("the campus the parent taps wins over the campus the date of birth points to", async () => {
    h.tables.admissions_settings[1].value = { born_from: "2019-06-01", born_before: "2020-06-01" }; // Gurukul by date
    await say("Hi", true);
    await tap("visit");
    await say("Meera");
    await say("01/01/2020");
    await tap("neev");
    expect(h.intakeCalls.at(-1)).toMatchObject({ campus_id: "camp-neev" });
  });

  it("a name with & or # cannot break the booking link", async () => {
    await say("Hi", true);
    await tap("online");
    await say("Riya & Kabir #2");
    await say("01/06/2019");
    expect(h.sent.at(-1)).toContain("child-first-name=Riya%20%26%20Kabir%20%232");
  });

  it("online meeting: straight to the online calendar after the child's details", async () => {
    await say("Hi", true);
    await tap("online");
    await say("Meera");
    await say("01/06/2019");
    expect(h.sent.at(-1)).toContain("/online-meeting?attendeePhoneNumber=%2B919876543210&child-first-name=Meera");
    expect(callTasks()).toEqual([]);
  });
});
