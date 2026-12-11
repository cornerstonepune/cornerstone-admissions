// Phone alerts (ADR 0051, migration 132): a staff member sees and removes only their own devices.
import { afterAll, describe, expect, it } from "vitest";

import { account, actAs, actAsSuperuser, errorOf, member, sql, tx } from "./db";

afterAll(() => sql.end());

describe("push_subscriptions", () => {
  it("own rows only: another member's device is invisible and can't be deleted or written as them", () =>
    tx(async (t) => {
      const a = await account(t);
      const me = await member(t, a.accountId, "agent");
      const other = await member(t, a.accountId, "agent");
      await t`insert into push_subscriptions (account_id, user_id, endpoint, p256dh, auth)
              values (${a.accountId}, ${other}, 'https://push.example/other', 'k', 'a')`;
      await actAs(t, me);
      expect(await t`select * from push_subscriptions`).toHaveLength(0);
      await t`delete from push_subscriptions`;
      const err = await errorOf(t, (s) => s`insert into push_subscriptions (account_id, user_id, endpoint, p256dh, auth)
              values (${a.accountId}, ${other}, 'https://push.example/x', 'k', 'a')`);
      expect(err?.code).toBe("42501");
      await t`insert into push_subscriptions (account_id, user_id, endpoint, p256dh, auth)
              values (${a.accountId}, ${me}, 'https://push.example/mine', 'k', 'a')`;
      expect(await t`select endpoint from push_subscriptions`).toEqual([{ endpoint: "https://push.example/mine" }]);
      await actAsSuperuser(t);
      expect((await t`select count(*)::int n from push_subscriptions`)[0].n).toBe(2);
    }));
});
