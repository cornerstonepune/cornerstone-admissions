// POST /api/admissions/email/hide — { party_email, hidden } (ADR 0054). "Not a parent" (a vendor, a newsletter): that
// address's unlinked emails leave the Inbox; they stay in Gmail. `hidden: false` brings them back. Agent and up, RLS.
import { NextResponse } from "next/server";

import { requireRole, toErrorResponse } from "@/lib/auth/account";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const party = typeof body?.party_email === "string" ? body.party_email.trim().toLowerCase() : "";
  if (!party) return NextResponse.json({ error: "Not an email address" }, { status: 400 });
  try {
    const { supabase, accountId } = await requireRole("agent");
    const { error } = await supabase
      .from("email_messages")
      .update({ hidden_at: body?.hidden === false ? null : new Date().toISOString() })
      .eq("account_id", accountId)
      .eq("party_email", party)
      .is("conversation_id", null);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
