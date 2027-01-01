// A chat that has no lead yet (ADR 0061). An ad form opens a chat, not a lead: staff press "Make this a lead" in the chat.
import type { SupabaseClient } from "@supabase/supabase-js";

/** conversations.ad_enquiry (migration 137): the latest ad form behind this chat, as the parent filled it in. */
export interface AdEnquiry {
  at: string; // when the parent sent the form
  parent?: string;
  child?: string;
  dob?: string;
  grade?: string; // as written, often a band ("Grades 1–5")
  campus?: string;
  area?: string;
  answers?: string;
  on_lead?: boolean; // the family had an open lead then, and the form went onto it: it never asks for another
}

export interface LeadMark {
  created_at: string;
  exit: string | null;
  admitted_at: string | null;
}

export const isOpen = (l: LeadMark) => !l.exit && !l.admitted_at;

/** The chat's family has no lead, or its leads are all over and they have since sent a new ad form. */
export function needsLead(ad: AdEnquiry | null | undefined, leads: LeadMark[]): boolean {
  if (!leads.length) return true;
  if (!ad || ad.on_lead || leads.some(isOpen)) return false;
  return leads.every((l) => Date.parse(l.created_at) < Date.parse(ad.at));
}

/** An answer picked from a list, as Meta's API sends it ("_mid-year_transfer"), in plain words. Typed answers keep theirs. */
export function plainAnswer(raw: string): string {
  const s = raw.trim();
  if (!s.includes("_") || /[\sA-Z@]/.test(s)) return s;
  const words = s.replace(/_+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The campus setting's tag for a grade or a band of grades, or undefined when it names neither campus. */
export const campusOfGrade = (grade: string | null | undefined): "neev" | "gurukul" | undefined =>
  /nursery|play ?group|\bpg\b|kg\b|\bk[12]\b/i.test(grade ?? "")
    ? "neev"
    : /^(grades?|class)? ?[1-5]\b/i.test(grade ?? "")
      ? "gurukul"
      : undefined;

/** The chat of a family who came by an ad form and has no lead yet, or null. Throws on a database error. */
export async function adChatWithoutLead(db: SupabaseClient, accountId: string, contactId: string): Promise<{ id: string } | null> {
  const [chat, leads] = await Promise.all([
    db.from("conversations").select("id, ad_enquiry").eq("account_id", accountId).eq("contact_id", contactId).limit(1),
    db.from("leads").select("created_at, exit, admitted_at").eq("contact_id", contactId),
  ]);
  if (chat.error ?? leads.error) throw new Error((chat.error ?? leads.error)!.message);
  const c = chat.data?.[0] as { id: string; ad_enquiry: AdEnquiry | null } | undefined;
  return c?.ad_enquiry && needsLead(c.ad_enquiry, (leads.data ?? []) as LeadMark[]) ? { id: c.id } : null;
}
