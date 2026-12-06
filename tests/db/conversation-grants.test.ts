// Migration 127: whatever the database grants by default (hosted gives everything), staff end up with 125's rights only.
import { readFileSync } from "node:fs";
import { afterAll, expect, it } from "vitest";
import { account, lead, sql, tx } from "./db";

afterAll(() => sql.end());

it("leaves staff no way to write the job columns, even after hosted-style default grants", () =>
  tx(async (t) => {
    await t`grant all on public.lead_conversations to anon, authenticated`;
    await t.unsafe(readFileSync("supabase/migrations/127_conversation_grants.sql", "utf8"));
    const [r] = await t`
      select has_table_privilege('authenticated', 'public.lead_conversations', 'UPDATE') as upd,
             has_column_privilege('authenticated', 'public.lead_conversations', 'status', 'INSERT') as ins_status,
             has_column_privilege('authenticated', 'public.lead_conversations', 'provider_job_id', 'INSERT') as ins_job,
             has_column_privilege('authenticated', 'public.lead_conversations', 'typed_note', 'INSERT') as ins_note,
             has_table_privilege('anon', 'public.lead_conversations', 'SELECT') as anon_read`;
    expect(r).toEqual({ upd: false, ins_status: false, ins_job: false, ins_note: true, anon_read: false });
  }));

it("migration 129 leaves staff no way to write the review stamp, even after hosted-style default grants", () =>
  tx(async (t) => {
    await t`grant all on public.lead_conversations to anon, authenticated`;
    await t.unsafe(readFileSync("supabase/migrations/129_conversation_actions_review.sql", "utf8"));
    const [r] = await t`
      select has_table_privilege('authenticated', 'public.lead_conversations', 'UPDATE') as upd,
             has_column_privilege('authenticated', 'public.lead_conversations', 'actions_reviewed_at', 'INSERT') as ins_reviewed,
             has_column_privilege('authenticated', 'public.lead_conversations', 'follow_up', 'INSERT') as ins_follow_up,
             has_column_privilege('authenticated', 'public.lead_conversations', 'typed_note', 'INSERT') as ins_note,
             has_table_privilege('anon', 'public.lead_conversations', 'SELECT') as anon_read`;
    expect(r).toEqual({ upd: false, ins_reviewed: false, ins_follow_up: false, ins_note: true, anon_read: false });
  }));

it("migration 129 marks conversations already processed as reviewed (their tasks were made), and no others", () =>
  tx(async (t) => {
    const a = await account(t);
    const { leadId } = await lead(t, a);
    const add = async (status: string) =>
      (await t`insert into lead_conversations (account_id, lead_id, kind, typed_note, status)
               values (${a.accountId}, ${leadId}, 'note', 'x', ${status}) returning id`)[0].id as string;
    const done = await add("done");
    const open = await add("analysing");
    await t.unsafe(readFileSync("supabase/migrations/129_conversation_actions_review.sql", "utf8"));
    const rows = await t`select id, actions_reviewed_at is not null as reviewed from lead_conversations where id in (${done}, ${open})`;
    expect(Object.fromEntries(rows.map((r) => [r.id, r.reviewed]))).toEqual({ [done]: true, [open]: false });
  }));
