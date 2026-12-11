// POST /api/admissions/email/link — { party_email, contact_id | lead_id } → { conversation_id } (ADR 0054). Files every
// "Not linked" email with that address under the family, saves the address on the parent when they have none (so the
// next one files itself), and finds or makes their conversation. Agent and up; link_email_sender() checks the account.
import { NextResponse } from "next/server";

import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { isUuid } from "@/lib/api/v1/pagination";
import { isOneAddress } from "@/admissions/lib/gmail";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const party = typeof body?.party_email === "string" ? body.party_email.trim().toLowerCase() : "";
  let contactId = typeof body?.contact_id === "string" ? body.contact_id : "";
  const leadId = typeof body?.lead_id === "string" ? body.lead_id : "";
  if (!isOneAddress(party)) return bad("Not an email address");
  if (contactId && !isUuid(contactId)) return bad("Not a valid id");
  if (leadId && !isUuid(leadId)) return bad("Not a valid id");
  if (!contactId && !leadId) return bad("Pick a family");
  try {
    const { supabase, accountId } = await requireRole("agent");
    if (!contactId) {
      const { data, error } = await supabase.from("leads").select("contact_id").eq("id", leadId).eq("account_id", accountId).maybeSingle();
      if (error) return bad(error.message, 500);
      if (!data) return bad("No such family", 404);
      contactId = data.contact_id as string;
    }
    const { data, error } = await supabase.rpc("link_email_sender", { p_from_email: party, p_contact_id: contactId });
    if (error) return bad(error.code === "42501" ? "Not allowed" : error.message, error.code === "42501" ? 403 : 500);
    return NextResponse.json({ conversation_id: data as string });
  } catch (err) {
    return toErrorResponse(err);
  }
}
