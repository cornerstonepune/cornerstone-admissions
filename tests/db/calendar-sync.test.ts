// Meetings on the Google Calendar (ADR 0049, migration 130): only the service role writes the gcal_* columns, so staff
// can't point the cron at another event to delete it. Every test builds its own accounts inside tx(), which rolls back.
import { afterAll, describe, expect, it } from "vitest";

import { account, actAs, actAsSuperuser, lead, member, sql, tx } from "./db";

afterAll(() => sql.end());

describe("gcal columns on visits", () => {
  it("an agent's update and insert can't set them; the service role can", () =>
    tx(async (t) => {
      const a = await account(t);
      const { leadId } = await lead(t, a);
      const agent = await member(t, a.accountId, "agent");
      await actAs(t, agent);
      const [v] = await t`
        insert into visits (account_id, lead_id, starts_at, gcal_event_id, gcal_owner, gcal_synced_status)
        values (${a.accountId}, ${leadId}, '2026-12-20T05:00:00Z', 'evil', 'ours', 'booked') returning id`;
      await t`update visits set gcal_event_id = 'other', gcal_owner = 'ours', gcal_synced_status = 'booked', status = 'cancelled' where id = ${v.id}`;
      await actAsSuperuser(t);
      expect((await t`select gcal_event_id, gcal_owner, gcal_synced_status, status::text from visits where id = ${v.id}`)[0]).toEqual({
        gcal_event_id: null,
        gcal_owner: null,
        gcal_synced_status: null,
        status: "cancelled",
      });
      await t`set local role service_role`;
      await t`update visits set gcal_event_id = 'ev-1', gcal_owner = 'calcom', gcal_synced_status = 'booked' where id = ${v.id}`;
      await t`reset role`;
      expect((await t`select gcal_event_id, gcal_owner from visits where id = ${v.id}`)[0]).toEqual({ gcal_event_id: "ev-1", gcal_owner: "calcom" });
    }));
});
