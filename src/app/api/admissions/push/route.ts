import { NextResponse } from "next/server";
import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { supabaseAdmin } from "@/lib/automations/admin-client";
import { isPushEndpoint } from "@/admissions/lib/push";

type Sub = { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
const ok = (s: Sub | null) =>
  !!s &&
  typeof s.endpoint === "string" &&
  isPushEndpoint(s.endpoint) &&
  s.endpoint.length <= 1000 &&
  typeof s.keys?.p256dh === "string" &&
  s.keys.p256dh.length > 0 &&
  s.keys.p256dh.length <= 200 &&
  typeof s.keys?.auth === "string" &&
  s.keys.auth.length > 0 &&
  s.keys.auth.length <= 100;

/**
 * POST /api/admissions/push — the browser's PushSubscription JSON: turn alerts on for this device (ADR 0051). Any member.
 * A device belongs to whoever turned alerts on there last (a shared office laptop moves to the new person), so the row
 * is written with the service role, keyed by endpoint, always as the caller.
 * DELETE /api/admissions/push — { endpoint }: turn them off for this device.
 */
export async function POST(request: Request) {
  const sub = (await request.json().catch(() => null)) as Sub | null;
  if (!ok(sub)) return NextResponse.json({ error: "Not a push subscription" }, { status: 400 });
  try {
    const { accountId, userId } = await requireRole("viewer");
    const ua = request.headers.get("user-agent")?.slice(0, 300) ?? null;
    const { error } = await supabaseAdmin()
      .from("push_subscriptions")
      .upsert(
        {
          account_id: accountId,
          user_id: userId,
          endpoint: sub!.endpoint as string,
          p256dh: sub!.keys!.p256dh as string,
          auth: sub!.keys!.auth as string,
          user_agent: ua,
        },
        { onConflict: "endpoint" },
      );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(request: Request) {
  const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint !== "string") return NextResponse.json({ error: "Not a push subscription" }, { status: 400 });
  try {
    const { supabase } = await requireRole("viewer");
    // Own rows only (RLS).
    const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", body.endpoint);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
