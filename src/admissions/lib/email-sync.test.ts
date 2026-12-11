// ADR 0054 · Which address is the parent's on an email, what is stored, and that the sync is off until set up.
import { describe, expect, it } from "vitest";
import { isNoise, partyOf, rowFor, runEmailSync } from "./email-sync";
import type { ParsedEmail } from "./email-parse";

const MAILBOX = "admissions@cornerstoneschool.in";
const base: ParsedEmail = {
  gmailId: "m1",
  threadId: "t1",
  rfcMessageId: "<a@b>",
  references: null,
  from: { name: "Priya", email: "priya@gmail.com" },
  to: [{ name: null, email: MAILBOX }],
  cc: [],
  subject: "Fee for KG2",
  body: "Is UPI fine?",
  quoted: null,
  attachments: [],
  sentAt: "2026-12-11T05:00:00.000Z",
  labels: ["INBOX"],
  automated: false,
};

describe("partyOf", () => {
  it("is the sender of mail in, and the first other recipient of mail out", () => {
    expect(partyOf(base, MAILBOX)).toEqual({ direction: "in", party: "priya@gmail.com" });
    const out = { ...base, from: { name: null, email: MAILBOX }, to: [{ name: null, email: "meera@x.in" }] };
    expect(partyOf(out, MAILBOX)).toEqual({ direction: "out", party: "meera@x.in" });
    expect(partyOf({ ...out, to: [{ name: null, email: MAILBOX }] }, MAILBOX)).toBeNull();
  });
});

describe("rowFor", () => {
  it("tags mail in, starts it unread; mail out is read and untagged", () => {
    expect(rowFor(base, "acc", "in", "priya@gmail.com")).toMatchObject({ tags: ["Fees"], read_at: null, party_email: "priya@gmail.com" });
    expect(rowFor(base, "acc", "out", "priya@gmail.com")).toMatchObject({ tags: [], read_at: base.sentAt });
  });
});

it("does nothing until the mailbox is set up", async () => {
  expect(await runEmailSync(new Date(), fetch, null)).toMatchObject({ stored: 0, skipped: "not configured" });
});

describe("isNoise", () => {
  it("hides system senders, list mail and the school's own staff; a parent's mail stays", () => {
    const person = { automated: false };
    expect(isNoise(person, "priya@gmail.com", MAILBOX)).toBe(false);
    expect(isNoise(person, "info@priyas-bakery.in", MAILBOX)).toBe(false);
    expect(isNoise(person, "mail-noreply@google.com", MAILBOX)).toBe(true);
    expect(isNoise(person, "no-reply@cal.com", MAILBOX)).toBe(true);
    expect(isNoise(person, "newsletter@timesinternet.in", MAILBOX)).toBe(true);
    expect(isNoise(person, "akanksha@cornerstoneschool.in", MAILBOX)).toBe(true);
    expect(isNoise({ automated: true }, "aryan.fotedar@timesinternet.in", MAILBOX)).toBe(true);
  });
});
