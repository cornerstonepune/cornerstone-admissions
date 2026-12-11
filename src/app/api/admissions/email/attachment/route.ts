// GET /api/admissions/email/attachment?email_id=&id= — one attachment of an email, fetched from Gmail when asked
// (ADR 0054). Never stored by the portal. Members; the caller's RLS must see the email, and the id must be one of its
// attachments, so nobody reads another account's mail through this.
import { NextResponse } from "next/server";

import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { isUuid } from "@/lib/api/v1/pagination";
import { Gmail, mailboxConfig } from "@/admissions/lib/gmail";
import { mailboxAccount } from "@/admissions/lib/email-sync";
import { supabaseAdmin } from "@/lib/automations/admin-client";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const emailId = q.get("email_id") ?? "";
  const attId = q.get("id") ?? "";
  if (!isUuid(emailId) || !attId) return NextResponse.json({ error: "Not a valid id" }, { status: 400 });
  const cfg = mailboxConfig();
  if (!cfg) return NextResponse.json({ error: "Email isn't set up yet" }, { status: 503 });
  try {
    const { supabase, accountId } = await requireRole("viewer");
    const owner = await mailboxAccount(supabaseAdmin(), process.env);
    if (!owner || owner.id !== accountId) return NextResponse.json({ error: "Not this account's mailbox" }, { status: 403 });
    const { data, error } = await supabase
      .from("email_messages")
      .select("gmail_id, attachments")
      .eq("id", emailId)
      .eq("account_id", accountId)
      .maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const att = ((data?.attachments ?? []) as { id: string; filename: string; mime: string }[]).find((a) => a.id === attId);
    if (!data || !att) return NextResponse.json({ error: "No such attachment" }, { status: 404 });
    const bytes = await (await Gmail.connect(cfg)).attachment(data.gmail_id as string, att.id);
    const ascii = att.filename.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'");
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        // never rendered inline from our origin: a parent's HTML or SVG attachment can't run as the portal
        "content-type": "application/octet-stream",
        "content-disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(att.filename)}`,
        "x-content-type-options": "nosniff",
        "cache-control": "private, no-store",
      },
    });
  } catch (err) {
    if (err instanceof Error && /^Gmail|Google sign-in/.test(err.message)) {
      return NextResponse.json({ error: "Gmail didn't send the file. Try again." }, { status: 502 });
    }
    return toErrorResponse(err);
  }
}
