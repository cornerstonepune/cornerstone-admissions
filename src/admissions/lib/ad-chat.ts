// "Chat on WhatsApp" after an Instagram or Facebook ad form (ADR 0061). Meta writes the parent's message for them:
//   Hello! I filled in your form and would like to know more about your business.
//   Which grade are you applying for?: Grades 1–5
//   Full name: ...
// It is the same enquiry as the form Meta sends to our webhook, and either can arrive first.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { phoneDigits } from "./intake";
import { fileForm, isFiled, must, notSentNote, ownerOf, readAdForm } from "./meta-leads";

/** The message's "question: answer" lines, in the shape Meta's API gives a form's answers. Empty for any other message. */
export function adFormFields(text: string | null | undefined): { name: string; values: string[] }[] {
  if (!/^\s*hello\W+i filled (in|out) your form and would like to know more\b/i.test(text ?? "")) return [];
  return text!.split("\n").flatMap((line) => {
    const m = /^\s*(.{2,300}?)\s*:\s*(.+?)\s*$/.exec(line);
    return m ? [{ name: m[1], values: [m[2]] }] : [];
  });
}

interface Chat {
  accountId: string;
  contactId: string;
}

/**
 * Files the message as the form it repeats (chat and note, no lead), and says whether the family still needs a first
 * message. "claim": they do, and the caller sends the welcome menu, then calls adFormGreeted. "greeted": they had one in
 * the last 7 days. Null when we can't tell: the message is then handled as any other WhatsApp.
 */
export async function adFormChat(
  db: SupabaseClient,
  p: Chat & { fields: ReturnType<typeof adFormFields>; messageId: string },
): Promise<{ greeted: boolean; claim?: string } | null> {
  try {
    const form = readAdForm(p.fields);
    const contact = await must(db.from("contacts").select("phone_normalized").eq("id", p.contactId).maybeSingle());
    const typed = phoneDigits(form.phone);
    // they gave the form another number than the one they write from: staff should have both
    if (typed && typed !== phoneDigits(contact?.phone_normalized as string | null))
      form.answers = [form.answers, `phone on the form: ${typed}`].filter(Boolean).join("; ");
    if (!(await isFiled(db, p.accountId, p.contactId, form)))
      await fileForm(db, p.accountId, await ownerOf(db, p.accountId), p.contactId, form, new Date().toISOString());
  } catch (e) {
    // not on the chat: the caller's intake then makes a lead, better one too many than a family lost
    console.error("[ad-chat] form message not filed:", e instanceof Error ? e.message : e);
  }
  try {
    // The same claim the webhook makes before its template, so the two can't both greet. The claim needs a row: its id is
    // made from the WhatsApp message's, starting with 0 as Meta's own never do.
    const id = `0${BigInt(`0x${createHash("sha256").update(p.messageId).digest("hex").slice(0, 22)}`)}`;
    await must(
      db.from("meta_leads").upsert(
        { leadgen_id: id, account_id: p.accountId, contact_id: p.contactId, status: "done" },
        { onConflict: "leadgen_id", ignoreDuplicates: true },
      ),
    );
    if (await must(db.rpc("claim_meta_reply", { p_leadgen_id: id }))) return { greeted: false, claim: id };
    // Greeted, unless that first message failed (WhatsApp refused the template, say). They have written now, so the menu
    // can go. Taking the failed row is one update, so two messages can't both take it.
    const failed = await must(
      db.from("meta_leads").update({ reply_error: "sending" }).eq("contact_id", p.contactId)
        .gt("reply_at", new Date(Date.now() - 7 * 24 * 3600_000).toISOString()).not("reply_error", "is", null).neq("reply_error", "sending").select("leadgen_id"),
    );
    return failed?.length ? { greeted: false, claim: failed[0].leadgen_id as string } : { greeted: true };
  } catch (e) {
    console.error("[ad-chat] first reply not claimed:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** After the welcome menu: the claim is settled, or staff are asked to call. Never throws. */
export async function adFormGreeted(db: SupabaseClient, p: Chat & { claim: string; sent: boolean }): Promise<void> {
  const why = p.sent ? null : "the welcome menu did not go out";
  try {
    await must(db.from("meta_leads").update({ reply_error: why }).eq("leadgen_id", p.claim));
    if (why) await notSentNote(db, p.accountId, await ownerOf(db, p.accountId), p.contactId, why);
  } catch (e) {
    console.error("[ad-chat] first reply not recorded:", e instanceof Error ? e.message : e);
  }
}
