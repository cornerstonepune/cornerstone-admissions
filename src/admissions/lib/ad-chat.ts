// "Chat on WhatsApp" after an Instagram or Facebook ad form (ADR 0061). Meta writes the parent's message for them:
//   Hello! I filled in your form and would like to know more about your business.
//   Which grade are you applying for?: Grades 1–5
//   Full name: ...
// It is the same enquiry as the form Meta sends to our webhook, and either can arrive first.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { phoneDigits } from "./intake";
import { fileForm, must, ownerOf, readAdForm, recentForm } from "./meta-leads";

export const isAdFormText = (text: string | null | undefined): boolean => /^\s*hello\W+i filled (in|out) your form\b/i.test(text ?? "");

/** The message's "question: answer" lines, in the shape Meta's API gives a form's answers. */
export const adFormFields = (text: string) =>
  text.split("\n").flatMap((line) => {
    const m = /^\s*(.{2,150}?)\s*:\s+(.+?)\s*$/.exec(line);
    return m ? [{ name: m[1], values: [m[2]] }] : [];
  });

/**
 * Files the message as the form it repeats (chat and note, no lead), unless the form is already there. "greet": this
 * family has had no first message for an ad form in 7 days, and the caller now sends the welcome menu. "greeted": it has.
 * Null when it could not be filed: the caller then treats it as any other WhatsApp, better a lead too many than a family lost.
 */
export async function adFormChat(
  db: SupabaseClient,
  p: { accountId: string; contactId: string; text: string; messageId: string },
): Promise<"greet" | "greeted" | null> {
  try {
    if (!(await recentForm(db, p.accountId, p.contactId))) {
      const form = readAdForm(adFormFields(p.text));
      const contact = await must(db.from("contacts").select("phone_normalized").eq("id", p.contactId).maybeSingle());
      const typed = phoneDigits(form.phone);
      // they gave the form another number than the one they write from: staff should have both
      if (typed && typed !== phoneDigits(contact?.phone_normalized as string | null))
        form.answers = [form.answers, `phone on the form: ${typed}`].filter(Boolean).join("; ");
      const owner = await ownerOf(db, p.accountId);
      await fileForm(db, p.accountId, owner, p.contactId, form, { at: new Date().toISOString(), from_chat: true });
    }
    // The same claim the webhook makes before its template, so the two can't both greet. The claim needs a row: its id is
    // made from the WhatsApp message's, starting with 0 as Meta's own never do.
    const id = `0${BigInt(`0x${createHash("sha256").update(p.messageId).digest("hex").slice(0, 22)}`)}`;
    await must(db.from("meta_leads").upsert({ leadgen_id: id, account_id: p.accountId, contact_id: p.contactId, status: "done" }, { onConflict: "leadgen_id", ignoreDuplicates: true }));
    if (!(await must(db.rpc("claim_meta_reply", { p_leadgen_id: id })))) return "greeted";
    await must(db.from("meta_leads").update({ reply_error: null }).eq("leadgen_id", id));
    return "greet";
  } catch (e) {
    console.error("[ad-chat] form message not filed:", e instanceof Error ? e.message : e);
    return null;
  }
}
