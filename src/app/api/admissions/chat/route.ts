import { NextResponse } from "next/server";
import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { isUuid } from "@/lib/api/v1/pagination";

const isUniqueViolation = (e: { code?: string } | null) => e?.code === "23505";

/**
 * POST /api/admissions/chat — { contact_id } → { conversation_id }: the parent's WhatsApp chat, made now if the family
 * has never written (an imported or added family). One chat per parent per account, as the webhook keeps it (unique
 * index, migration 036). Opening a chat sends nothing: the Inbox then offers a template until the parent writes.
 * Agent and up; runs as the caller, so RLS keeps the contact and the chat in the caller's account.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { contact_id?: unknown } | null;
  const contactId = body?.contact_id;
  if (typeof contactId !== "string" || !isUuid(contactId)) {
    return NextResponse.json({ error: "Not a valid id" }, { status: 400 });
  }
  try {
    const { supabase, accountId, userId } = await requireRole("agent");
    const { data: contact, error: contactError } = await supabase
      .from("contacts")
      .select("id, phone")
      .eq("id", contactId)
      .eq("account_id", accountId)
      .maybeSingle();
    if (contactError) return NextResponse.json({ error: contactError.message }, { status: 500 });
    if (!contact) return NextResponse.json({ error: "No such parent" }, { status: 404 });
    if (!contact.phone) return NextResponse.json({ error: "This parent has no WhatsApp number" }, { status: 422 });

    const find = async () => {
      const { data, error } = await supabase
        .from("conversations")
        .select("id")
        .eq("account_id", accountId)
        .eq("contact_id", contactId)
        .order("created_at", { ascending: true })
        .limit(1);
      if (error) throw new Error(error.message);
      return (data?.[0]?.id as string | undefined) ?? null;
    };

    const existing = await find();
    if (existing) return NextResponse.json({ conversation_id: existing, created: false });

    const { data: made, error } = await supabase
      .from("conversations")
      .insert({ account_id: accountId, user_id: userId, contact_id: contactId })
      .select("id")
      .maybeSingle();
    if (error || !made) {
      if (isUniqueViolation(error)) {
        const raced = await find(); // the parent wrote, or another click made it, a moment ago
        if (raced) return NextResponse.json({ conversation_id: raced, created: false });
      }
      return NextResponse.json({ error: error?.message ?? "Could not open the chat" }, { status: 500 });
    }
    return NextResponse.json({ conversation_id: made.id, created: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
