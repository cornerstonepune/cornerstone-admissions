// admissions@ email (ADR 0054, migration 133): staff read their account's mail and change only tags, read and hidden;
// only the service role writes the mail itself; link_email_sender files a sender's emails under one family of the
// caller's own account and saves the address. Every test builds its own accounts inside tx(), which rolls back.
import { afterAll, describe, expect, it } from "vitest";

import { account, actAs, actAsSuperuser, contact, errorOf, member, sql, tx, type Tx } from "./db";

afterAll(() => sql.end());

let n = 0;
async function mail(t: Tx, accountId: string, party: string, extra: Record<string, unknown> = {}) {
  const [m] = await t`
    insert into email_messages ${t({
      account_id: accountId,
      gmail_id: `g-${n++}-${Math.random()}`,
      gmail_thread_id: "th-1",
      direction: "in",
      from_email: party,
      party_email: party,
      subject: "Admission enquiry",
      body_text: "Is there a seat in Nursery?",
      sent_at: new Date().toISOString(),
      ...extra,
    } as Record<string, string>)}
    returning id`;
  return m.id as string;
}

describe("email_messages", () => {
  it("a member reads their account's mail and not another's", () =>
    tx(async (t) => {
      const a = await account(t);
      const b = await account(t);
      await mail(t, a.accountId, "parent@example.com");
      await mail(t, b.accountId, "other@example.com");
      const viewer = await member(t, a.accountId, "viewer");
      await actAs(t, viewer);
      const rows = await t`select party_email from email_messages`;
      expect(rows.map((r) => r.party_email)).toEqual(["parent@example.com"]);
    }));

  it("staff can't insert mail or rewrite it; an agent may change tags, read and hidden", () =>
    tx(async (t) => {
      const a = await account(t);
      const id = await mail(t, a.accountId, "parent@example.com");
      const agent = await member(t, a.accountId, "agent");
      await actAs(t, agent);
      expect(
        await errorOf(t, (s) => s`insert into email_messages (account_id, gmail_id, gmail_thread_id, direction, from_email, party_email, sent_at)
          values (${a.accountId}, 'x', 'y', 'in', 'a@b.co', 'a@b.co', now())`),
      ).toMatchObject({ code: "42501" });
      expect(await errorOf(t, (s) => s`update email_messages set body_text = 'forged' where id = ${id}`)).toMatchObject({ code: "42501" });
      expect(await errorOf(t, (s) => s`update email_messages set party_email = 'evil@x.co' where id = ${id}`)).toMatchObject({ code: "42501" });
      await t`update email_messages set tags = ${["Fees"]}, read_at = now() where id = ${id}`;
      await actAsSuperuser(t);
      const [r] = await t`select tags, read_at is not null as read from email_messages where id = ${id}`;
      expect(r).toEqual({ tags: ["Fees"], read: true });
    }));

  it("a viewer can't change tags", () =>
    tx(async (t) => {
      const a = await account(t);
      const id = await mail(t, a.accountId, "parent@example.com");
      await actAs(t, await member(t, a.accountId, "viewer"));
      await t`update email_messages set tags = ${["Fees"]} where id = ${id}`;
      await actAsSuperuser(t);
      expect((await t`select tags from email_messages where id = ${id}`)[0].tags).toEqual([]);
    }));

  it("refuses an email filed under another family's or another account's conversation", () =>
    tx(async (t) => {
      const a = await account(t);
      const b = await account(t);
      const mine = await contact(t, a);
      const theirs = await contact(t, b);
      const [conv] = await t`insert into conversations (user_id, account_id, contact_id) values (${b.ownerId}, ${b.accountId}, ${theirs}) returning id`;
      expect(
        await errorOf(t, (s) => mail(s, a.accountId, "p@example.com", { contact_id: mine, conversation_id: conv.id })),
      ).toMatchObject({ code: "23514" });
      expect(await errorOf(t, (s) => mail(s, a.accountId, "p@example.com", { contact_id: mine }))).toMatchObject({ code: "23514" });
    }));

  it("link_email_sender files every email from that address, saves it on the parent and finds their chat", () =>
    tx(async (t) => {
      const a = await account(t);
      const parent = await contact(t, a);
      const [chat] = await t`insert into conversations (user_id, account_id, contact_id) values (${a.ownerId}, ${a.accountId}, ${parent}) returning id`;
      await mail(t, a.accountId, "rohan@example.com", { sent_at: "2026-12-10T04:00:00Z" });
      await mail(t, a.accountId, "rohan@example.com", { sent_at: "2026-12-11T04:00:00Z", subject: "Second" });
      await mail(t, a.accountId, "someone@example.com");
      const agent = await member(t, a.accountId, "agent");
      await actAs(t, agent);
      const [r] = await t`select public.link_email_sender(${"Rohan@Example.com "}, ${parent}) as c`;
      expect(r.c).toBe(chat.id);
      await actAsSuperuser(t);
      const filed = await t`select conversation_id, contact_id from email_messages where party_email = 'rohan@example.com'`;
      expect(filed).toHaveLength(2);
      expect(filed.every((f) => f.conversation_id === chat.id && f.contact_id === parent)).toBe(true);
      expect((await t`select conversation_id from email_messages where party_email = 'someone@example.com'`)[0].conversation_id).toBeNull();
      expect((await t`select email from contacts where id = ${parent}`)[0].email).toBe("rohan@example.com");
      const [c] = await t`select last_message_text, last_inbound_at from conversations where id = ${chat.id}`;
      expect(c.last_message_text).toBe("Second");
      expect(c.last_inbound_at).not.toBeNull();
    }));

  it("link_email_sender makes the chat when the family never wrote, and keeps an address already on file", () =>
    tx(async (t) => {
      const a = await account(t);
      const parent = await contact(t, a);
      await t`update contacts set email = 'kept@example.com' where id = ${parent}`;
      await mail(t, a.accountId, "new@example.com");
      await actAs(t, await member(t, a.accountId, "agent"));
      const [r] = await t`select public.link_email_sender('new@example.com', ${parent}) as c`;
      await actAsSuperuser(t);
      expect((await t`select contact_id from conversations where id = ${r.c}`)[0].contact_id).toBe(parent);
      expect((await t`select email from contacts where id = ${parent}`)[0].email).toBe("kept@example.com");
    }));

  it("link_email_sender saves a second parent's address as email2, and never replaces either one (migration 135)", () =>
    tx(async (t) => {
      const a = await account(t);
      const parent = await contact(t, a);
      await t`update contacts set email = 'priya@example.com' where id = ${parent}`;
      await mail(t, a.accountId, "rohan@example.com");
      await mail(t, a.accountId, "third@example.com");
      await actAs(t, await member(t, a.accountId, "agent"));
      await t`select public.link_email_sender('Rohan@Example.com', ${parent})`;
      await t`select public.link_email_sender('third@example.com', ${parent})`;
      await t`select public.link_email_sender('priya@example.com', ${parent})`;
      await actAsSuperuser(t);
      const [c] = await t`select email, email2 from contacts where id = ${parent}`;
      expect(c).toEqual({ email: "priya@example.com", email2: "rohan@example.com" });
      const filed = await t`select party_email from email_messages where contact_id = ${parent} order by party_email`;
      expect(filed.map((f) => f.party_email)).toEqual(["rohan@example.com", "third@example.com"]);
    }));

  it("link_email_sender refuses a viewer and another account's family", () =>
    tx(async (t) => {
      const a = await account(t);
      const b = await account(t);
      const theirs = await contact(t, b);
      const mine = await contact(t, a);
      await actAs(t, await member(t, a.accountId, "agent"));
      expect(await errorOf(t, (s) => s`select public.link_email_sender('x@example.com', ${theirs})`)).toMatchObject({ code: "42501" });
      await actAsSuperuser(t);
      await actAs(t, await member(t, a.accountId, "viewer"));
      expect(await errorOf(t, (s) => s`select public.link_email_sender('x@example.com', ${mine})`)).toMatchObject({ code: "42501" });
    }));
});
