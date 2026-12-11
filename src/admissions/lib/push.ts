// Phone alerts for new WhatsApp messages (ADR 0051): the webhook calls notifyNewMessage after storing a parent's
// message, and every browser or installed app where a staff member of the account turned alerts on gets a push.
// A subscription the push service says is gone (404/410) is deleted. Never throws: an alert must not cost a message.
import webpush from "web-push";
import { supabaseAdmin } from "@/lib/automations/admin-client";
import { familyLabel } from "./family-label";

export function vapid(env: NodeJS.ProcessEnv = process.env) {
  const publicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: env.VAPID_SUBJECT?.trim() || "mailto:admissions@cornerstoneschool.in" };
}

const KIND: Record<string, string> = {
  image: "Photo",
  video: "Video",
  audio: "Voice note",
  document: "Document",
  sticker: "Sticker",
  location: "Location",
  contacts: "Contact card",
};

/** The alert's words: who (Parent (Child)) and the start of what they sent. */
export function alertFor(
  contact: { name?: string | null; phone?: string | null; child_name?: string | null },
  contentType: string,
  text: string | null | undefined,
) {
  const body = (text ?? "").trim() || KIND[contentType] || "New message";
  return { title: familyLabel(contact, "A parent"), body: body.length > 140 ? `${body.slice(0, 139)}…` : body };
}

export async function notifyNewMessage(input: {
  accountId: string;
  conversationId: string;
  contactId: string;
  contentType: string;
  text: string | null | undefined;
}): Promise<{ sent: number; removed: number; skipped?: string }> {
  const keys = vapid();
  if (!keys) return { sent: 0, removed: 0, skipped: "not configured" };
  const run = { sent: 0, removed: 0 };
  try {
    const db = supabaseAdmin();
    const [{ data: subs, error }, { data: contact }] = await Promise.all([
      db.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("account_id", input.accountId),
      db.from("contacts").select("name, phone, leads(child_name, created_at)").eq("id", input.contactId).maybeSingle(),
    ]);
    if (error) throw new Error(error.message);
    if (!subs?.length) return run;
    const leads = ((contact as { leads?: { child_name: string | null; created_at: string }[] } | null)?.leads ?? [])
      .slice()
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const who = {
      name: (contact as { name?: string | null } | null)?.name,
      phone: (contact as { phone?: string | null } | null)?.phone,
      child_name: leads.find((l) => l.child_name?.trim())?.child_name ?? null,
    };
    const payload = JSON.stringify({
      ...alertFor(who, input.contentType, input.text),
      url: `/inbox?c=${input.conversationId}`,
      tag: input.conversationId, // one alert per chat: a newer message replaces the older alert
    });
    webpush.setVapidDetails(keys.subject, keys.publicKey, keys.privateKey);
    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
            TTL: 3600,
            urgency: "high",
          });
          run.sent++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            await db.from("push_subscriptions").delete().eq("id", s.id);
            run.removed++;
          } else console.error("[push] send failed:", status ?? (e instanceof Error ? e.message : e));
        }
      }),
    );
  } catch (e) {
    console.error("[push] failed:", e instanceof Error ? e.message : e);
  }
  return run;
}
