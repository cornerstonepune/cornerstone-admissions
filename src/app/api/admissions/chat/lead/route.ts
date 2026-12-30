// "Make this a lead" inside a chat (ADR 0061). GET ?conversation_id= → what we already know, to fill the form in.
// POST → the lead, through the one door (intake). Agent and up, as the caller, so RLS keeps it to their account.
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import { type AdEnquiry, campusOfGrade, isOpen, type LeadMark } from "@/admissions/lib/ad-enquiry";
import { GRADES, splitDaycare } from "@/admissions/lib/grades";
import { AD_SOURCE, intake, parseDob } from "@/admissions/lib/intake";
import { isUuid } from "@/lib/api/v1/pagination";
import { requireRole, toErrorResponse } from "@/lib/auth/account";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

interface Chat {
  contact_id: string;
  last_inbound_at: string | null;
  ad_enquiry: AdEnquiry | null;
  contact: { name: string | null; phone: string | null; leads: (LeadMark & { id: string })[] };
}

async function load(db: SupabaseClient, accountId: string, id: string): Promise<{ chat: Chat; vars: Record<string, unknown> } | null> {
  const { data, error } = await db
    .from("conversations")
    .select("contact_id, last_inbound_at, ad_enquiry, contact:contacts(name, phone, leads(id, created_at, exit, admitted_at))")
    .eq("id", id)
    .eq("account_id", accountId)
    .maybeSingle();
  if (error) throw error;
  const chat = data as unknown as Chat | null;
  if (!chat?.contact) return null;
  // what the parent told the welcome menu, newest answers first
  const { data: runs, error: runErr } = await db
    .from("flow_runs")
    .select("vars")
    .eq("contact_id", chat.contact_id)
    .order("started_at", { ascending: false })
    .limit(5);
  if (runErr) throw runErr;
  return { chat, vars: Object.assign({}, ...(runs ?? []).map((r) => r.vars ?? {}).reverse()) };
}

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("conversation_id") ?? "";
  if (!isUuid(id)) return bad("Not a valid id");
  try {
    const { supabase, accountId } = await requireRole("agent");
    const found = await load(supabase, accountId, id);
    if (!found) return bad("No such chat", 404);
    const { chat, vars } = found;
    const ad = chat.ad_enquiry;
    const { data: sources, error } = await supabase
      .from("admissions_settings")
      .select("key, label")
      .eq("account_id", accountId)
      .eq("kind", "source")
      .eq("active", true)
      .order("sort_order");
    if (error) throw error;
    const name = text(chat.contact.name);
    const guess = ad ? AD_SOURCE : chat.last_inbound_at ? "whatsapp" : "";
    return NextResponse.json({
      // a name that is only the number is no name
      parent: text(vars.parent_name) || ad?.parent || (/[^\d\s+()-]/.test(name) ? name : ""),
      child: text(vars.child_name) || ad?.child || "",
      dob: parseDob(text(vars.child_dob)) ?? ad?.dob ?? "",
      grade: splitDaycare(ad?.grade).grade ?? "",
      source: sources?.some((s) => s.key === guess) ? guess : "",
      sources: sources ?? [],
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const id = text(body?.conversation_id);
  if (!isUuid(id)) return bad("Not a valid id");
  const [parent, child, dobRaw, grade, source] = [body?.parent, body?.child, body?.dob, body?.grade, body?.source].map(text);
  if (!parent || parent.length > 80) return bad("Enter the parent's name.");
  if (child.length > 80) return bad("Keep the child's name to 80 characters.");
  const dob = parseDob(dobRaw);
  if (dobRaw && !dob) return bad("Enter a valid date of birth.");
  if (grade && !(GRADES as readonly string[]).includes(grade)) return bad("Pick a grade from the list.");
  try {
    const { supabase, accountId } = await requireRole("agent");
    const found = await load(supabase, accountId, id);
    if (!found) return bad("No such chat", 404);
    const { chat, vars } = found;
    // someone else made it a moment ago (or the parent booked a visit): theirs stands
    const open = chat.contact.leads.find(isOpen);
    if (open) return NextResponse.json({ lead_id: open.id, created: false });
    // before the lead, which takes its title from the name; staff's spelling wins over a WhatsApp profile name
    if (parent !== chat.contact.name) {
      const { error } = await supabase.from("contacts").update({ name: parent }).eq("id", chat.contact_id);
      if (error) throw error;
    }
    const ad = chat.ad_enquiry;
    const r = await intake(supabase, accountId, {
      contactId: chat.contact_id,
      parent,
      child: child || undefined,
      dob,
      grade: grade || undefined,
      // the grade picked names the campus; else the visit campus they chose on WhatsApp, or the form's grade band
      campus: campusOfGrade(grade) ?? (text(vars.campus) || (dob ? undefined : ad?.campus)),
      area: text(vars.area) || ad?.area,
      sources: source ? [source] : [],
    });
    return NextResponse.json({ lead_id: r.lead_id, created: r.created }, { status: r.created ? 201 : 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
