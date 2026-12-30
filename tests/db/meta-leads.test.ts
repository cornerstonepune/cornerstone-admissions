// ADR 0061 · meta_leads: the server alone reads and writes it, a lead is worked by one worker at a time and retried with
// growing waits, and a family gets the first WhatsApp once.
import { afterAll, describe, expect, it } from "vitest";
import { type Account, type Tx, account, actAs, contact, errorOf, member, sql, tx } from "./db";

afterAll(() => sql.end());

const add = (t: Tx, a: Account, id: string, contactId: string | null = null) =>
  t`insert into meta_leads (leadgen_id, account_id, contact_id) values (${id}, ${a.accountId}, ${contactId})`;
const claim = async (t: Tx, id: string) => (await t`select * from claim_meta_leads(${id})`).length;
const reply = async (t: Tx, id: string) => (await t`select claim_meta_reply(${id}) as ok`)[0].ok as boolean;

describe("meta_leads (ADR 0061)", () => {
  it("is closed to signed-in users and visitors", () =>
    tx(async (t) => {
      const a = await account(t);
      await add(t, a, "1");
      const admin = await member(t, a.accountId, "admin");
      for (const who of [admin, null]) {
        await actAs(t, who);
        expect(await errorOf(t, (s) => s`select * from meta_leads`)).toMatchObject({ code: "42501" });
        expect(await errorOf(t, (s) => s`select * from claim_meta_leads()`)).toMatchObject({ code: "42501" });
        expect(await errorOf(t, (s) => s`select claim_meta_reply('1')`)).toMatchObject({ code: "42501" });
        await t.unsafe("reset role");
      }
    }));

  it("gives a lead to one worker, and back after a failure or a dead worker", () =>
    tx(async (t) => {
      const a = await account(t);
      await add(t, a, "1");
      expect(await claim(t, "1")).toBe(1);
      expect(await claim(t, "1")).toBe(0);
      await t`update meta_leads set claimed_at = now() - interval '11 minutes'`; // the worker died
      expect(await claim(t, "1")).toBe(1);
      await t`update meta_leads set status = 'pending'`; // tries = 2: waits 10 minutes
      expect(await claim(t, "1")).toBe(0);
      await t`update meta_leads set claimed_at = now() - interval '10 minutes'`;
      expect(await claim(t, "1")).toBe(1);
      await t`update meta_leads set status = 'done', claimed_at = now() - interval '9 days'`;
      expect(await claim(t, "1")).toBe(0);
    }));

  it("allows one first WhatsApp per lead, and per family in 7 days", () =>
    tx(async (t) => {
      const a = await account(t);
      const [c, other] = [await contact(t, a), await contact(t, a)];
      await add(t, a, "1", c);
      await add(t, a, "2", c);
      await add(t, a, "3", other);
      await add(t, a, "4"); // not a family yet
      expect(await reply(t, "1")).toBe(true);
      expect(await reply(t, "1")).toBe(false);
      expect(await reply(t, "2")).toBe(false);
      expect(await reply(t, "3")).toBe(true);
      expect(await reply(t, "4")).toBe(false);
      await t`update meta_leads set reply_at = now() - interval '8 days' where leadgen_id = '1'`;
      expect(await reply(t, "2")).toBe(true);
      expect(await reply(t, "1")).toBe(false);
    }));

  it("finds or makes the family from its number, changing nothing and making no lead", () =>
    tx(async (t) => {
      const a = await account(t);
      const find = async (phone: string, name: string) =>
        (await t`select ad_contact(${a.accountId}, ${phone}, ${name}) as id`)[0].id as string;
      const made = await find("919800000001", "Asha");
      expect(await find("919800000001", "Someone else")).toBe(made);
      expect(await t`select phone, name from contacts where id = ${made}`).toMatchObject([{ phone: "+919800000001", name: "Asha" }]);
      const [old] = await t`insert into contacts (account_id, user_id, phone) values (${a.accountId}, ${a.ownerId}, '9800000002') returning id`;
      expect(await find("919800000002", "Ravi")).toBe(old.id); // saved without 91
      expect(await t`select 1 from leads where account_id = ${a.accountId}`).toHaveLength(0);
      expect(await errorOf(t, (s) => s`select ad_contact(${a.accountId}, 'abc')`)).toMatchObject({ code: "22023" });
      await actAs(t, await member(t, a.accountId, "admin"));
      expect(await errorOf(t, (s) => s`select ad_contact(${a.accountId}, '919800000003')`)).toMatchObject({ code: "42501" });
    }));
});
