// Instagram and Facebook ad forms (ADR 0061). A parent sends the form inside the ad; Meta tells our webhook the lead's
// id; we store the id, read the answers from Meta, open the parent's chat with those answers on it and send the first
// WhatsApp template. No lead is made: staff make one from the chat (make-lead.tsx). The 5-minute cron retries whatever didn't finish. Setup for Nimish: docs/meta-ads-setup.md.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/automations/admin-client";
import { sendTemplate } from "./booking";
import { type AdEnquiry, campusOfGrade, plainAnswer } from "./ad-enquiry";
import { AD_SOURCE, intake, parseDob, phoneDigits } from "./intake";

type Fetch = typeof fetch;
const GRAPH = "https://graph.facebook.com/v27.0";
/** The approved template sent first. Not approved in our template list = nothing is sent and the family gets a note. */
export const AD_TEMPLATE = "ad_enquiry_received";
const MAX_TRIES = 93; // as claim_meta_leads (migration 137)
/** "We've got your enquiry" days later is worse than nothing: older forms are filed with a note to call instead. */
const REPLY_WITHIN_MS = 24 * 3600_000;

export interface MetaLeadsConfig {
  token: string; // a system user's token with leads_retrieval on the school's Page
  pageId: string;
  accountId: string;
}

/** Null until set up: the webhook then answers 503 (Meta retries) and the cron does nothing. */
export function metaLeadsConfig(env: NodeJS.ProcessEnv = process.env): MetaLeadsConfig | null {
  const token = env.META_LEADS_TOKEN?.trim();
  const pageId = env.META_LEADS_PAGE_ID?.trim();
  const accountId = env.ADMISSIONS_ACCOUNT_ID?.trim();
  return token && pageId && accountId ? { token, pageId, accountId } : null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const id = (v: unknown): string | null => (/^\d{1,30}$/.test(String(v ?? "")) ? String(v) : null);

export interface LeadRef {
  leadgen_id: string;
  form_id: string | null;
  ad_id: string | null;
}

/** The leads one webhook names, for our own Page only. */
export function readLeadgen(body: unknown, pageId: string): LeadRef[] {
  const b = obj(body);
  if (b.object !== "page") return [];
  const refs = list(b.entry).flatMap((entry) =>
    list(obj(entry).changes).flatMap((change): LeadRef[] => {
      const v = obj(obj(change).value);
      const leadgen_id = id(v.leadgen_id);
      if (obj(change).field !== "leadgen" || !leadgen_id || String(v.page_id) !== pageId) return [];
      return [{ leadgen_id, form_id: id(v.form_id), ad_id: id(v.ad_id) }];
    }),
  );
  return [...new Map(refs.map((r) => [r.leadgen_id, r])).values()];
}

export interface AdForm {
  phone?: string;
  parent?: string;
  child?: string;
  dob?: string;
  grade?: string;
  campus?: string; // the campus setting's tag, from the grade band the parent ticked
  area?: string;
  answers: string; // every answer but the phone, as the parent wrote it, for the note (the only place an email goes)
}

/** Meta's field_data → our fields. Its own questions have fixed names (full_name, phone_number, city); the school's own
 * questions are found by their words. */
export function readAdForm(fieldData: unknown): AdForm {
  const fields = list(fieldData)
    .map((f) => ({
      name: String(obj(f).name ?? "").toLowerCase().replace(/[_\s]+/g, " ").trim().slice(0, 150),
      value: list(obj(f).values).map((v) => plainAnswer(String(v))).join(", ").trim().slice(0, 200),
    }))
    .filter((f) => f.name && f.value);
  const find = (re: RegExp, not?: RegExp) => fields.find((f) => re.test(f.name) && !not?.test(f.name));
  const CHILD = /child|student|kid|\bson\b|daughter/;
  const DOB = /birth|\bdob\b/;
  const GRADE = /grade|class|standard/;

  const phones = fields.filter((f) => /whatsapp|phone|mobile/.test(f.name)).sort((a, b) => Number(/whatsapp/.test(b.name)) - Number(/whatsapp/.test(a.name)));
  const phone = phones.find((f) => phoneDigits(f.value));
  const parts = [find(/^first name$/)?.value, find(/^last name$/)?.value].filter(Boolean).join(" ");
  const parent = find(/^full name$/)?.value ?? (parts || find(/parent|your name|^name$/, CHILD)?.value);
  const dobRaw = find(DOB)?.value;
  const grade = find(GRADE, DOB)?.value;
  // the form asks for a band ("Nursery - SKG", "Grades 1–5"), which is no single grade but does name the campus
  const campus = campusOfGrade(grade);
  return {
    phone: phone?.value,
    parent: parent?.slice(0, 120),
    child: find(/name/, new RegExp(`^(?!.*(${CHILD.source}))`))?.value.slice(0, 120),
    dob: parseDob(dobRaw) ?? undefined,
    grade,
    campus,
    area: find(/^city$|\barea\b|locality|where do you (live|stay)/)?.value.slice(0, 120),
    answers: fields.filter((f) => f !== phone).map((f) => `${f.name}: ${f.value}`).join("; ").slice(0, 1500),
  };
}

interface MetaLeadRow extends LeadRef {
  account_id: string;
  tries: number;
  contact_id: string | null;
  reply_at: string | null;
}

/** The webhook's part: remember the ids. A repeat changes nothing. Throws, so the webhook can ask Meta to retry. */
export async function storeLeads(db: SupabaseClient, accountId: string, refs: LeadRef[]): Promise<void> {
  if (!refs.length) return;
  const { error } = await db
    .from("meta_leads")
    .upsert(refs.map((r) => ({ ...r, account_id: accountId })), { onConflict: "leadgen_id", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}

export const must = async <T>(q: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> => {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data;
};

export const ownerOf = async (db: SupabaseClient, accountId: string) =>
  (await must(db.from("accounts").select("owner_user_id").eq("id", accountId).single()))!.owner_user_id as string;

/** One notification for each person in the account, on the bell. */
async function tellStaff(db: SupabaseClient, accountId: string, title: string, body: string): Promise<void> {
  const people = (await must(db.from("profiles").select("user_id").eq("account_id", accountId))) ?? [];
  await must(
    db.from("notifications").insert(people.map((p) => ({ account_id: accountId, user_id: p.user_id, type: "ad_form_problem", title, body }))),
  );
}

async function addNote(db: SupabaseClient, accountId: string, ownerId: string, contactId: string, text: string): Promise<void> {
  await must(db.from("contact_notes").insert({ account_id: accountId, user_id: ownerId, contact_id: contactId, note_text: text }));
}

/** The parent's chat, made if they never wrote (one per family, unique index). */
async function openChat(db: SupabaseClient, accountId: string, ownerId: string, contactId: string): Promise<void> {
  await must(
    db
      .from("conversations")
      .upsert({ account_id: accountId, user_id: ownerId, contact_id: contactId }, { onConflict: "account_id,contact_id", ignoreDuplicates: true }),
  );
}

/** A form's answers onto the family: on their chat, on the open lead if they have one, and as a note. Never makes a lead. */
export async function fileForm(
  db: SupabaseClient,
  accountId: string,
  ownerId: string,
  contactId: string,
  form: AdForm,
  at: string,
): Promise<void> {
  const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date());
  const { phone: _phone, ...answers } = form;
  const open = await must(db.from("leads").select("id").eq("contact_id", contactId).is("exit", null).is("admitted_at", null).limit(1));
  const on_lead = Boolean(open?.length);
  await openChat(db, accountId, ownerId, contactId);
  if (on_lead)
    // their lead gets the "enquired again" note and the bell, as from the website
    await intake(db, accountId, {
      contactId,
      child: form.child,
      dob: form.dob,
      grade: form.grade,
      sources: [AD_SOURCE],
      note: `Enquired again through an Instagram or Facebook ad, ${day}.`,
      fill: false, // anyone can type any number in an ad form: a family already with us is never changed
    });
  if (form.answers) await addNote(db, accountId, ownerId, contactId, `From the ad form, ${day}. ${form.answers}`);
  // Last, as it says the form is filed (isFiled): a retry may then write the note twice, but never lose the answers.
  const ad: AdEnquiry = { ...answers, at, on_lead };
  await must(db.from("conversations").update({ ad_enquiry: ad }).eq("account_id", accountId).eq("contact_id", contactId));
}

/** Whether the family's chat got these very answers in the last day. The form and the WhatsApp Meta writes from it carry the
 * same ones, spelled a little differently ("next_year", "Next year"); any answer that is new means it isn't filed yet. */
export async function isFiled(db: SupabaseClient, accountId: string, contactId: string, form: AdForm): Promise<boolean> {
  const chats = await must(db.from("conversations").select("ad_enquiry").eq("account_id", accountId).eq("contact_id", contactId).limit(1));
  const ad = (chats?.[0] as { ad_enquiry: AdEnquiry | null } | undefined)?.ad_enquiry;
  if (!ad || Date.now() - Date.parse(ad.at) > 24 * 3600_000) return false;
  const plain = (t = "") => t.toLowerCase().split("; ").map((part) => part.replace(/[^\p{L}\p{M}\p{N}]+/gu, ""));
  const had = new Set(plain(ad.answers));
  return plain(form.answers).every((part) => had.has(part));
}

/** The family got its first WhatsApp for an ad form in the last 7 days (or it is on its way), for whichever form.
 * This form's own send still marked "sending" is one that was cut off. */
async function wasGreeted(db: SupabaseClient, contactId: string, leadgenId: string): Promise<boolean> {
  const rows = await must(db.from("meta_leads").select("leadgen_id,reply_at,reply_error").eq("contact_id", contactId).not("reply_at", "is", null));
  return (rows ?? []).some(
    (r) => (!r.reply_error || (r.reply_error === "sending" && r.leadgen_id !== leadgenId)) && Date.now() - Date.parse(r.reply_at as string) < 7 * 24 * 3600_000,
  );
}

export const notSentNote = (db: SupabaseClient, accountId: string, ownerId: string, contactId: string, why: string) =>
  addNote(db, accountId, ownerId, contactId, `The first WhatsApp to this family was not sent: ${why}. Please call them.`);

async function work(db: SupabaseClient, row: MetaLeadRow, cfg: MetaLeadsConfig, fetchImpl: Fetch): Promise<Obj> {
  const res = await fetchImpl(`${GRAPH}/${row.leadgen_id}?fields=created_time,field_data`, {
    headers: { Authorization: `Bearer ${cfg.token}` },
    signal: AbortSignal.timeout(15_000),
  });
  const lead = obj(await res.json().catch(() => null));
  if (!res.ok) throw new Error(`Meta ${res.status}: ${String(obj(lead.error).message ?? "no reason given")}`);
  if (!Array.isArray(lead.field_data)) throw new Error("Meta sent the lead without its answers");
  const form = readAdForm(lead.field_data);

  if (!form.phone) {
    await tellStaff(
      db,
      row.account_id,
      "An ad form came without a usable phone number",
      `Look it up in Meta Business Suite → Leads Centre (lead ${row.leadgen_id}).`,
    );
    return { status: "no_phone" };
  }

  const sentAt = Date.parse(String(lead.created_time ?? "").replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  const owner = await ownerOf(db, row.account_id);
  let contactId = row.contact_id;
  if (!contactId) {
    contactId = (await must(
      db.rpc("ad_contact", { p_account_id: row.account_id, p_phone: phoneDigits(form.phone), p_name: form.parent ?? null }),
    )) as string;
    const at = new Date(Number.isNaN(sentAt) ? Date.now() : sentAt).toISOString();
    // the parent may have pressed "Chat on WhatsApp" already, and that message carried these answers (ad-chat.ts)
    if (!(await isFiled(db, row.account_id, contactId, form))) await fileForm(db, row.account_id, owner, contactId, form, at);
    await must(db.from("meta_leads").update({ contact_id: contactId }).eq("leadgen_id", row.leadgen_id));
  }

  const late = Number.isNaN(sentAt) || Date.now() - sentAt > REPLY_WITHIN_MS;
  const approved = await must(
    db.from("message_templates").select("id").eq("account_id", row.account_id).eq("name", AD_TEMPLATE).eq("status", "APPROVED").limit(1),
  );
  let why: string | null = late ? "the form reached us more than a day after it was sent" : approved?.length ? null : `the template ${AD_TEMPLATE} is not approved yet`;
  if (why && (await wasGreeted(db, contactId, row.leadgen_id))) why = null; // the welcome menu answered their own WhatsApp
  else if (!why) {
    if (await must(db.rpc("claim_meta_reply", { p_leadgen_id: row.leadgen_id }))) {
      const ok = await sendTemplate(db, { account_id: row.account_id, contact_id: contactId, owner_id: owner }, AD_TEMPLATE);
      if (!ok) why = "WhatsApp refused it";
    } else {
      // The family had it already, or this form's own send was cut off (the claim leaves reply_error set until it went out).
      const own = await must(db.from("meta_leads").select("reply_error").eq("leadgen_id", row.leadgen_id).not("reply_at", "is", null));
      if (own?.[0]?.reply_error) why = "an earlier try did not go through";
    }
  }
  if (why) await notSentNote(db, row.account_id, owner, contactId, why);
  return { status: "done", reply_error: why };
}

export interface MetaLeadsRun {
  done: number;
  failed: number;
  skipped?: string;
  error?: string;
}

/** Works through what is waiting: one lead right after its webhook, or everything due from the cron. Never throws. */
export async function runMetaLeads(leadgenId?: string, fetchImpl: Fetch = fetch, cfg = metaLeadsConfig()): Promise<MetaLeadsRun> {
  const run: MetaLeadsRun = { done: 0, failed: 0 };
  if (!cfg) return { ...run, skipped: "not configured" };
  try {
    const db = supabaseAdmin();
    const rows = (await must(db.rpc("claim_meta_leads", { p_leadgen_id: leadgenId ?? null }))) as MetaLeadRow[] | null;
    for (const row of rows ?? []) {
      let update: Obj;
      try {
        update = { ...(await work(db, row, cfg, fetchImpl)), last_error: null };
        run.done++;
      } catch (e) {
        // Meta can quote a bad token back in its error: it must not reach the log or the table.
        const why = (e instanceof Error ? e.message : String(e)).replaceAll(cfg.token, "[token]").slice(0, 500);
        console.error("[meta-leads] lead not finished:", row.leadgen_id, why);
        update = { status: "pending", last_error: why };
        run.failed++;
        // Third try, about 15 minutes in: no longer a hiccup. And the last one, two weeks in.
        if (row.tries === 3 || row.tries >= MAX_TRIES)
          await tellStaff(
            db,
            row.account_id,
            row.tries >= MAX_TRIES ? "An ad form never reached the portal" : "An ad form could not be read from Meta",
            `${row.tries >= MAX_TRIES ? "We have stopped trying." : "We keep trying."} See it in Meta Business Suite → Leads Centre (lead ${row.leadgen_id}).`,
          ).catch((err: unknown) => console.error("[meta-leads] couldn't tell staff:", err));
      }
      await must(db.from("meta_leads").update(update).eq("leadgen_id", row.leadgen_id));
    }
    return run;
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error("[meta-leads] run failed:", error);
    return { ...run, error };
  }
}
