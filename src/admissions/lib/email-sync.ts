// admissions@ into the portal (ADR 0054). The automations cron (pg_cron, every 5 minutes) calls runEmailSync: it reads
// new mail from Gmail, files each email under the family whose address it is (their conversation, the same thread as
// their WhatsApp chat), and leaves the rest "Not linked" for staff to link. Mail sent from Gmail itself (not the portal)
// comes in too, as "out". Idempotent: a Gmail message id is stored once (unique per account). Never throws.
import { supabaseAdmin } from "@/lib/automations/admin-client";
import { parseGmailMessage, type ParsedEmail } from "./email-parse";
import { tagEmail } from "./email-tags";
import { Gmail, mailboxConfig, type MailboxConfig } from "./gmail";

type Fetch = typeof fetch;
type Db = ReturnType<typeof supabaseAdmin>;

/** New emails stored per run; the rest wait for the next run (5 minutes). */
export const BATCH = 40;
/** The first run brings in this much history, so families' recent emails are there on day one. */
export const FIRST_RUN_DAYS = 60;
/** Gmail's search: no spam, bin, drafts, or Gmail's promotions/social/updates/forums tabs. */
export const SEARCH = "-in:spam -in:trash -in:draft -category:promotions -category:social -category:updates -category:forums";
/** Machine senders never reach the Inbox. */
// Senders that are systems, not people: no-reply anywhere in the name, or a role box that only sends.
// (Newsletters are caught by their List-Id / Precedence headers, not by name.)
const MACHINE = /(^|[+._-])(no-?reply|do-?not-?reply)([+._-]|@)|^(mailer-daemon|postmaster|bounces?)([+._-]|@)/i;

/**
 * Mail no family sent: a system sender or a list/bulk mailing. Stored, but hidden. Mail from the school's own staff
 * stays visible (a forwarded parent email, a website form): staff press "Not a parent" when it isn't one.
 */
export function isNoise(e: Pick<ParsedEmail, "automated">, party: string): boolean {
  return e.automated || MACHINE.test(party);
}

export interface EmailRun {
  stored: number;
  filed: number;
  linkedLater: number;
  skipped?: string;
  error?: string;
}

/** The account the mailbox belongs to: ADMISSIONS_ACCOUNT_ID, else the only account there is. */
export async function mailboxAccount(db: Db, env: NodeJS.ProcessEnv): Promise<{ id: string; owner: string } | null> {
  const want = env.ADMISSIONS_ACCOUNT_ID?.trim();
  const q = db.from("accounts").select("id, owner_user_id").limit(2);
  const { data, error } = want ? await q.eq("id", want) : await q;
  if (error) throw new Error(error.message);
  if (!data || data.length !== 1) return null;
  return { id: data[0].id as string, owner: data[0].owner_user_id as string };
}

/** The parent's address on an email: its sender when it came in, its first other recipient when we sent it. */
export function partyOf(e: ParsedEmail, mailbox: string): { direction: "in" | "out"; party: string } | null {
  if (!e.from) return null;
  if (e.from.email !== mailbox) return { direction: "in", party: e.from.email };
  const other = [...e.to, ...e.cc].find((a) => a.email !== mailbox);
  return other ? { direction: "out", party: other.email } : null;
}

export function rowFor(e: ParsedEmail, accountId: string, direction: "in" | "out", party: string) {
  return {
    account_id: accountId,
    gmail_id: e.gmailId,
    gmail_thread_id: e.threadId,
    rfc_message_id: e.rfcMessageId,
    direction,
    from_email: e.from!.email,
    from_name: e.from!.name,
    party_email: party,
    to_emails: e.to.map((a) => a.email),
    cc_emails: e.cc.map((a) => a.email),
    subject: e.subject.slice(0, 500),
    body_text: e.body.slice(0, 50_000),
    quoted_text: e.quoted ? e.quoted.slice(0, 50_000) : null,
    attachments: e.attachments,
    tags: direction === "in" ? tagEmail(e.subject, e.body) : [],
    sent_at: e.sentAt,
    // what came in before this mailbox was linked is not news: only mail from the last day starts unread
    read_at: direction === "out" ? e.sentAt : null,
  };
}

/** The family (contact) whose address this is, in this account: either parent's (email, then email2, migration 135).
 * Oldest first when two share an address. */
export async function contactFor(db: Db, accountId: string, email: string): Promise<string | null> {
  if (email.includes("*")) return null; // PostgREST reads * in ilike as a wildcard: such a sender is linked by hand
  const pattern = email.replace(/[\\%_]/g, (c) => `\\${c}`);
  for (const column of ["email", "email2"]) {
    const { data, error } = await db
      .from("contacts")
      .select("id")
      .eq("account_id", accountId)
      .ilike(column, pattern)
      .order("created_at", { ascending: true })
      .limit(1);
    if (error) throw new Error(error.message);
    const id = data?.[0]?.id as string | undefined;
    if (id) return id;
  }
  return null;
}

/** The family's one conversation (as the webhook keeps it), made now when they have never written. */
export async function conversationFor(db: Db, accountId: string, owner: string, contactId: string): Promise<string> {
  const find = async () => {
    const { data, error } = await db
      .from("conversations")
      .select("id")
      .eq("account_id", accountId)
      .eq("contact_id", contactId)
      .order("created_at", { ascending: true })
      .limit(1);
    if (error) throw new Error(error.message);
    return (data?.[0]?.id as string | undefined) ?? null;
  };
  const existing = await find();
  if (existing) return existing;
  const { data, error } = await db
    .from("conversations")
    .insert({ account_id: accountId, user_id: owner, contact_id: contactId })
    .select("id")
    .maybeSingle();
  if (data?.id) return data.id as string;
  const raced = await find();
  if (raced) return raced;
  throw new Error(error?.message ?? "could not make the conversation");
}

/** The thread in the Inbox list shows the newest email, counts it unread, and waits for a reply when it came in. */
export async function bumpConversation(
  db: Db,
  conversationId: string,
  e: { direction: "in" | "out"; subject: string; sent_at: string; unread: boolean },
) {
  const { data: c, error } = await db
    .from("conversations")
    .select("last_message_at, last_inbound_at, last_reply_at, unread_count, status")
    .eq("id", conversationId)
    .maybeSingle();
  if (error || !c) throw new Error(error?.message ?? "conversation gone");
  const later = (a: string | null, b: string) => (!a || Date.parse(a) < Date.parse(b) ? b : a);
  const patch: Record<string, unknown> = {};
  if (!c.last_message_at || Date.parse(c.last_message_at) < Date.parse(e.sent_at)) {
    patch.last_message_at = e.sent_at;
    patch.last_message_text = e.subject || "(no subject)";
  }
  if (e.direction === "in") {
    patch.last_inbound_at = later(c.last_inbound_at, e.sent_at);
    if (e.unread) patch.unread_count = (c.unread_count ?? 0) + 1;
    if (c.status === "closed") patch.status = "open";
  } else {
    patch.last_reply_at = later(c.last_reply_at, e.sent_at);
  }
  if (Object.keys(patch).length) {
    const { error: e2 } = await db.from("conversations").update(patch).eq("id", conversationId);
    if (e2) throw new Error(e2.message);
  }
}

export async function runEmailSync(
  now: Date = new Date(),
  fetchImpl: Fetch = fetch,
  cfg: MailboxConfig | null = mailboxConfig(),
  env: NodeJS.ProcessEnv = process.env,
): Promise<EmailRun> {
  const run: EmailRun = { stored: 0, filed: 0, linkedLater: 0 };
  if (!cfg) return { ...run, skipped: "not configured" };
  const db = supabaseAdmin();
  try {
    const account = await mailboxAccount(db, env);
    if (!account) return { ...run, skipped: "no single account (set ADMISSIONS_ACCOUNT_ID)" };

    // 1. Mail since the newest we hold (an hour's overlap: Gmail's `after:` is by day on some mail), else 60 days.
    const { data: newest, error: ne } = await db
      .from("email_messages")
      .select("sent_at")
      .eq("account_id", account.id)
      .order("sent_at", { ascending: false })
      .limit(1);
    if (ne) throw new Error(ne.message);
    const since = newest?.[0]?.sent_at
      ? Date.parse(newest[0].sent_at as string) - 3600_000
      : now.getTime() - FIRST_RUN_DAYS * 86_400_000;
    const gmail = await Gmail.connect(cfg, fetchImpl, now.getTime());
    const listed = await gmail.list(`${SEARCH} after:${Math.floor(since / 1000)}`, 500);
    const known = new Set<string>();
    for (let i = 0; i < listed.length; i += 100) {
      const ids = listed.slice(i, i + 100).map((m) => m.id);
      const { data, error } = await db.from("email_messages").select("gmail_id").eq("account_id", account.id).in("gmail_id", ids);
      if (error) throw new Error(error.message);
      for (const r of data ?? []) known.add(r.gmail_id as string);
    }
    // oldest first, so a run that stops early never leaves a gap behind the newest stored email
    const todo = listed.filter((m) => !known.has(m.id)).reverse().slice(0, BATCH);

    for (const { id } of todo) {
      try {
        const e = parseGmailMessage(await gmail.get(id));
        if (e.labels.includes("DRAFT") || e.labels.includes("SPAM")) continue;
        const who = partyOf(e, cfg.mailbox);
        if (!who) continue;
        const row = rowFor(e, account.id, who.direction, who.party);
        const fresh = now.getTime() - Date.parse(e.sentAt) < 86_400_000;
        if (who.direction === "in" && !fresh) row.read_at = now.toISOString();
        const contactId = await contactFor(db, account.id, who.party);
        // a family's own address always files; otherwise system, list and staff mail is kept out of the Inbox
        const noise = !contactId && isNoise(e, who.party);
        const conversationId = contactId ? await conversationFor(db, account.id, account.owner, contactId) : null;
        const extra = noise ? { tags: [] as string[], read_at: row.read_at ?? now.toISOString(), hidden_at: now.toISOString() } : {};
        const { error } = await db
          .from("email_messages")
          .insert({ ...row, ...extra, contact_id: contactId, conversation_id: conversationId });
        if (error) {
          if (error.code === "23505") continue; // another run stored it a moment ago
          throw new Error(error.message);
        }
        run.stored++;
        if (conversationId) {
          run.filed++;
          await bumpConversation(db, conversationId, {
            direction: who.direction,
            subject: row.subject,
            sent_at: row.sent_at,
            unread: row.read_at === null,
          });
        }
      } catch (err) {
        console.error("[email] could not store", id, err instanceof Error ? err.message : err);
      }
    }

    // 2. A family whose address was added since (on the family page, or by linking): their waiting emails join them.
    const { data: waiting, error: we } = await db
      .from("email_messages")
      .select("party_email")
      .eq("account_id", account.id)
      .is("conversation_id", null)
      .is("hidden_at", null)
      .limit(200);
    if (we) throw new Error(we.message);
    for (const party of new Set((waiting ?? []).map((r) => r.party_email as string))) {
      const contactId = await contactFor(db, account.id, party);
      if (!contactId) continue;
      const conversationId = await conversationFor(db, account.id, account.owner, contactId);
      const { data: moved, error } = await db
        .from("email_messages")
        .update({ contact_id: contactId, conversation_id: conversationId })
        .eq("account_id", account.id)
        .is("conversation_id", null)
        .eq("party_email", party)
        .select("subject, sent_at, direction, read_at");
      if (error) throw new Error(error.message);
      for (const m of moved ?? []) {
        run.linkedLater++;
        await bumpConversation(db, conversationId, {
          direction: m.direction as "in" | "out",
          subject: m.subject as string,
          sent_at: m.sent_at as string,
          unread: m.read_at === null,
        });
      }
    }
    return run;
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error("[email] sync failed:", error);
    return { ...run, error };
  }
}
