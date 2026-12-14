"use client";

// Inbox › New chat (Nimish, 11 Dec): find a family by parent, child or number and open their WhatsApp chat, as on a
// phone. A family not with us yet is added first (Add a family), so every chat has a family behind it.
// 14 Dec: "New message", because the same thread is where the first email to a family is written (Email switch).
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageCirclePlus } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import { familyLabel } from "@/admissions/lib/family-label";
import { openParentChat } from "@/admissions/lib/open-chat";

interface Found {
  id: string;
  name: string | null;
  phone: string;
  child_name: string | null;
}

type Row = { id: string; name: string | null; phone: string; leads?: { child_name: string | null; created_at: string }[] };
const childOf = (r: Row) =>
  [...(r.leads ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)).find((l) => l.child_name?.trim())?.child_name ?? null;

/** Parents whose name, number or child's name holds the text; at most 8, families with a phone only. */
export async function findFamilies(text: string): Promise<Found[]> {
  const q = text.trim().replace(/[%,()]/g, " ");
  if (q.length < 2) return [];
  const db = createClient();
  const digits = q.replace(/\D/g, "");
  const select = "id, name, phone, leads(child_name, created_at)";
  const [byParent, byChild] = await Promise.all([
    db
      .from("contacts")
      .select(select)
      .or(digits.length >= 4 ? `name.ilike.%${q}%,phone.ilike.%${digits}%` : `name.ilike.%${q}%`)
      .neq("phone", "")
      .limit(8),
    db.from("leads").select(`contact:contacts(${select})`).ilike("child_name", `%${q}%`).limit(8),
  ]);
  const rows = new Map<string, Found>();
  const add = (r: Row | null | undefined) => {
    if (r?.id && r.phone && !rows.has(r.id)) rows.set(r.id, { id: r.id, name: r.name, phone: r.phone, child_name: childOf(r) });
  };
  for (const r of (byParent.data ?? []) as unknown as Row[]) add(r);
  for (const l of (byChild.data ?? []) as unknown as { contact: Row | null }[]) add(l.contact);
  return [...rows.values()].slice(0, 8);
}

export function NewChat() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [found, setFound] = useState<Found[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      findFamilies(text).then((r) => live && setFound(r));
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [text]);

  const pick = async (id: string) => {
    setBusy(id);
    const r = await openParentChat(id);
    setBusy(null);
    if ("error" in r) return toast.error(r.error);
    setOpen(false);
    setText("");
    router.push(`/inbox?c=${r.conversationId}`);
  };

  return (
    <>
      <button type="button" className="b-act" data-action="send" onClick={() => setOpen(true)}>
        <span className="b-act-i" aria-hidden>
          <MessageCirclePlus className="size-4" />
        </span>
        New message
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="gap-[var(--space-3)]">
          <DialogTitle>New message</DialogTitle>
          <DialogDescription>
            Find the family by parent, child or number. Their thread opens: pick WhatsApp or Email above the box. On
            WhatsApp, a parent who hasn&apos;t written in the last 24 hours gets an approved template first. For email,
            type their address if it isn&apos;t on file; it&apos;s saved to the family.
          </DialogDescription>
          <input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Parent, child or number"
            aria-label="Parent, child or number"
            className="min-h-11 w-full rounded-[var(--radius-control)] border border-input bg-background px-2 text-label text-foreground"
          />
          <ul className="flex flex-col" aria-label="Families found">
            {found.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => pick(f.id)}
                  className="flex min-h-11 w-full items-center justify-between gap-[var(--space-2)] rounded-[var(--radius-control)] px-2 text-left text-label hover:bg-muted"
                >
                  <span className="font-semibold text-[var(--ink)]">{familyLabel(f)}</span>
                  <span className="text-meta text-[var(--ink-muted)] tabular-nums">{busy === f.id ? "Opening…" : f.phone}</span>
                </button>
              </li>
            ))}
          </ul>
          {text.trim().length >= 2 && !found.length ? (
            <p className="text-label text-[var(--ink-muted)]">
              No family found.{" "}
              <Link href="/quick-add" className="font-semibold text-[var(--action)] underline">
                Add a family
              </Link>{" "}
              first, then start the chat from here.
            </p>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
