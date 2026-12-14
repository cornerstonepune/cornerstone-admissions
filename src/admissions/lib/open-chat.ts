// The parent's WhatsApp chat, found or made (POST /api/admissions/chat). Used by the family panel and New message.
export async function openParentChat(contactId: string): Promise<{ conversationId: string } | { error: string }> {
  try {
    const res = await fetch("/api/admissions/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contact_id: contactId }),
    });
    const body = (await res.json().catch(() => ({}))) as { conversation_id?: string; error?: string };
    if (!res.ok || !body.conversation_id) return { error: body.error ?? "Could not open the chat" };
    return { conversationId: body.conversation_id };
  } catch {
    return { error: "Could not open the chat" };
  }
}
