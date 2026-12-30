"use client";
// admissions@ email in the Inbox (ADR 0054): one thread per family, WhatsApp and email together. This file holds the
// email parts the Inbox page and the family page compose: the filter tags, an email card, the reply-by-email composer,
// and the "Not linked" list with Link to family. Nothing here sends without a press of Send, and only to one parent.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ChevronDown, Link2, Mail, Megaphone, MessageCircle, Paperclip, Plus, Send, X } from "lucide-react";

import { createClient } from "@/lib/supabase/client";
import { EMAIL_TAGS } from "@/admissions/lib/email-tags";
import { shortWhen } from "@/admissions/lib/short-when";
import { Count } from "./parts";

export interface EmailRow {
  id: string;
  conversation_id: string | null;
  contact_id: string | null;
  direction: "in" | "out";
  from_email: string;
  from_name: string | null;
  party_email: string;
  to_emails: string[];
  subject: string;
  body_text: string;
  quoted_text: string | null;
  attachments: { id: string; filename: string; mime: string; size: number }[];
  tags: string[];
  sent_at: string;
  sent_by: string | null;
  read_at: string | null;
}

export const EMAIL_SELECT =
  "id, conversation_id, contact_id, direction, from_email, from_name, party_email, to_emails, subject, body_text, " +
  "quoted_text, attachments, tags, sent_at, sent_by, read_at";

export type Channel = "all" | "whatsapp" | "email" | "instagram" | "unlinked";

/**
 * Not linked, but almost never a parent: the school's own staff, no-reply and list/notification boxes. Kept out of
 * the Not linked count and list by default, one press away under "Staff and system mail" (Inbox redesign, 11 Dec).
 */
const SCHOOL_DOMAIN = /@([a-z0-9-]+\.)*cornerstoneschool\.in$/i;
// no-reply / newsletter / notification(s) anywhere in the name; plain role boxes only as the whole name
const SYSTEM_BOX =
  /^(.*[+._-])?(no[-_]?reply|do[-_]?not[-_]?reply|newsletters?|notifications?|mailer-daemon|bounces?)([+._-].*)?@|^(news|marketing|alerts?|updates|digest|notify|mailer)@/i;
export const isQuietSender = (party: string) => SCHOOL_DOMAIN.test(party) || SYSTEM_BOX.test(party);

export interface UnlinkedSender {
  party: string;
  name: string | null;
  latest: EmailRow;
  count: number;
  unread: number;
  tags: string[];
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
/** What an email is about, for a list row: its first two lines past the greeting. */
export const gist = (body: string) =>
  body
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^(hello|hi|hey|dear|good (morning|afternoon|evening)|namaste|respected)\b[^.?!]{0,40}[,!]?$/i.test(l))
    .slice(0, 2)
    .join(" ");
const ATTACH_MAX = 4_000_000; // same as ATTACH_MAX_BYTES on the server
const kb = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

/** A labelled line in a family thread where WhatsApp gives way to email, or back. */
export function ChannelLine({ channel }: { channel: "whatsapp" | "email" }) {
  const email = channel === "email";
  return (
    <div data-block="ChannelLine" role="separator" className="flex items-center gap-[var(--space-2)] py-[var(--space-1)]">
      <span className={`h-px flex-1 ${email ? "bg-[var(--kind-objective)]" : "bg-[var(--state-ok)]"} opacity-40`} />
      <span
        className={`inline-flex items-center gap-1 rounded-full border px-[var(--space-2)] py-0.5 text-label font-semibold ${
          email
            ? "border-[var(--kind-objective)] bg-card text-[var(--kind-objective)]"
            : "border-[var(--state-ok)] bg-card text-[var(--state-ok)]"
        }`}
      >
        {email ? <Mail aria-hidden className="size-3" /> : <MessageCircle aria-hidden className="size-3" />}
        {email ? "Email" : "WhatsApp"}
      </span>
      <span className={`h-px flex-1 ${email ? "bg-[var(--kind-objective)]" : "bg-[var(--state-ok)]"} opacity-40`} />
    </div>
  );
}

/** Each family's newest email time, and the senders not linked to a family yet. Reloads on `resyncToken`. */
export function useInboxEmail(resyncToken = 0) {
  const [emailAt, setEmailAt] = useState<Map<string, string>>(new Map());
  const [unlinked, setUnlinked] = useState<UnlinkedSender[]>([]);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => {
    let live = true;
    const db = createClient();
    void (async () => {
      const [linked, loose] = await Promise.all([
        db
          .from("email_messages")
          .select("conversation_id, sent_at")
          .not("conversation_id", "is", null)
          .order("sent_at", { ascending: false })
          .limit(3000),
        db
          .from("email_messages")
          .select(EMAIL_SELECT)
          .is("conversation_id", null)
          .is("hidden_at", null)
          .order("sent_at", { ascending: false })
          .limit(500),
      ]);
      if (!live) return;
      const at = new Map<string, string>();
      for (const r of (linked.data ?? []) as { conversation_id: string; sent_at: string }[]) {
        if (!at.has(r.conversation_id)) at.set(r.conversation_id, r.sent_at);
      }
      setEmailAt(at);
      const groups = new Map<string, UnlinkedSender>();
      for (const e of (loose.data ?? []) as unknown as EmailRow[]) {
        const g = groups.get(e.party_email);
        if (!g) {
          groups.set(e.party_email, {
            party: e.party_email,
            name: e.direction === "in" ? e.from_name : null,
            latest: e,
            count: 1,
            unread: e.read_at ? 0 : 1,
            tags: [...e.tags],
          });
        } else {
          g.count++;
          if (!e.read_at) g.unread++;
          if (!g.name && e.direction === "in") g.name = e.from_name;
          for (const t of e.tags) if (!g.tags.includes(t)) g.tags.push(t);
        }
      }
      setUnlinked([...groups.values()]);
    })();
    return () => {
      live = false;
    };
  }, [resyncToken, tick]);
  return { emailAt, unlinked, reload };
}

/**
 * Families with WhatsApp in their thread, for the WhatsApp filter. A family with no email is a WhatsApp thread; for
 * the few who also emailed, one look at messages says whether any WhatsApp is there too.
 */
export function useWhatsAppIds(conversationIds: string[], emailIds: Set<string>, resyncToken = 0) {
  const [withChat, setWithChat] = useState<Set<string>>(new Set());
  const mixed = useMemo(() => [...emailIds].sort(), [emailIds]);
  const key = mixed.join(",");
  useEffect(() => {
    if (!mixed.length) return;
    let live = true;
    // one row per family (a busy chat must not use up the API's row cap and hide the others)
    const db = createClient();
    void Promise.all(
      mixed.map((id) =>
        db
          .from("messages")
          .select("conversation_id")
          .eq("conversation_id", id)
          .limit(1)
          .then(({ data }) => (data?.length ? id : null)),
      ),
    ).then((ids) => {
      if (live) setWithChat(new Set(ids.filter((x): x is string => Boolean(x))));
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `mixed`
  }, [key, resyncToken]);
  return useMemo(() => new Set(conversationIds.filter((id) => !emailIds.has(id) || withChat.has(id))), [conversationIds, emailIds, withChat]);
}

/** The Inbox's filter tags: All, Email (families who emailed), Not linked. Counts on each. */
export function ChannelTags({
  value,
  onChange,
  all,
  whatsapp,
  email,
  instagram = 0,
  unlinked,
}: {
  value: Channel;
  onChange: (c: Channel) => void;
  all: number;
  whatsapp: number;
  email: number;
  /** chats opened by an ad form; the tag shows once there is one */
  instagram?: number;
  unlinked: number;
}) {
  const tag = (c: Channel, label: ReactNode, n: number) => (
    <button type="button" aria-pressed={value === c} onClick={() => onChange(c)} className="max-sm:flex-1 max-sm:justify-center max-sm:px-[var(--space-1)]">
      {label} <Count n={n} />
    </button>
  );
  return (
    <nav className="b-seg max-sm:w-full max-sm:flex-wrap" aria-label="Show" data-block="ChannelTags">
      {tag("all", "All", all)}
      {tag(
        "whatsapp",
        <>
          <MessageCircle data-icon aria-hidden className="size-3.5 text-[var(--state-ok)] max-sm:hidden" />
          WhatsApp
        </>,
        whatsapp,
      )}
      {tag(
        "email",
        <>
          <Mail data-icon aria-hidden className="size-3.5 text-[var(--kind-objective)] max-sm:hidden" />
          Email
        </>,
        email,
      )}
      {instagram || value === "instagram"
        ? tag(
            "instagram",
            <>
              <Megaphone data-icon aria-hidden className="size-3.5 text-[var(--action)] max-sm:hidden" />
              Instagram
            </>,
            instagram,
          )
        : null}
      {tag("unlinked", "Not linked", unlinked)}
    </nav>
  );
}

/** One email in a thread: who, subject, the new text (quoted history folded), attachments, tags, and its own Reply. */
export function EmailCard({
  email,
  onReply,
  onTags,
  canEdit = true,
}: {
  email: EmailRow;
  onReply?: (e: EmailRow) => void;
  onTags?: (e: EmailRow, tags: string[]) => void;
  canEdit?: boolean;
}) {
  const [quoted, setQuoted] = useState(false);
  const out = email.direction === "out";
  const who = out ? "Email to parent" : `Email from ${email.from_name ?? email.from_email}`;
  const address = out ? email.party_email : email.from_email;
  const free = EMAIL_TAGS.filter((t) => !email.tags.includes(t));
  return (
    <article
      data-block="EmailCard"
      data-direction={email.direction}
      className={`grid max-w-[78%] shrink-0 gap-[var(--space-1)] rounded-[var(--radius-card)] border border-[var(--line)] border-l-4 border-l-[var(--kind-objective)] bg-card px-[var(--space-3)] py-[var(--space-2)] shadow-sm max-wide:max-w-full ${out ? "ml-auto" : ""}`}
    >
      {/* one line: envelope + who (address on hover) + when; the card's purple edge already says "email" */}
      <header className="flex items-center gap-[var(--space-1)] text-meta text-[var(--ink-muted)]">
        <Mail aria-label="Email" className="size-3.5 shrink-0 text-[var(--kind-objective)]" />
        <b className="min-w-0 truncate font-semibold text-[var(--ink)]" title={address}>
          {who}
        </b>
        <time className="ml-auto whitespace-nowrap tabular-nums" dateTime={email.sent_at}>
          {when(email.sent_at)}
        </time>
      </header>
      {email.subject ? <h4 className="m-0 text-body font-semibold text-[var(--ink)]">{email.subject}</h4> : null}
      <div className="whitespace-pre-wrap break-words text-body text-[var(--ink)]">{email.body_text || "(no text)"}</div>
      {email.quoted_text ? (
        <div>
          <button type="button" className="text-meta font-semibold text-[var(--action)]" onClick={() => setQuoted((q) => !q)}>
            {quoted ? "Hide quoted text" : "Show quoted text"}
          </button>
          {quoted ? (
            <div className="mt-1 whitespace-pre-wrap break-words border-l-2 border-[var(--line)] pl-[var(--space-2)] text-meta text-[var(--ink-muted)]">
              {email.quoted_text}
            </div>
          ) : null}
        </div>
      ) : null}
      {email.attachments.length ? (
        <div className="flex flex-wrap gap-1">
          {email.attachments.map((a, i) => (
            <a
              key={`${a.id}-${i}`}
              className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--line)] px-[var(--space-2)] py-0.5 text-meta text-[var(--ink)] hover:border-[var(--ink-faint)]"
              href={`/api/admissions/email/attachment?email_id=${email.id}&id=${encodeURIComponent(a.id)}`}
              download={a.filename}
            >
              <Paperclip aria-hidden className="size-3.5" />
              <span className="break-all">{a.filename}</span>
              <span className="text-[var(--ink-muted)]">· {kb(a.size)}</span>
            </a>
          ))}
        </div>
      ) : null}
      {((onTags && (email.tags.length || (!out && canEdit))) || (onReply && !out)) ? (
        <footer className="flex flex-wrap items-center gap-1">
          {(onTags ? email.tags : []).map((t) => (
            <span key={t} className="inline-flex items-center gap-0.5 rounded-full bg-[var(--surface)] px-2 text-label font-semibold text-[var(--ink-muted)]">
              {t}
              {canEdit && onTags ? (
                <button type="button" aria-label={`Remove tag ${t}`} onClick={() => onTags(email, email.tags.filter((x) => x !== t))}>
                  <X aria-hidden className="size-3" />
                </button>
              ) : null}
            </span>
          ))}
          {canEdit && onTags && !out && free.length ? (
            <label className="inline-flex items-center gap-0.5 rounded-full border border-dashed border-[var(--line-control)] px-2 text-label font-semibold text-[var(--ink-muted)]">
              <Plus aria-hidden className="size-3" />
              <select
                aria-label="Add a tag"
                className="bg-transparent"
                value=""
                onChange={(ev) => ev.target.value && onTags(email, [...email.tags, ev.target.value])}
              >
                <option value="">Tag</option>
                {free.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {onReply && !out ? (
            <button type="button" className="b-act ml-auto" data-action="send" onClick={() => onReply(email)}>
              <span className="b-act-i">
                <Send data-icon aria-hidden />
              </span>
              Reply
            </button>
          ) : null}
        </footer>
      ) : null}
    </article>
  );
}

/** Tags are a person's call after the system's first guess: saved straight away under RLS (agent and up). */
export async function saveTags(e: EmailRow, tags: string[]): Promise<boolean> {
  const { error } = await createClient().from("email_messages").update({ tags }).eq("id", e.id);
  return !error;
}

/** Marks the emails read (agent and up; a viewer's attempt is refused by RLS and changes nothing). */
export async function markRead(ids: string[]) {
  if (!ids.length) return;
  await createClient().from("email_messages").update({ read_at: new Date().toISOString() }).in("id", ids).is("read_at", null);
}

/** A family's emails, oldest first, for their thread and their timeline. */
export function useFamilyEmails(conversationId: string | null, resyncToken = 0) {
  const [rows, setRows] = useState<EmailRow[] | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => {
    if (!conversationId) return;
    let live = true;
    void createClient()
      .from("email_messages")
      .select(EMAIL_SELECT)
      .eq("conversation_id", conversationId)
      .order("sent_at", { ascending: true })
      .limit(500)
      .then(({ data }) => {
        if (!live) return;
        const list = (data ?? []) as unknown as EmailRow[];
        setRows(list);
        void markRead(list.filter((e) => !e.read_at).map((e) => e.id));
      });
    return () => {
      live = false;
    };
  }, [conversationId, resyncToken, tick]);
  const patch = useCallback((id: string, p: Partial<EmailRow>) => setRows((r) => r?.map((e) => (e.id === id ? { ...e, ...p } : e)) ?? r), []);
  return { rows: conversationId ? rows : [], reload, patch, setRows };
}

/** WhatsApp or Email for the reply, with why. A channel that can't be used is off, with the reason beside it. */
export function ChannelSwitch({
  value,
  onChange,
  note,
  emailOff,
  whatsappOff,
}: {
  value: "whatsapp" | "email";
  onChange: (v: "whatsapp" | "email") => void;
  note?: string | null;
  emailOff?: string | null;
  whatsappOff?: string | null;
}) {
  return (
    <div data-block="ChannelSwitch" className="flex min-w-0 items-center gap-[var(--space-2)] border-t-2 border-[var(--line-control)] bg-[var(--ground)] px-[var(--space-3)] pt-[var(--space-1)]">
      <span className="text-meta font-semibold text-[var(--ink)]">Reply by</span>
      <nav className="b-seg shrink-0" aria-label="Reply by">
        <button type="button" aria-pressed={value === "whatsapp"} disabled={Boolean(whatsappOff)} onClick={() => onChange("whatsapp")}>
          <MessageCircle data-icon aria-hidden className="size-3.5 text-[var(--state-ok)]" />
          WhatsApp
        </button>
        <button type="button" aria-pressed={value === "email"} disabled={Boolean(emailOff)} onClick={() => onChange("email")}>
          <Mail data-icon aria-hidden className="size-3.5 text-[var(--kind-objective)]" />
          Email
        </button>
      </nav>
      <span className="min-w-0 truncate text-meta text-[var(--ink-muted)] max-sm:hidden" title={whatsappOff ?? emailOff ?? note ?? undefined}>
        {whatsappOff ?? emailOff ?? note}
      </span>
    </div>
  );
}

/** Reply by email: to one parent, from admissions@, shown in its Gmail Sent too. */
export function EmailComposer({
  conversationId,
  replyTo,
  toLabel,
  recipients,
  needsAddress = false,
  needsSubject,
  onSent,
  onClearReply,
}: {
  conversationId: string | null;
  replyTo: EmailRow | null;
  toLabel: string;
  /** a family's addresses (both parents'): each shown and removable; the ones left are sent as `to` */
  recipients?: string[];
  /** the family has no email yet: ask for it (the server saves it to the family once sent) */
  needsAddress?: boolean;
  needsSubject: boolean;
  onSent: (e: EmailRow) => void;
  onClearReply?: () => void;
}) {
  const [text, setText] = useState("");
  const [subject, setSubject] = useState("");
  const [address, setAddress] = useState("");
  const [dropped, setDropped] = useState<string[]>([]);
  const picked = (recipients ?? []).filter((r) => !dropped.includes(r));
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = files.reduce((n, f) => n + f.size, 0);
  const tooBig = total > ATTACH_MAX;
  const addFiles = (list: FileList | null) => {
    if (!list) return;
    setFiles((f) => {
      const all = [...f, ...Array.from(list)];
      setError(all.length > 5 ? "Up to 5 files on one email: the first 5 are attached." : null);
      return all.slice(0, 5);
    });
  };
  const send = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!text.trim() || busy || tooBig || (needsAddress && !address.trim())) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("text", text);
      if (conversationId) form.set("conversation_id", conversationId);
      if (replyTo) form.set("reply_to_id", replyTo.id);
      if (needsSubject && !replyTo) form.set("subject", subject);
      if (needsAddress) form.set("to", address);
      else for (const r of picked) form.append("to", r);
      for (const f of files) form.append("files", f, f.name);
      const res = await fetch("/api/admissions/email/send", { method: "POST", body: form });
      const body = (await res.json().catch(() => ({}))) as { email?: EmailRow; error?: string };
      if (!res.ok || !body.email) return setError(body.error ?? "Couldn't send. Nothing was sent.");
      setText("");
      setSubject("");
      setAddress("");
      setFiles([]);
      onSent(body.email);
    } catch {
      setError("Couldn't send. Nothing was sent.");
    } finally {
      setBusy(false);
    }
  };
  const subjectLine = replyTo ? `Re: ${replyTo.subject.replace(/^re:\s*/i, "") || "Your message"}` : null;
  // grows with the text, from one line up to about eight, like WhatsApp's box (Inbox redesign: composer was too tall)
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  return (
    <form data-block="EmailComposer" onSubmit={send} className="grid gap-[var(--space-1)] bg-[var(--ground)] px-[var(--space-3)] pb-[var(--space-2)] pt-[var(--space-1)]">
      {needsAddress ? (
        <input
          aria-label="Parent's email"
          type="email"
          inputMode="email"
          autoComplete="off"
          required
          maxLength={254}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Parent's email: saved to the family when you send"
          className="h-[var(--tap)] rounded-[var(--radius-control)] border border-[var(--line-control)] bg-[var(--ground)] px-[var(--space-2)] text-body"
        />
      ) : (
        <p className="m-0 flex min-w-0 flex-wrap items-center gap-x-[var(--space-1)] gap-y-0.5 text-meta text-[var(--ink-muted)]">
          {recipients && recipients.length > 1 ? (
            <>
              <span>To</span>
              {recipients.map((r) =>
                dropped.includes(r) ? (
                  <button
                    key={r}
                    type="button"
                    className="whitespace-nowrap text-[var(--action)]"
                    onClick={() => setDropped((d) => d.filter((x) => x !== r))}
                    title="Add back to this email"
                  >
                    + {r}
                  </button>
                ) : (
                  <span
                    key={r}
                    className="inline-flex max-w-full items-center gap-1 rounded-[var(--radius-control)] border border-[var(--line)] bg-card px-[var(--space-1)] font-semibold text-[var(--ink)]"
                  >
                    <span className="min-w-0 truncate">{r}</span>
                    {picked.length > 1 ? (
                      <button
                        type="button"
                        aria-label={`Leave ${r} off this email`}
                        className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
                        onClick={() => setDropped((d) => [...d, r])}
                      >
                        <X aria-hidden className="size-3.5" />
                      </button>
                    ) : null}
                  </span>
                ),
              )}
              {subjectLine ? <span className="min-w-0 truncate">· {subjectLine}</span> : null}
            </>
          ) : (
            <span className="min-w-0 truncate">
              To <b className="font-semibold text-[var(--ink)]">{toLabel}</b>
              {subjectLine ? <> · {subjectLine}</> : null}
            </span>
          )}
          {replyTo && onClearReply ? (
            <button type="button" className="shrink-0 whitespace-nowrap text-[var(--action)]" onClick={onClearReply}>
              New subject
            </button>
          ) : null}
        </p>
      )}
      {needsSubject && !replyTo ? (
        <input
          aria-label="Subject"
          required
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Subject"
          className="h-[var(--tap)] rounded-[var(--radius-control)] border border-[var(--line-control)] bg-[var(--ground)] px-[var(--space-2)] text-body"
        />
      ) : null}
      {files.length ? (
        <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--line)] bg-card px-[var(--space-2)] py-0.5 text-meta">
              <Paperclip aria-hidden className="size-3.5" />
              <span className="max-w-60 truncate">{f.name}</span>
              <span className="text-[var(--ink-muted)]">· {kb(f.size)}</span>
              <button type="button" aria-label={`Remove ${f.name}`} className="text-[var(--ink-muted)] hover:text-[var(--ink)]" onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}>
                <X aria-hidden className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {/* one row: Attach, the box, Send */}
      <div className="flex items-end gap-[var(--space-1)]">
        <label className="b-act shrink-0 cursor-pointer" data-action="upload" title="Attach files: up to 5, 4 MB together">
          <span className="b-act-i">
            <Paperclip data-icon aria-hidden />
          </span>
          <span className="max-sm:sr-only">Attach</span>
          <input
            type="file"
            multiple
            className="sr-only"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        <textarea
          aria-label="Email"
          value={text}
          ref={box}
          onChange={(e) => setText(e.target.value)}
          rows={1}
          placeholder="Write the email…"
          className="max-h-48 min-h-[var(--tap)] min-w-0 flex-1 resize-none rounded-[var(--radius-control)] border border-[var(--line-control)] bg-[var(--ground)] px-[var(--space-2)] py-[var(--space-1)] text-body leading-relaxed"
        />
        <button
          type="submit"
          className="b-act b-act-primary shrink-0"
          data-action="send"
          disabled={busy || !text.trim() || tooBig || (needsAddress && !address.trim())}
          title="Goes from admissions@ to the addresses shown only"
        >
          <span className="b-act-i">
            <Send data-icon aria-hidden />
          </span>
          <span className="max-sm:sr-only">{busy ? "Sending…" : "Send email"}</span>
        </button>
      </div>
      {tooBig ? (
        <p role="alert" className="m-0 text-meta font-semibold text-[var(--state-late)]">
          Files are {kb(total)}; up to 4 MB together.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="m-0 text-meta font-semibold text-[var(--state-late)]">
          {error}
        </p>
      ) : null}
    </form>
  );
}

/**
 * The email side of an open family thread: its emails as thread items, the channel switch, and the email composer
 * when Email is picked. The reply goes by the channel the parent last used, unless staff switch.
 */
export function useFamilyEmailThread({
  conversationId,
  contactEmail,
  contactEmail2 = null,
  lastWhatsAppAt,
  hasPhone,
  resyncToken,
  onSent,
}: {
  conversationId: string | null;
  contactEmail: string | null;
  /** the second parent's email (migration 135) */
  contactEmail2?: string | null;
  lastWhatsAppAt: string | null;
  hasPhone: boolean;
  resyncToken: number;
  onSent?: () => void;
}) {
  const { rows, patch, setRows } = useFamilyEmails(conversationId, resyncToken);
  // both belong to the open family: switching families starts again from the parent's last channel
  const [pickedFor, setPickedFor] = useState<{ id: string | null; v: "whatsapp" | "email" } | null>(null);
  const [replyFor, setReplyFor] = useState<{ id: string | null; e: EmailRow } | null>(null);
  const picked = pickedFor?.id === conversationId ? pickedFor.v : null;
  const replyTo = replyFor?.id === conversationId ? replyFor.e : null;
  const setPicked = useCallback((v: "whatsapp" | "email") => setPickedFor({ id: conversationId, v }), [conversationId]);
  const setReplyTo = useCallback((e: EmailRow | null) => setReplyFor(e ? { id: conversationId, e } : null), [conversationId]);

  const lastIn = useMemo(() => [...(rows ?? [])].reverse().find((e) => e.direction === "in") ?? null, [rows]);
  const lastEmail = rows?.length ? rows[rows.length - 1] : null;
  const emailFirst = Boolean(lastEmail && (!lastWhatsAppAt || Date.parse(lastEmail.sent_at) > Date.parse(lastWhatsAppAt)));
  const canEmail = Boolean(rows?.length || contactEmail);
  // a family with no email yet can still be emailed: the composer asks for the address and saves it to the family
  const channel = picked ?? (emailFirst && canEmail ? "email" : hasPhone ? "whatsapp" : "email");
  // as the server picks it: the email chosen, else the parent's last, else the last one sent to them
  const target = replyTo ?? lastIn ?? lastEmail;
  const to = target?.party_email ?? contactEmail ?? "";
  // who it can go to: the address replied to and both parents' saved addresses, all picked to start with (14 Dec)
  const recipients = [...new Set([to, contactEmail, contactEmail2].map((a) => (a ?? "").trim().toLowerCase()).filter(Boolean))];

  const reply = useCallback(
    (e: EmailRow) => {
      setReplyTo(e);
      setPicked("email");
    },
    [setReplyTo, setPicked],
  );
  const tags = useCallback(
    async (e: EmailRow, t: string[]) => {
      patch(e.id, { tags: t });
      if (!(await saveTags(e, t))) patch(e.id, { tags: e.tags });
    },
    [patch],
  );

  const extraItems = useMemo(
    () => (rows ?? []).map((e) => ({ id: `email-${e.id}`, created_at: e.sent_at, node: <EmailCard email={e} onReply={reply} onTags={tags} /> })),
    [rows, reply, tags],
  );

  if (!conversationId) return { extraItems: [], composerHeader: null, composer: undefined };
  const note =
    channel === "email"
      ? emailFirst
        ? "Email, because the parent last wrote by email."
        : null
      : emailFirst
        ? null
        : rows?.length
          ? "WhatsApp, because the parent last wrote on WhatsApp."
          : null;
  const composerHeader = (
    <ChannelSwitch
      value={channel}
      onChange={setPicked}
      note={channel === "email" && !to ? "No email on file yet: type it below and it's saved to the family." : note}
      whatsappOff={hasPhone ? null : "WhatsApp needs a phone number on the family."}
    />
  );
  const composer =
    channel === "email" ? (
      <EmailComposer
        key={conversationId}
        conversationId={conversationId}
        replyTo={target}
        toLabel={to}
        recipients={recipients}
        needsAddress={!to}
        needsSubject={!target}
        onClearReply={target ? () => setReplyTo(null) : undefined}
        onSent={(e) => {
          setRows((r) => [...(r ?? []), e]);
          setReplyTo(null);
          onSent?.();
        }}
      />
    ) : undefined;
  return { extraItems, composerHeader, composer };
}

// ── Not linked ─────────────────────────────────────────────────────────────────────────────────────────────────────

export function UnlinkedList({
  senders,
  active,
  onSelect,
}: {
  senders: UnlinkedSender[];
  active: string | null;
  onSelect: (party: string) => void;
}) {
  const [showQuiet, setShowQuiet] = useState(false);
  const people = senders.filter((s) => !isQuietSender(s.party));
  const quiet = senders.filter((s) => isQuietSender(s.party));
  const row = (s: UnlinkedSender) => (
    <button
      key={s.party}
      type="button"
      onClick={() => onSelect(s.party)}
      title={s.party}
      className={`grid w-full gap-0.5 border-b border-l-4 border-b-[var(--line)] px-3 py-2.5 text-left ${active === s.party ? "border-l-[var(--action)] bg-[var(--action-soft)]" : "border-l-transparent hover:bg-muted/50"}`}
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className={`min-w-0 truncate text-body text-foreground ${s.unread ? "font-semibold" : "font-medium"}`}>
          {s.name ?? s.party}
          {s.count > 1 ? <span className="ml-1 font-normal text-muted-foreground">{s.count}</span> : null}
        </span>
        <time
          className={`shrink-0 whitespace-nowrap text-caption tabular-nums ${s.unread ? "font-semibold text-[var(--state-ok)]" : "text-muted-foreground"}`}
          dateTime={s.latest.sent_at}
        >
          {shortWhen(s.latest.sent_at)}
        </time>
      </span>
      <span className="flex min-w-0 items-center gap-1 text-meta text-muted-foreground">
        <Mail aria-hidden className="size-3 shrink-0 text-[var(--kind-objective)]" />
        <span className="min-w-0 flex-1 truncate">
          <span className="text-foreground">{s.latest.subject || "(no subject)"}</span>
          {gist(s.latest.body_text) ? ` · ${gist(s.latest.body_text)}` : ""}
        </span>
        {s.unread ? <span aria-label="unread" className="size-2 shrink-0 rounded-full bg-[var(--state-ok)]" /> : null}
      </span>
    </button>
  );
  return (
    <div data-block="UnlinkedList" className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto bg-card">
      {people.length === 0 ? (
        <p className="m-0 px-[var(--space-3)] py-[var(--space-5)] text-center text-meta text-[var(--ink-muted)]">
          Every email from a parent is filed under its family. New senders land here until you link them.
        </p>
      ) : (
        people.map(row)
      )}
      {quiet.length ? (
        <>
          <button
            type="button"
            aria-expanded={showQuiet}
            onClick={() => setShowQuiet((v) => !v)}
            className="flex w-full items-center gap-[var(--space-1)] border-b border-[var(--line)] bg-[var(--surface)] px-[var(--space-3)] py-[var(--space-1)] text-left text-meta font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            <ChevronDown aria-hidden className={`size-3.5 shrink-0 transition-transform ${showQuiet ? "" : "-rotate-90"}`} />
            <span title="Our own staff, no-reply and notification mail. Open one to link or hide it.">Staff and system mail</span>
            <b className="font-normal tabular-nums">{quiet.length}</b>
          </button>
          {showQuiet ? quiet.map(row) : null}
        </>
      ) : null}
    </div>
  );
}

interface Suggested {
  contact_id: string;
  label: string;
  grade: string | null;
  phone: string | null;
  reason: string;
}
interface FamilyHit {
  contact_id: string;
  label: string;
  phone: string | null;
}

/** An email from someone not linked yet: their emails, a reply box, and "Which family is this?". */
export function UnlinkedThread({
  sender,
  onLinked,
  onHidden,
  onBack,
}: {
  sender: UnlinkedSender;
  onLinked: (conversationId: string) => void;
  onHidden: () => void;
  onBack?: () => void;
}) {
  const [rows, setRows] = useState<EmailRow[] | null>(null);
  const [sug, setSug] = useState<{ suggestions: Suggested[]; phones: string[]; from_name: string | null } | null>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<FamilyHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const [more, setMore] = useState(false);

  // the parent renders this with key={sender.party}, so a new sender starts with fresh state
  useEffect(() => {
    let live = true;
    void createClient()
      .from("email_messages")
      .select(EMAIL_SELECT)
      .eq("party_email", sender.party)
      .is("conversation_id", null)
      .order("sent_at", { ascending: true })
      .limit(200)
      .then(({ data }) => {
        if (!live) return;
        const list = (data ?? []) as unknown as EmailRow[];
        setRows(list);
        void markRead(list.filter((e) => !e.read_at).map((e) => e.id));
      });
    void fetch(`/api/admissions/email/suggest?party_email=${encodeURIComponent(sender.party)}`)
      .then((r) => r.json())
      .then((b) => live && setSug(b))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [sender.party]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    let live = true;
    const t = setTimeout(async () => {
      const db = createClient();
      const like = `%${term.replace(/[%_,()]/g, " ")}%`;
      const [byParent, byChild] = await Promise.all([
        db.from("contacts").select("id, name, phone, leads(child_name)").or(`name.ilike.${like},phone.ilike.${like}`).limit(8),
        db.from("leads").select("contact:contacts(id, name, phone), child_name").ilike("child_name", like).limit(8),
      ]);
      if (!live) return;
      const out = new Map<string, FamilyHit>();
      type C = { id: string; name: string | null; phone: string | null; leads?: { child_name: string | null }[] };
      for (const c of (byParent.data ?? []) as unknown as C[]) {
        const child = c.leads?.find((l) => l.child_name)?.child_name;
        out.set(c.id, { contact_id: c.id, label: [c.name ?? c.phone, child ? `(${child})` : null].filter(Boolean).join(" "), phone: c.phone });
      }
      for (const l of (byChild.data ?? []) as unknown as { contact: C | null; child_name: string | null }[]) {
        if (l.contact && !out.has(l.contact.id))
          out.set(l.contact.id, {
            contact_id: l.contact.id,
            label: `${l.contact.name ?? l.contact.phone ?? "Parent"} (${l.child_name})`,
            phone: l.contact.phone,
          });
      }
      setHits([...out.values()]);
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);

  const link = async (body: Record<string, string>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admissions/email/link", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ party_email: sender.party, ...body }),
      });
      const b = (await res.json().catch(() => ({}))) as { conversation_id?: string; error?: string };
      if (!res.ok || !b.conversation_id) return setError(b.error ?? "Couldn't link. Nothing changed.");
      onLinked(b.conversation_id);
    } finally {
      setBusy(false);
    }
  };
  const hide = async () => {
    setBusy(true);
    const res = await fetch("/api/admissions/email/hide", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ party_email: sender.party }),
    }).catch(() => null);
    setBusy(false);
    if (res?.ok) onHidden();
    else setError("Couldn't hide it. Try again.");
  };

  const lastIn = [...(rows ?? [])].reverse().find((e) => e.direction === "in") ?? null;
  const title = sender.name ?? sender.party;

  const best = sug?.suggestions[0] ?? null;
  const term = q.trim();
  const others = (
    <>
      <input
        aria-label="Find a family by parent, child or phone"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={best ? "Someone else? Find a family" : "Find a family: parent, child or phone"}
        className="h-[var(--tap)] min-w-0 flex-1 basis-48 rounded-[var(--radius-control)] border border-[var(--line-control)] bg-[var(--ground)] px-[var(--space-2)] text-body"
      />
      <button type="button" className="b-act shrink-0" data-action="make" disabled={busy} onClick={() => setMaking((m) => !m)}>
        <span className="b-act-i">
          <Plus data-icon aria-hidden />
        </span>
        Make this a lead
      </button>
      <button type="button" className="b-act shrink-0" disabled={busy} title="Vendors, newsletters, staff. Stays in Gmail." onClick={hide}>
        Not a parent
      </button>
    </>
  );

  return (
    <section data-block="UnlinkedThread" className="flex min-w-0 flex-1 flex-col bg-[var(--surface)]">
      <header className="flex items-center gap-[var(--space-2)] border-b border-[var(--line)] bg-card px-[var(--space-3)] py-[var(--space-2)]">
        {onBack ? (
          <button type="button" className="text-meta font-semibold text-[var(--action)] lg:hidden" onClick={onBack}>
            ‹ Inbox
          </button>
        ) : null}
        <div className="min-w-0">
          <h3 className="m-0 truncate text-body font-semibold">{title}</h3>
          {sender.name ? <p className="m-0 truncate text-meta text-[var(--ink-muted)]">{sender.party}</p> : null}
        </div>
      </header>

      {/* Which family is this? One slim bar: the best guess first; a search, a new family, or hide beside it on a
          wide screen, behind "Other" on a phone so the bar stays one row. */}
      <div data-block="LinkBar" className="relative grid gap-[var(--space-1)] border-b border-[var(--line)] bg-[var(--state-late-bg)] px-[var(--space-3)] py-[var(--space-1)]">
        <div className="flex min-w-0 items-center gap-[var(--space-2)]">
          <b className="shrink-0 text-meta font-semibold text-[var(--state-late)]">
            Not linked<span className="max-sm:hidden"> to a family</span>
          </b>
          {sug === null ? (
            <span className="inline-block h-4 w-40 animate-pulse rounded-[var(--radius-small)] bg-muted" />
          ) : best ? (
            <button
              type="button"
              className="b-act b-act-primary min-w-0"
              data-action="take"
              disabled={busy}
              title={best.reason}
              onClick={() => link({ contact_id: best.contact_id })}
            >
              <span className="b-act-i">
                <Link2 data-icon aria-hidden />
              </span>
              <span className="truncate">Link to {best.label}</span>
            </button>
          ) : null}
          <button
            type="button"
            className="b-act ml-auto shrink-0 lg:hidden"
            aria-expanded={more}
            onClick={() => setMore((m) => !m)}
          >
            {best ? "Other" : "Link"}
            <ChevronDown aria-hidden className={`size-3.5 transition-transform ${more ? "rotate-180" : ""}`} />
          </button>
          <div className="hidden min-w-0 flex-1 items-center gap-[var(--space-2)] lg:flex">{others}</div>
        </div>
        {more ? <div className="flex flex-wrap items-center gap-[var(--space-2)] lg:hidden">{others}</div> : null}
        {best ? <p className="m-0 hidden text-caption text-[var(--ink-muted)] sm:block">{best.reason}{best.grade ? ` · ${best.grade}` : ""}. Linking saves this address, so their next email files itself.</p> : null}
        {term.length >= 2 ? (
          <div className="grid gap-1">
            {hits.length === 0 ? <span className="text-meta text-[var(--ink-muted)]">No family matches “{term}”.</span> : null}
            {hits
              .map((h) => (
                <button
                  key={h.contact_id}
                  type="button"
                  disabled={busy}
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--line)] bg-[var(--ground)] px-[var(--space-2)] py-1 text-left text-meta hover:border-[var(--ink-faint)]"
                  onClick={() => link({ contact_id: h.contact_id })}
                >
                  <span className="min-w-0 truncate font-semibold text-[var(--ink)]">{h.label}</span>
                  <span className="shrink-0 text-[var(--action)]">Link</span>
                </button>
              ))}
          </div>
        ) : null}
        {making ? (
          <NewFamilyForm
            party={sender.party}
            name={sug?.from_name ?? sender.name}
            phone={sug?.phones[0] ?? ""}
            busy={busy}
            onDone={(leadId) => link({ lead_id: leadId })}
            onCancel={() => setMaking(false)}
          />
        ) : null}
        {error ? (
          <p role="alert" className="m-0 text-meta font-semibold text-[var(--state-late)]">
            {error}
          </p>
        ) : null}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-[var(--space-2)] overflow-y-auto p-[var(--space-3)]">
        {(rows ?? []).map((e) => (
          <EmailCard key={e.id} email={e} />
        ))}
      </div>
      <div className="border-t-2 border-[var(--line-control)]" />
      <EmailComposer
        conversationId={null}
        replyTo={lastIn}
        toLabel={sender.party}
        needsSubject={false}
        onSent={(e) => setRows((r) => [...(r ?? []), e])}
      />
    </section>
  );
}

/** A family from an email: parent, phone (the one written in the email, if any), child. Saved like Quick add. */
function NewFamilyForm({
  party,
  name,
  phone: phoneIn,
  busy,
  onDone,
  onCancel,
}: {
  party: string;
  name: string | null;
  phone: string;
  busy: boolean;
  onDone: (leadId: string) => void;
  onCancel: () => void;
}) {
  const [parent, setParent] = useState(name ?? "");
  const [phone, setPhone] = useState(phoneIn);
  const [child, setChild] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/admissions/intake", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone, parent, child, email: party }),
      });
      const b = (await res.json().catch(() => ({}))) as { lead_id?: string; error?: string };
      if (!res.ok || !b.lead_id) return setError(b.error ?? "Couldn't add the family.");
      onDone(b.lead_id);
    } finally {
      setSaving(false);
    }
  };
  const field = "h-[var(--tap)] rounded-[var(--radius-control)] border border-[var(--line-control)] bg-[var(--ground)] px-[var(--space-2)] text-body";
  return (
    <form onSubmit={submit} className="grid gap-1 rounded-[var(--radius-control)] border border-[var(--line)] p-[var(--space-2)]">
      <h4 className="m-0 text-meta font-bold text-[var(--ink-muted)]">Make this a lead</h4>
      <input aria-label="Parent's name" placeholder="Parent's name" value={parent} onChange={(e) => setParent(e.target.value)} className={field} />
      <input aria-label="Mobile number" placeholder="Mobile number" required value={phone} onChange={(e) => setPhone(e.target.value)} className={field} inputMode="tel" />
      <input aria-label="Child's name" placeholder="Child's name" value={child} onChange={(e) => setChild(e.target.value)} className={field} />
      <div className="flex flex-wrap gap-1">
        <button type="submit" className="b-act b-act-primary" data-action="make" disabled={saving || busy}>
          {saving ? "Adding…" : "Add and link"}
        </button>
        <button type="button" className="b-act" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {error ? (
        <p role="alert" className="m-0 text-meta font-semibold text-[var(--state-late)]">
          {error}
        </p>
      ) : null}
    </form>
  );
}
