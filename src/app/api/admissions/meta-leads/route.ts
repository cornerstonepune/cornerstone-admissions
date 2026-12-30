// Meta's lead-ad webhook (ADR 0061): a parent sent the form inside an Instagram or Facebook ad. Public, so Meta's
// signature (META_APP_SECRET, as the WhatsApp webhook) is the only way in. It names the lead's id only; the answers are
// read from Meta afterwards. Setup: docs/meta-ads-setup.md.
import { NextResponse, after } from "next/server";
import { metaLeadsConfig, readLeadgen, runMetaLeads, storeLeads } from "@/admissions/lib/meta-leads";
import { supabaseAdmin } from "@/lib/automations/admin-client";
import { readCappedBody } from "@/lib/whatsapp/webhook-body";
import { verifyMetaWebhookSignature, verifyTokenMatches } from "@/lib/whatsapp/webhook-signature";

export const maxDuration = 60;

/** Meta's one-time check when the webhook is saved. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const expected = process.env.META_LEADS_VERIFY_TOKEN?.trim();
  const challenge = q.get("hub.challenge");
  if (!expected || !challenge || q.get("hub.mode") !== "subscribe" || !verifyTokenMatches(expected, q.get("hub.verify_token") ?? ""))
    return NextResponse.json({ error: "Verification failed" }, { status: 403 });
  return new Response(challenge, { headers: { "Content-Type": "text/plain" } });
}

export async function POST(request: Request) {
  const raw = await readCappedBody(request, 256_000);
  if (raw === null) return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  if (!verifyMetaWebhookSignature(raw, request.headers.get("x-hub-signature-256")))
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  const cfg = metaLeadsConfig();
  if (!cfg) return NextResponse.json({ error: "Not set up yet" }, { status: 503 }); // Meta tries again later
  let body: unknown;
  try {
    // Meta's ids can pass 2^53: a bare number would be rounded into someone else's, so it is read as text.
    body = JSON.parse(raw.replace(/(:\s*)(\d{16,})(?=\s*[,}\]])/g, '$1"$2"'));
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const refs = readLeadgen(body, cfg.pageId);
  try {
    await storeLeads(supabaseAdmin(), cfg.accountId, refs);
  } catch (e) {
    console.error("[meta-leads] couldn't store:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Could not store the lead" }, { status: 500 });
  }
  // After the answer, so Meta isn't kept waiting; the cron finishes anything this doesn't.
  after(async () => {
    for (const r of refs) await runMetaLeads(r.leadgen_id);
  });
  return NextResponse.json({ received: refs.length });
}
