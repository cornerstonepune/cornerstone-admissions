// ADR 0054 · Which address is the parent's on an email, what is stored, and that the sync is off until set up.
import { describe, expect, it } from "vitest";
import { contactFor, isNoise, partyOf, rowFor, runEmailSync } from "./email-sync";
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
  it("hides system senders and list mail; a parent's mail, and staff forwarding one, stay", () => {
    const person = { automated: false };
    expect(isNoise(person, "priya@gmail.com")).toBe(false);
    expect(isNoise(person, "info@priyas-bakery.in")).toBe(false);
    expect(isNoise(person, "news.reader@gmail.com")).toBe(false);
    expect(isNoise(person, "akanksha@cornerstoneschool.in")).toBe(false);
    expect(isNoise(person, "mail-noreply@google.com")).toBe(true);
    expect(isNoise(person, "no-reply@cal.com")).toBe(true);
    expect(isNoise({ automated: true }, "aryan.fotedar@timesinternet.in")).toBe(true);
  });
});

describe("contactFor", () => {
  // a stub of the one query: contacts of the account whose column matches the address, case ignored
  const db = (rows: { id: string; email: string | null; email2: string | null }[]) => ({
    from: () => {
      let column = "";
      let value = "";
      const q = {
        select: () => q,
        eq: () => q,
        ilike: (c: string, v: string) => ((column = c), (value = v.toLowerCase()), q),
        order: () => q,
        limit: async () => ({ data: rows.filter((r) => (r as Record<string, string | null>)[column]?.toLowerCase() === value), error: null }),
      };
      return q;
    },
  });

  it("files mail from either parent under the family (migration 135)", async () => {
    const family = [{ id: "p1", email: "priya@gmail.com", email2: "rohan@gmail.com" }];
    expect(await contactFor(db(family) as never, "acc", "priya@gmail.com")).toBe("p1");
    expect(await contactFor(db(family) as never, "acc", "Rohan@Gmail.com")).toBe("p1");
    expect(await contactFor(db(family) as never, "acc", "someone@x.in")).toBeNull();
    expect(await contactFor(db([{ id: "p2", email: "*@gmail.com", email2: null }]) as never, "acc", "*@gmail.com")).toBeNull();
  });
});
