// POST /api/admissions/email/send — a staff member's email to one parent, from admissions@ (ADR 0054). Agent and up.
// { conversation_id, text, reply_to_id?, subject?, to? } for a family, or { reply_to_id, text } for a "Not linked" email.
// `to` counts only for a family with no address on file: the first email to them. Once sent, it is saved to the family.
// JSON, or multipart form data with the same fields plus up to 5 `files` (4 MB in all) attached to the email.
// Goes to exactly one address: the parent's (the email replied to, else the family's address on file). Never bulk.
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
  const files: OutgoingAttachment[] = [];
  if ((request.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    const form = await request.formData().catch(() => null);
    if (!form) return bad("Couldn't read the email.");
    body = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
    const picked = form.getAll("files").filter((f): f is File => typeof f !== "string" && f.size > 0);
    if (picked.length > ATTACH_MAX_FILES) return bad(`Attach at most ${ATTACH_MAX_FILES} files.`);
    if (picked.reduce((n, f) => n + f.size, 0) > ATTACH_MAX_BYTES) return bad("The files are over 4 MB together. Send fewer or smaller files.", 413);
    for (const f of picked) {
      files.push({ filename: safeFilename(f.name), mime: safeMime(f.type), data: Buffer.from(await f.arrayBuffer()) });
    }
  } else {
    body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  }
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

    let to: string;
    let toName: string | null = null;
    let subject: string;
    let contactId: string | null;
    let convId: string | null;
    let saveAddress = false; // a typed address for a family with none on file: saved once the email has gone
    let readEmail: string | null = null; // the family's address as read, so the save can't overwrite a newer one
    if (target) {
      to = target.party_email!;
      toName = target.direction === "in" ? target.from_name : null;
      subject = replySubject(target.subject ?? "");
      contactId = target.contact_id;
      convId = target.conversation_id;
    } else {
      // a family who has never emailed: their address on file, and a subject from staff
      const { data: conv, error } = await db
        .from("conversations")
        .select("id, contact:contacts(id, name, email)")
        .eq("id", conversationId!)
        .eq("account_id", ctx.accountId)
        .maybeSingle();
      if (error) return bad(error.message, 500);
      const contact = (conv?.contact ?? null) as unknown as { id: string; name: string | null; email: string | null } | null;
      if (!conv || !contact) return bad("No such family", 404);
      const onFile = contact.email?.trim().toLowerCase() ?? "";
      saveAddress = !onFile;
      readEmail = contact.email;
      to = onFile || str(body?.to).toLowerCase();
      if (!to) return bad("Add the parent's email address.", 422);
      subject = str(body?.subject);
      if (!subject) return bad("Add a subject.");
      toName = contact.name;
      contactId = contact.id;
      convId = conv.id as string;
    }
    if (!isOneAddress(to) || to.length > 254) {
      return bad(saveAddress ? "That isn't one valid email address." : "The family's email address isn't one valid address. Fix it on the family page.", 422);
    }
    if (to === cfg.mailbox) return bad("That's the school's own address.", 422);

    const domain = cfg.mailbox.split("@")[1];
    const messageId = `<${randomUUID()}@${domain}>`;
    const raw = buildRaw({
      from: { email: cfg.mailbox, name: cfg.fromName },
      to: [{ email: to, name: toName }],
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
      to_emails: [to],
      subject: subject.slice(0, 300),
      body_text: text,
      attachments,
      sent_at: now,
      sent_by: ctx.userId,
      read_at: now,
    };
    const admin = supabaseAdmin();
    if (saveAddress && contactId) {
      // as the caller, like Edit details; only while the family still has no address, so nothing is overwritten
      const q = db.from("contacts").update({ email: to }).eq("id", contactId);
      const { error: ae } = await (readEmail === null ? q.is("email", null) : q.eq("email", readEmail));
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
