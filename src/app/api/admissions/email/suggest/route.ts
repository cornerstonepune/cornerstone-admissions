// GET /api/admissions/email/suggest?party_email= — the families a "Not linked" email may be from, best first (ADR 0054):
// same address, a phone number written in it, the parent's or child's name. Members; RLS keeps it to their account.
import { NextResponse } from "next/server";

import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { familyLabel } from "@/admissions/lib/family-label";
import { phonesIn, suggestFamilies, type FamilyCandidate } from "@/admissions/lib/email-tags";

export async function GET(request: Request) {
  const party = (new URL(request.url).searchParams.get("party_email") ?? "").trim().toLowerCase();
  if (!party) return NextResponse.json({ error: "Not an email address" }, { status: 400 });
  try {
    const { supabase, accountId } = await requireRole("viewer");
    const { data: mails, error } = await supabase
      .from("email_messages")
      .select("from_name, subject, body_text, direction")
      .eq("account_id", accountId)
      .eq("party_email", party)
      .order("sent_at", { ascending: false })
      .limit(5);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const inbound = (mails ?? []).filter((m) => m.direction === "in");
    const text = inbound.map((m) => `${m.subject}\n${m.body_text}`).join("\n");
    const { data: contacts, error: ce } = await supabase
      .from("contacts")
      .select("id, name, phone, email, leads(child_name, grade, created_at)")
      .eq("account_id", accountId)
      .limit(5000);
    if (ce) return NextResponse.json({ error: ce.message }, { status: 500 });
    type Row = { id: string; name: string | null; phone: string | null; email: string | null; leads: { child_name: string | null; grade: string | null; created_at: string }[] | null };
    const rows = (contacts ?? []) as unknown as Row[];
    const families: FamilyCandidate[] = rows.map((c) => ({
      contact_id: c.id,
      name: c.name,
      phone: c.phone,
      email: c.email,
      child_names: (c.leads ?? []).map((l) => l.child_name ?? "").filter(Boolean),
    }));
    const picks = suggestFamilies(
      { fromEmail: party, fromName: inbound[0]?.from_name ?? null, subject: "", body: text },
      families,
    );
    const byId = new Map(rows.map((r) => [r.id, r]));
    return NextResponse.json({
      phones: phonesIn(text),
      from_name: inbound[0]?.from_name ?? null,
      suggestions: picks.map((p) => {
        const c = byId.get(p.contact_id)!;
        const newest = [...(c.leads ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
        return {
          contact_id: p.contact_id,
          label: familyLabel({ name: c.name, phone: c.phone, child_name: newest?.child_name }),
          grade: newest?.grade ?? null,
          phone: c.phone,
          reason: p.reason,
        };
      }),
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
