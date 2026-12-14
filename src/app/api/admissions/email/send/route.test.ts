// ADR 0054 · Sending an email from the portal: to one parent only, never from another account's thread, threaded under
// the email it answers, and never when the mailbox isn't connected.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFakeDb } from "@/lib/flows/fake-db.test-helper";

const h = vi.hoisted(() => ({ owner: { id: "a1", owner: "o1" } as { id: string; owner: string } | null, requireRole: vi.fn(), send: vi.fn(), get: vi.fn(), inserts: [] as Record<string, unknown>[], cfg: null as unknown }));
vi.mock("@/lib/auth/account", () => ({ requireRole: h.requireRole, toErrorResponse: vi.fn(() => new Response(null, { status: 500 })) }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: () => ({ success: true }), rateLimitResponse: vi.fn(), RATE_LIMITS: { adminAction: {} } }));
vi.mock("@/lib/automations/admin-client", () => ({
  supabaseAdmin: () => ({
    from: () => ({
      insert: (row: Record<string, unknown>) => {
        h.inserts.push(row);
        return { select: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) };
      },
    }),
  }),
}));
vi.mock("@/admissions/lib/email-sync", () => ({ bumpConversation: vi.fn(), mailboxAccount: async () => h.owner }));
vi.mock("@/admissions/lib/gmail", async (orig) => ({
  ...(await orig<typeof import("@/admissions/lib/gmail")>()),
  mailboxConfig: () => h.cfg,
  Gmail: { connect: async () => ({ send: h.send, get: h.get }) },
}));

import { POST } from "./route";

const E = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const post = (body: unknown) => POST(new Request("http://test", { method: "POST", body: JSON.stringify(body) }));
const CFG = { clientEmail: "sa", privateKey: "k", mailbox: "admissions@cornerstoneschool.in", fromName: "Cornerstone Admissions" };
const email = (over: Record<string, unknown> = {}) => ({
  id: E,
  account_id: "a1",
  conversation_id: C,
  contact_id: "p1",
  gmail_thread_id: "thread-9",
  rfc_message_id: "<orig@gmail.com>",
  party_email: "priya@gmail.com",
  from_name: "Priya",
  direction: "in",
  subject: "Documents",
  sent_at: "2026-12-11T05:00:00Z",
  ...over,
});

/** The family's thread: the parent, with the addresses saved on them (migration 135: a second parent's). */
const family = (email: string | null = "priya@gmail.com", email2: string | null = null) => ({
  id: C,
  account_id: "a1",
  contact: { id: "p1", name: "Priya", email, email2 },
});

beforeEach(() => {
  h.cfg = CFG;
  h.owner = { id: "a1", owner: "o1" };
  h.inserts.length = 0;
  h.send.mockReset().mockResolvedValue({ id: "sent-1", threadId: "thread-9" });
  h.requireRole.mockReset();
});

describe("POST /api/admissions/email/send", () => {
  it("sends nothing when the mailbox isn't connected", async () => {
    h.cfg = null;
    h.requireRole.mockResolvedValueOnce({ supabase: createFakeDb({}), accountId: "a1", userId: "u1" });
    expect((await post({ conversation_id: C, text: "Hello" })).status).toBe(503);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("refuses an empty email", async () => {
    h.requireRole.mockResolvedValueOnce({ supabase: createFakeDb({}), accountId: "a1", userId: "u1" });
    expect((await post({ conversation_id: C, text: "  " })).status).toBe(400);
  });

  it("replies to the parent only, in the same Gmail thread, and stores it as sent by this staff member", async () => {
    h.requireRole.mockResolvedValueOnce({ supabase: createFakeDb({ email_messages: [email()], conversations: [family()] }), accountId: "a1", userId: "u1" });
    const res = await post({ conversation_id: C, reply_to_id: E, text: "Yes, the Aadhaar copy too." });
    expect(res.status).toBe(201);
    const [raw, thread] = h.send.mock.calls[0];
    expect(thread).toBe("thread-9");
    expect(raw).toMatch(/^To: Priya <priya@gmail.com>$/m);
    expect(raw).toMatch(/^Subject: Re: Documents$/m);
    expect(raw).toMatch(/^In-Reply-To: <orig@gmail.com>$/m);
    expect(h.inserts[0]).toMatchObject({ direction: "out", party_email: "priya@gmail.com", sent_by: "u1", conversation_id: C });
  });

  it("never sends from another account's email, or another family's thread", async () => {
    h.requireRole.mockResolvedValueOnce({ supabase: createFakeDb({ email_messages: [email({ account_id: "other" })] }), accountId: "a1", userId: "u1" });
    expect((await post({ reply_to_id: E, text: "Hi" })).status).toBe(404);
    h.requireRole.mockResolvedValueOnce({ supabase: createFakeDb({ email_messages: [email({ conversation_id: "x" })] }), accountId: "a1", userId: "u1" });
    expect((await post({ conversation_id: C, reply_to_id: E, text: "Hi" })).status).toBe(409);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("refuses an account that doesn't own the mailbox", async () => {
    h.owner = { id: "other", owner: "o2" };
    h.requireRole.mockResolvedValueOnce({ supabase: createFakeDb({ email_messages: [email()], conversations: [family()] }), accountId: "a1", userId: "u1" });
    expect((await post({ conversation_id: C, reply_to_id: E, text: "Hi" })).status).toBe(403);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("never sends to a list hidden in the family's address", async () => {
    const conv = { id: C, account_id: "a1", contact: { id: "p1", name: "P", email: "a@x.com, b@y.com" } };
    h.requireRole.mockResolvedValueOnce({ supabase: createFakeDb({ email_messages: [], conversations: [conv] }), accountId: "a1", userId: "u1" });
    expect((await post({ conversation_id: C, subject: "Hello", text: "Hi" })).status).toBe(422);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("sends the first email to a typed address for a family with none on file, then saves it to the family", async () => {
    const contacts = [{ id: "p1", name: "Priya", email: null as string | null }];
    const conv = { id: C, account_id: "a1", contact: contacts[0] };
    h.requireRole.mockResolvedValueOnce({ supabase: createFakeDb({ email_messages: [], conversations: [conv], contacts }), accountId: "a1", userId: "u1" });
    const res = await post({ conversation_id: C, subject: "Visit", text: "Hello", to: " Priya@Gmail.com " });
    expect(res.status).toBe(201);
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.inserts[0]).toMatchObject({ party_email: "priya@gmail.com", to_emails: ["priya@gmail.com"], conversation_id: C });
    expect(contacts[0].email).toBe("priya@gmail.com");
  });

  it("refuses an address not saved on the family once it has one, and changes nothing", async () => {
    const contacts = [{ id: "p1", name: "Priya", email: "priya@gmail.com", email2: null }];
    const conv = { id: C, account_id: "a1", contact: contacts[0] };
    h.requireRole.mockResolvedValueOnce({ supabase: createFakeDb({ email_messages: [], conversations: [conv], contacts }), accountId: "a1", userId: "u1" });
    expect((await post({ conversation_id: C, subject: "Visit", text: "Hello", to: "someone@else.com" })).status).toBe(422);
    expect(h.send).not.toHaveBeenCalled();
    expect(contacts[0].email).toBe("priya@gmail.com");
  });

  it("sends one email to both parents when both are picked", async () => {
    h.requireRole.mockResolvedValueOnce({
      supabase: createFakeDb({ email_messages: [], conversations: [family("priya@gmail.com", "rohan@gmail.com")] }),
      accountId: "a1",
      userId: "u1",
    });
    const res = await post({ conversation_id: C, subject: "Visit", text: "Hello", to: ["priya@gmail.com", "Rohan@Gmail.com"] });
    expect(res.status).toBe(201);
    expect(h.send).toHaveBeenCalledTimes(1);
    const [raw] = h.send.mock.calls[0];
    expect(raw).toMatch(/^To: Priya <priya@gmail.com>, rohan@gmail.com$/m);
    expect(h.inserts[0]).toMatchObject({ party_email: "priya@gmail.com", to_emails: ["priya@gmail.com", "rohan@gmail.com"] });
  });

  it("replies to the email under it and copies the other parent, never anyone else", async () => {
    h.requireRole.mockResolvedValueOnce({
      supabase: createFakeDb({ email_messages: [email()], conversations: [family("priya@gmail.com", "rohan@gmail.com")] }),
      accountId: "a1",
      userId: "u1",
    });
    const form = new FormData();
    form.set("conversation_id", C);
    form.set("reply_to_id", E);
    form.set("text", "Both of you, please.");
    form.append("to", "priya@gmail.com");
    form.append("to", "rohan@gmail.com");
    expect((await POST(new Request("http://test", { method: "POST", body: form }))).status).toBe(201);
    expect(h.send.mock.calls[0][0]).toMatch(/^To: Priya <priya@gmail.com>, rohan@gmail.com$/m);
    expect(h.send.mock.calls[0][0]).toMatch(/^Subject: Re: Documents$/m);

    h.requireRole.mockResolvedValueOnce({
      supabase: createFakeDb({ email_messages: [email()], conversations: [family("priya@gmail.com", "rohan@gmail.com")] }),
      accountId: "a1",
      userId: "u1",
    });
    const res = await post({ conversation_id: C, reply_to_id: E, text: "Hi", to: ["priya@gmail.com", "stranger@x.com"] });
    expect(res.status).toBe(422);
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it("refuses a typed list or a missing address, and sends nothing", async () => {
    for (const to of ["a@x.com, b@y.com", ""]) {
      const conv = { id: C, account_id: "a1", contact: { id: "p1", name: "P", email: null } };
      h.requireRole.mockResolvedValueOnce({ supabase: createFakeDb({ email_messages: [], conversations: [conv] }), accountId: "a1", userId: "u1" });
      expect((await post({ conversation_id: C, subject: "Hi", text: "Hi", to })).status).toBe(422);
    }
    expect(h.send).not.toHaveBeenCalled();
  });

  it("attaches files sent as form data, and stores Gmail's ids for them", async () => {
    h.get.mockReset().mockResolvedValue({
      id: "sent-1",
      threadId: "thread-9",
      payload: { mimeType: "multipart/mixed", parts: [{ mimeType: "application/pdf", filename: "fees.pdf", body: { attachmentId: "g-att", size: 9 } }] },
    });
    h.requireRole.mockResolvedValueOnce({ supabase: createFakeDb({ email_messages: [email()], conversations: [family()] }), accountId: "a1", userId: "u1" });
    const form = new FormData();
    form.set("conversation_id", C);
    form.set("reply_to_id", E);
    form.set("text", "Fee sheet attached.");
    form.append("files", new File(["%PDF-1.4"], "fees.pdf", { type: "application/pdf" }));
    const res = await POST(new Request("http://test", { method: "POST", body: form }));
    expect(res.status).toBe(201);
    const [raw] = h.send.mock.calls[0];
    expect(raw).toMatch(/Content-Type: multipart\/mixed; boundary=/);
    expect(raw).toContain('filename="fees.pdf"');
    expect(h.inserts[0]).toMatchObject({ attachments: [{ id: "g-att", filename: "fees.pdf" }] });
  });

  it("refuses files over 4 MB together, before anything is sent", async () => {
    h.requireRole.mockResolvedValueOnce({ supabase: createFakeDb({ email_messages: [email()], conversations: [family()] }), accountId: "a1", userId: "u1" });
    const form = new FormData();
    form.set("conversation_id", C);
    form.set("text", "Big");
    form.append("files", new File([new Uint8Array(4_100_000)], "scan.pdf", { type: "application/pdf" }));
    expect((await POST(new Request("http://test", { method: "POST", body: form }))).status).toBe(413);
    expect(h.send).not.toHaveBeenCalled();
  });
});
