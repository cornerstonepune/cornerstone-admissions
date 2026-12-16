import { NextResponse } from "next/server";
import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { isUuid } from "@/lib/api/v1/pagination";
import { supabaseAdmin } from "@/lib/automations/admin-client";
import { SHOT_BUCKET } from "@/admissions/lib/staff-report";

/** GET /api/admissions/report/shot/[id] — a screenshot sent with a report (ADR 0058): admins of the account only, since it
 * may show families' names and phones. The GitHub issue links here and never carries the picture. */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!isUuid(id)) return NextResponse.json({ error: "Not a valid id" }, { status: 400 });
  try {
    const { accountId } = await requireRole("admin");
    const { data, error } = await supabaseAdmin().storage.from(SHOT_BUCKET).download(`${accountId}/${id}`);
    if (error || !data) return NextResponse.json({ error: "No screenshot" }, { status: 404 });
    return new Response(data, { headers: { "Content-Type": data.type || "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox" } });
  } catch (err) {
    return toErrorResponse(err);
  }
}
