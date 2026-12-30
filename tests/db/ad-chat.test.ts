// ADR 0061 · the form and the "Chat on WhatsApp" message a parent sends after it share one claim, so a family gets one
// first WhatsApp whichever comes first. The message's own row is made with an id starting with 0 (ad-chat.ts).
import { afterAll, expect, it } from "vitest";
import { account, contact, sql, tx } from "./db";

afterAll(() => sql.end());

it.each([
  ["the message first", "0309485009821345068724781055", "9007199254740993"],
  ["the form first", "9007199254740993", "0309485009821345068724781055"],
])("one first reply with %s, and the message's row is never worked as a form", (_, first, second) =>
  tx(async (t) => {
    const a = await account(t);
    const c = await contact(t, a);
    for (const id of [first, second])
      await t`insert into meta_leads (leadgen_id, account_id, contact_id, status) values (${id}, ${a.accountId}, ${c}, ${id[0] === "0" ? "done" : "pending"})`;
    const claim = async (id: string) => (await t`select claim_meta_reply(${id}) as ok`)[0].ok;
    expect(await claim(first)).toBe(true);
    expect(await claim(second)).toBe(false);
    expect((await t`select * from claim_meta_leads()`).map((r) => r.leadgen_id)).toEqual(["9007199254740993"]);
  }),
);
