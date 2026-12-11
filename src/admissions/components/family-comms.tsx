"use client";
// The family page's whole communication history (ADR 0054): WhatsApp messages (one entry per day, every message in
// full) and emails, beside the calls, meetings and stage moves the lead panel already shows. Read under RLS.
import { useEffect, useState } from "react";
import { Mail, MessageCircle } from "lucide-react";

import { createClient } from "@/lib/supabase/client";
import { istDay } from "@/admissions/lib/conversation-extract";
import { EMAIL_SELECT, EmailCard, type EmailRow } from "./inbox-email";
import type { Entry } from "./parts";

interface WaMessage {
  id: string;
  sender_type: "customer" | "agent" | "bot";
  content_type: string;
  content_text: string | null;
  template_name: string | null;
  created_at: string;
}

export type Channel = "whatsapp" | "email";
export type TimelineEntry = Entry & { at: string; channel?: Channel };

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** What a WhatsApp message says, in words, whatever its kind. */
function words(m: WaMessage): string {
  if (m.content_text?.trim()) return m.content_text.trim();
  if (m.content_type === "template") return `Template: ${m.template_name ?? "message"}`;
  return `(${m.content_type})`;
}

/** The family's WhatsApp messages and emails, newest 400 of each. Null while loading. */
export function useFamilyComms(contactId: string | null | undefined, parentLabel: string) {
  const [entries, setEntries] = useState<TimelineEntry[] | null>(null);
  useEffect(() => {
    if (!contactId) return;
    let live = true;
    const db = createClient();
    void (async () => {
      const { data: convs } = await db.from("conversations").select("id").eq("contact_id", contactId);
      const ids = (convs ?? []).map((c) => c.id as string);
      const [wa, mail] = await Promise.all([
        ids.length
          ? db
              .from("messages")
              .select("id, sender_type, content_type, content_text, template_name, created_at")
              .in("conversation_id", ids)
              .order("created_at", { ascending: false })
              .limit(400)
          : Promise.resolve({ data: [] as WaMessage[] }),
        db.from("email_messages").select(EMAIL_SELECT).eq("contact_id", contactId).order("sent_at", { ascending: false }).limit(400),
      ]);
      if (!live) return;
      const out: TimelineEntry[] = [];
      // one entry per day of WhatsApp, every message in it in full, in order
      const days = new Map<string, WaMessage[]>();
      for (const m of ((wa.data ?? []) as WaMessage[]).slice().reverse()) {
        const d = istDay(m.created_at);
        days.set(d, [...(days.get(d) ?? []), m]);
      }
      for (const [day, list] of days) {
        const last = list[list.length - 1];
        out.push({
          key: `wa-${day}`,
          at: last.created_at,
          channel: "whatsapp",
          kind: "whatsapp",
          icon: MessageCircle,
          title: `WhatsApp · ${list.length} ${list.length === 1 ? "message" : "messages"}`,
          when: when(list[0].created_at),
          body: (
            <ul className="m-0 grid list-none gap-1 p-0">
              {list.map((m) => (
                <li key={m.id} className="whitespace-pre-wrap break-words text-muted-foreground">
                  <b className="font-semibold text-foreground">{m.sender_type === "customer" ? parentLabel : "School"}</b>{" "}
                  <span className="tabular-nums">{time(m.created_at)}</span>: {words(m)}
                </li>
              ))}
            </ul>
          ),
        });
      }
      for (const e of (mail.data ?? []) as unknown as EmailRow[]) {
        out.push({
          key: `em-${e.id}`,
          at: e.sent_at,
          channel: "email",
          kind: "email",
          icon: Mail,
          title: e.direction === "in" ? `Email from ${e.from_name ?? parentLabel}` : "Email to parent",
          line: e.subject || undefined,
          when: when(e.sent_at),
          body: <EmailCard email={{ ...e, subject: "" }} canEdit={false} />,
        });
      }
      setEntries(out);
    })();
    return () => {
      live = false;
    };
  }, [contactId, parentLabel]);
  return entries;
}
