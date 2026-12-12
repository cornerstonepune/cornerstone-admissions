// ADR 0055 · console_handovers: staff of the account read their handovers; only the portal's server writes them; only an
// admitted lead of the same account is handed over; a sent handover's form is final.
import { afterAll, describe, expect, it } from "vitest";
import { account, actAs, actAsSuperuser, errorOf, lead, member, sql, tx } from "./db";

afterAll(() => sql.end());

const FORM = { child: { first: "A", last: "B", birthday: "2022-01-01" } };

describe("console_handovers (ADR 0055)", () => {
  it("lets members of the account read, and no signed-in user write", () =>
    tx(async (t) => {
      const a = await account(t);
      const { leadId } = await lead(t, a);
      await t`update leads set admitted_at = now() where id = ${leadId}`;
      await t`insert into console_handovers (lead_id, account_id, form) values (${leadId}, ${a.accountId}, ${t.json(FORM)})`;
      const agent = await member(t, a.accountId, "agent");
      const other = await account(t);
      const stranger = await member(t, other.accountId, "admin");

      await actAs(t, agent);
      expect(await t`select lead_id from console_handovers`).toHaveLength(1);
      expect(await errorOf(t, (s) => s`update console_handovers set status = 'sent', sent_at = now()`)).toMatchObject({ code: "42501" });
      expect(await errorOf(t, (s) => s`delete from console_handovers`)).toMatchObject({ code: "42501" });
      await actAsSuperuser(t);
      await actAs(t, stranger);
      expect(await t`select lead_id from console_handovers`).toHaveLength(0);
    }));

  it("refuses a lead that is not admitted, or of another account", () =>
    tx(async (t) => {
      const a = await account(t);
      const other = await account(t);
      const { leadId } = await lead(t, a);
      expect(
        await errorOf(t, (s) => s`insert into console_handovers (lead_id, account_id, form) values (${leadId}, ${a.accountId}, ${s.json(FORM)})`),
      ).toMatchObject({ code: "23514" });
      await t`update leads set admitted_at = now() where id = ${leadId}`;
      expect(
        await errorOf(t, (s) => s`insert into console_handovers (lead_id, account_id, form) values (${leadId}, ${other.accountId}, ${s.json(FORM)})`),
      ).toMatchObject({ code: "23514" });
    }));

  it("keeps a sent handover's form final", () =>
    tx(async (t) => {
      const a = await account(t);
      const { leadId } = await lead(t, a);
      await t`update leads set admitted_at = now() where id = ${leadId}`;
      await t`insert into console_handovers (lead_id, account_id, form, status, sent_at) values (${leadId}, ${a.accountId}, ${t.json(FORM)}, 'sent', now())`;
      expect(
        await errorOf(t, (s) => s`update console_handovers set form = ${s.json({ ...FORM, year: "x" })} where lead_id = ${leadId}`),
      ).toMatchObject({ code: "23514" });
      expect(await errorOf(t, (s) => s`update console_handovers set status = 'sent', sent_at = null where lead_id = ${leadId}`)).toMatchObject({
        code: "23514",
      });
    }));
});
