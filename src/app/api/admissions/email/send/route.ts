// POST /api/admissions/email/send — a staff member's email to one parent, from admissions@ (ADR 0054). Agent and up.
// { conversation_id, text, reply_to_id?, subject?, to? } for a family, or { reply_to_id, text } for a "Not linked" email.
// `to` (one or more): the recipients picked, each an address saved on the family (either parent's, migration 135) or the
// one replied to. A family with no address at all: one typed address, saved to the family once the email has gone.
// JSON, or multipart form data with the same fields plus up to 5 `files` (4 MB in all) attached to the email.
// Goes only to this family's own addresses (by default the one replied to, else the first parent's). Never bulk.
// The caller's own RLS reads every row first, so nobody sends from another account's thread.
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

import { requireRole, toErrorResponse, type AccountContext } from "@/lib/auth/account";
import { supabaseAdmin } from "@/lib/automations/admin-client";
import { isUuid } from "@/lib/api/v1/pagination";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "@/lib/rate-limit";
import { attachmentsOf, replySubject } from "@/admissions/lib/email-parse";
import { bumpConversation, mailboxAccount } from "@/admissions/lib/email-sync";
import {
  ATTACH_MAX_BYTES,
  ATTACH_MAX_FILES,
  buildRaw,
  Gmail,
  isOneAddress,
  mailboxConfig,
  safeFilename,
  safeMime,
  type OutgoingAttachment,
} from "@/admissions/lib/gmail";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
type Family = { id: string; name: string | null; email: string | null; email2: string | null };
const EMAIL_SELECT =
  "id, account_id, conversation_id, contact_id, gmail_thread_id, rfc_message_id, party_email, from_name, direction, subject";

export async function POST(request: Request) {
  let ctx: AccountContext;
  try {
    ctx = await requireRole("agent");
  } catch (err) {
    return toErrorResponse(err);
  }
  const limit = checkRateLimit(`admissions-email-send:${ctx.userId}`, RATE_LIMITS.adminAction);
  if (!limit.success) return rateLimitResponse(limit);

  let body: Record<string, unknown> | null = null;
  let toList: string[] = []; // the recipients picked, each one an address saved on the family
  const files: OutgoingAttachment[] = [];
  if ((request.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    const form = await request.formData().catch(() => null);
    if (!form) return bad("Couldn't read the email.");
    body = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
    toList = form.getAll("to").filter((v): v is string => typeof v === "string");
    const picked = form.getAll("files").filter((f): f is File => typeof f !== "string" && f.size > 0);
    if (picked.length > ATTACH_MAX_FILES) return bad(`Attach at most ${ATTACH_MAX_FILES} files.`);
    if (picked.reduce((n, f) => n + f.size, 0) > ATTACH_MAX_BYTES) return bad("The files are over 4 MB together. Send fewer or smaller files.", 413);
    for (const f of picked) {
      files.push({ filename: safeFilename(f.name), mime: safeMime(f.type), data: Buffer.from(await f.arrayBuffer()) });
    }
  } else {
    body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const t = body?.to;
    toList = (Array.isArray(t) ? t : [t]).filter((v): v is string => typeof v === "string");
  }
  if (toList.length > 5) return bad("Pick at most the family's two parents.");
  const text = str(body?.text);
  const conversationId = str(body?.conversation_id) || null;
  const replyToId = str(body?.reply_to_id) || null;
  if (!text) return bad("Write the email first.");
  if (text.length > 20_000) return bad("That email is too long.");
  if (conversationId && !isUuid(conversationId)) return bad("Not a valid id");
  if (replyToId && !isUuid(replyToId)) return bad("Not a valid id");
  if (!conversationId && !replyToId) return bad("Pick who to email.");

  const cfg = mailboxConfig();
  if (!cfg) return bad("Email isn't set up yet: the admissions mailbox isn't connected.", 503);

  try {
    // only the account the mailbox belongs to sends from it
    const owner = await mailboxAccount(supabaseAdmin(), process.env);
    if (!owner || owner.id !== ctx.accountId) return bad("This account can't send from the admissions mailbox.", 403);
    const db = ctx.supabase;
    // What we reply to: the one asked for, else the family's latest email from them.
    let target: Record<string, string | null> | null = null;
    if (replyToId) {
      const { data, error } = await db.from("email_messages").select(EMAIL_SELECT).eq("id", replyToId).maybeSingle();
      if (error) return bad(error.message, 500);
      if (!data || data.account_id !== ctx.accountId) return bad("No such email", 404);
      if (conversationId && data.conversation_id !== conversationId) return bad("That email is another family's.", 409);
      target = data as Record<string, string | null>;
    } else {
      const { data, error } = await db
        .from("email_messages")
        .select(EMAIL_SELECT)
        .eq("conversation_id", conversationId!)
        .eq("account_id", ctx.accountId)
        .order("sent_at", { ascending: false })
        .limit(1);
      if (error) return bad(error.message, 500);
      target = (data?.[0] as Record<string, string | null> | undefined) ?? null;
    }

    let toName: string | null = null;
    let subject: string;
    let contactId: string | null;
    let convId: string | null;
    let family = null as Family | null;
    if (target) {
      toName = target.direction === "in" ? target.from_name : null;
      subject = replySubject(target.subject ?? "");
      contactId = target.contact_id;
      convId = target.conversation_id;
    } else {
      subject = str(body?.subject); // a family who has never emailed: a subject from staff
      if (!subject) return bad("Add a subject.");
      contactId = null;
      convId = conversationId;
    }
    if (convId) {
      // the family's saved addresses, both parents (migration 135): the only ones a family email may go to
      const { data: conv, error } = await db
        .from("conversations")
        .select("id, contact:contacts(id, name, email, email2)")
        .eq("id", convId)
        .eq("account_id", ctx.accountId)
        .maybeSingle();
      if (error) return bad(error.message, 500);
      family = (conv?.contact ?? null) as unknown as Family | null;
      if (!conv || !family) return bad("No such family", 404);
      contactId = family.id;
      if (!target) toName = family.name;
    }
    const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();
    const saved = [norm(family?.email), norm(family?.email2)].filter(Boolean);
    const allowed = new Set([...saved, ...(target ? [norm(target.party_email)] : [])]);
    const asked = [...new Set(toList.map(norm).filter(Boolean))];
    // a family with no address at all: the first email goes to one address staff type, saved to the family once sent
    const saveAddress = Boolean(family && !target && !saved.length);
    let recipients: string[];
    if (saveAddress) {
      if (!asked.length) return bad("Add the parent's email address.", 422);
      if (asked.length > 1) return bad("Add one address first; the second parent's goes on the family page.", 422);
      recipients = asked;
    } else if (asked.length) {
      if (asked.some((a) => !allowed.has(a))) return bad("Email only goes to the addresses saved on this family.", 422);
      recipients = asked;
    } else {
      recipients = [target ? norm(target.party_email) : saved[0]];
    }
    if (recipients.some((r) => !isOneAddress(r) || r.length > 254)) {
      return bad(saveAddress ? "That isn't one valid email address." : "A family email address isn't one valid address. Fix it on the family page.", 422);
    }
    if (recipients.includes(cfg.mailbox)) return bad("That's the school's own address.", 422);
    const to = recipients[0];

    const domain = cfg.mailbox.split("@")[1];
    const messageId = `<${randomUUID()}@${domain}>`;
    const raw = buildRaw({
      from: { email: cfg.mailbox, name: cfg.fromName },
      to: recipients.map((email, i) => ({ email, name: i === 0 ? toName : null })),
      subject: subject.slice(0, 300),
      text,
      inReplyTo: target?.rfc_message_id ?? null,
      messageId,
      attachments: files,
    });
    const gmail = await Gmail.connect(cfg);
    const sent = await gmail.send(raw, target?.gmail_thread_id ?? null);
    // Gmail's own ids for the files sent, so they open from the thread like any attachment
    let attachments: ReturnType<typeof attachmentsOf> = [];
    if (files.length) {
      attachments = await gmail
        .get(sent.id)
        .then((m) => attachmentsOf(m.payload))
        .catch(() => files.map((f) => ({ id: "", filename: f.filename, mime: f.mime, size: f.data.length })));
    }

    // Stored at once (the cron would find it in Sent, but the thread should show it now). Service role: staff never
    // insert mail rows themselves; the account and ids come from rows the caller could read above.
    const now = new Date().toISOString();
    const row = {
      account_id: ctx.accountId,
      conversation_id: convId,
      contact_id: contactId,
      gmail_id: sent.id,
      gmail_thread_id: sent.threadId,
      rfc_message_id: messageId,
      direction: "out",
      from_email: cfg.mailbox,
      from_name: cfg.fromName,
      party_email: to,
      to_emails: recipients,
      subject: subject.slice(0, 300),
      body_text: text,
      attachments,
      sent_at: now,
      sent_by: ctx.userId,
      read_at: now,
    };
    const admin = supabaseAdmin();
    if (saveAddress && family) {
      // as the caller, like Edit details; only while the family still has no address, so nothing is overwritten
      const q = db.from("contacts").update({ email: to }).eq("id", family.id);
      const { error: ae } = await (family.email === null ? q.is("email", null) : q.eq("email", family.email));
      if (ae) console.error("[email] sent but address not saved", contactId, ae.message);
    }
    const { data: stored, error: se } = await admin.from("email_messages").insert(row).select("*").maybeSingle();
    if (se && se.code !== "23505") console.error("[email] sent but not stored", sent.id, se.message); // the cron stores it
    if (convId) await bumpConversation(admin, convId, { direction: "out", subject: row.subject, sent_at: now, unread: false });
    return NextResponse.json({ email: stored ?? row }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && /^Gmail|Google sign-in/.test(err.message)) {
      console.error("[email] send failed:", err.message);
      return bad("Gmail didn't take the email. Nothing was sent; try again.", 502);
    }
    return toErrorResponse(err);
  }
}
