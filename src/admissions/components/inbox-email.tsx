"use client";
// admissions@ email in the Inbox (ADR 0054): one thread per family, WhatsApp and email together. This file holds the
// email parts the Inbox page and the family page compose: the filter tags, an email card, the reply-by-email composer,
// and the "Not linked" list with Link to family. Nothing here sends without a press of Send, and only to one parent.
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link2, Mail, MessageCircle, Paperclip, Plus, Send, X } from "lucide-react";

import { createClient } from "@/lib/supabase/client";
import { EMAIL_TAGS } from "@/admissions/lib/email-tags";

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

export type Channel = "all" | "email" | "unlinked";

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
const kb = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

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

/** The Inbox's filter tags: All, Email (families who emailed), Not linked. Counts on each. */
export function ChannelTags({
  value,
  onChange,
  all,
  email,
  unlinked,
}: {
  value: Channel;
  onChange: (c: Channel) => void;
  all: number;
  email: number;
  unlinked: number;
}) {
  const tag = (c: Channel, label: ReactNode, n: number) => (
    <button type="button" aria-pressed={value === c} onClick={() => onChange(c)}>
      {label} <b>{n}</b>
    </button>
  );
  return (
    <nav className="b-seg" aria-label="Show" data-block="ChannelTags">
      {tag("all", "All families", all)}
      {tag(
        "email",
        <>
          <Mail data-icon aria-hidden className="size-3.5 text-[var(--kind-objective)]" />
          Email
        </>,
        email,
      )}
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
  const free = EMAIL_TAGS.filter((t) => !email.tags.includes(t));
  return (
    <article
      data-block="EmailCard"
      data-direction={email.direction}
      className={`grid max-w-[78%] gap-[var(--space-1)] rounded-[var(--radius-card)] border border-[var(--line)] border-l-4 border-l-[var(--kind-objective)] bg-[var(--ground)] px-[var(--space-3)] py-[var(--space-2)] max-wide:max-w-full ${out ? "ml-auto" : ""}`}
    >
      <header className="flex flex-wrap items-center gap-x-[var(--space-2)] gap-y-1 text-meta text-[var(--ink-muted)]">
        <Mail aria-hidden className="size-3.5 shrink-0 text-[var(--kind-objective)]" />
        <b className="font-semibold text-[var(--ink)]">{who}</b>
        <span className="break-all">{out ? email.party_email : email.from_email}</span>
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
          {email.attachments.map((a) => (
            <a
              key={a.id}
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
      {(email.tags.length || (!out && canEdit) || onReply) ? (
        <footer className="flex flex-wrap items-center gap-1">
          {email.tags.map((t) => (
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
    <div data-block="ChannelSwitch" className="flex flex-wrap items-center gap-[var(--space-2)] border-t border-[var(--line)] bg-[var(--ground)] px-[var(--space-3)] pt-[var(--space-2)]">
      <nav className="b-seg" aria-label="Reply by">
        <button type="button" aria-pressed={value === "whatsapp"} disabled={Boolean(whatsappOff)} onClick={() => onChange("whatsapp")}>
          <MessageCircle data-icon aria-hidden className="size-3.5 text-[var(--state-ok)]" />
          WhatsApp
        </button>
        <button type="button" aria-pressed={value === "email"} disabled={Boolean(emailOff)} onClick={() => onChange("email")}>
          <Mail data-icon aria-hidden className="size-3.5 text-[var(--kind-objective)]" />
          Email
        </button>
      </nav>
      <span className="min-w-0 text-meta text-[var(--ink-muted)]">{whatsappOff ?? emailOff ?? note}</span>
    </div>
  );
}

/** Reply by email: to one parent, from admissions@, shown in its Gmail Sent too. */
export function EmailComposer({
  conversationId,
  replyTo,
  toLabel,
  needsSubject,
  onSent,
  onClearReply,
}: {
  conversationId: string | null;
  replyTo: EmailRow | null;
  toLabel: string;
  needsSubject: boolean;
  onSent: (e: EmailRow) => void;
  onClearReply?: () => void;
}) {
  const [text, setText] = useState("");
  const [subject, setSubject] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admissions/email/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          text,
          ...(conversationId ? { conversation_id: conversationId } : {}),
          ...(replyTo ? { reply_to_id: replyTo.id } : {}),
          ...(needsSubject && !replyTo ? { subject } : {}),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { email?: EmailRow; error?: string };
      if (!res.ok || !body.email) return setError(body.error ?? "Couldn't send. Nothing was sent.");
      setText("");
      setSubject("");
      onSent(body.email);
    } catch {
      setError("Couldn't send. Nothing was sent.");
    } finally {
      setBusy(false);
    }
  };
  const subjectLine = replyTo ? `Re: ${replyTo.subject.replace(/^re:\s*/i, "") || "Your message"}` : null;
  return (
    <form data-block="EmailComposer" onSubmit={send} className="grid gap-[var(--space-1)] bg-[var(--ground)] px-[var(--space-3)] pb-[var(--space-3)] pt-[var(--space-1)]">
      <p className="m-0 flex flex-wrap items-center gap-x-[var(--space-1)] text-meta text-[var(--ink-muted)]">
        <span>
          To <b className="font-semibold text-[var(--ink)]">{toLabel}</b>
          {subjectLine ? (
            <>
              {" "}
              · {subjectLine}
            </>
          ) : null}
        </span>
        {replyTo && onClearReply ? (
          <button type="button" className="text-[var(--action)]" onClick={onClearReply}>
            New subject
          </button>
        ) : null}
      </p>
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
      <textarea
        aria-label="Email"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        placeholder="Write the email…"
        className="min-h-[calc(var(--tap)*2)] resize-y rounded-[var(--radius-control)] border border-[var(--line-control)] bg-[var(--ground)] p-[var(--space-2)] text-body"
      />
      <div className="flex flex-wrap items-center gap-[var(--space-2)]">
        <button type="submit" className="b-act b-act-primary" data-action="send" disabled={busy || !text.trim()}>
          <span className="b-act-i">
            <Send data-icon aria-hidden />
          </span>
          {busy ? "Sending…" : "Send email"}
        </button>
        <span className="text-meta text-[var(--ink-muted)]">Goes from admissions@ to this parent only, and shows in its Gmail Sent.</span>
      </div>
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
  lastWhatsAppAt,
  hasPhone,
  resyncToken,
  onSent,
}: {
  conversationId: string | null;
  contactEmail: string | null;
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
  const channel = picked ?? (emailFirst && canEmail ? "email" : hasPhone ? "whatsapp" : canEmail ? "email" : "whatsapp");
  const target = replyTo ?? lastIn;
  const to = target?.party_email ?? contactEmail ?? "";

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
  const composerHeader = canEmail ? (
    <ChannelSwitch
      value={channel}
      onChange={setPicked}
      note={note}
      whatsappOff={hasPhone ? null : "WhatsApp needs a phone number on the family."}
    />
  ) : null;
  const composer =
    channel === "email" && canEmail ? (
      <EmailComposer
        conversationId={conversationId}
        replyTo={target}
        toLabel={to}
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
  return (
    <div data-block="UnlinkedList" className="flex h-full w-full flex-col overflow-y-auto border-r border-border bg-card lg:w-80">
      {senders.length === 0 ? (
        <p className="m-0 px-[var(--space-3)] py-[var(--space-5)] text-center text-meta text-[var(--ink-muted)]">
          Every email is filed under its family. New senders land here until you link them.
        </p>
      ) : (
        senders.map((s) => (
          <button
            key={s.party}
            type="button"
            onClick={() => onSelect(s.party)}
            className={`grid w-full gap-0.5 border-b border-[var(--line)] px-[var(--space-3)] py-[var(--space-2)] text-left hover:bg-muted/50 ${active === s.party ? "border-l-2 border-l-primary bg-muted/70" : ""}`}
          >
            <span className="flex items-start justify-between gap-2">
              <span className="min-w-0 break-words text-sm font-medium text-foreground">
                {s.name ?? s.party}
                {s.unread ? <span aria-label="unread" className="ml-1.5 inline-block size-2 rounded-full bg-primary align-middle" /> : null}
              </span>
              <time className="shrink-0 text-xs text-muted-foreground" dateTime={s.latest.sent_at}>
                {when(s.latest.sent_at)}
              </time>
            </span>
            {s.name ? <span className="break-all text-xs text-muted-foreground">{s.party}</span> : null}
            <span className="flex items-baseline gap-1 break-words text-xs text-muted-foreground">
              <Mail aria-hidden className="relative top-0.5 size-3 shrink-0 text-[var(--kind-objective)]" />
              <span className="min-w-0">
                <b className="font-semibold text-foreground">{s.latest.subject || "(no subject)"}</b>
                {gist(s.latest.body_text) ? `. ${gist(s.latest.body_text)}` : ""}
              </span>
            </span>
            <span className="mt-0.5 flex flex-wrap gap-1">
              {s.tags.map((t) => (
                <span key={t} className="rounded-full bg-[var(--surface)] px-2 text-label font-semibold text-[var(--ink-muted)]">
                  {t}
                </span>
              ))}
              <span className="rounded-full bg-[var(--state-late-bg)] px-2 text-label font-semibold text-[var(--state-late)]">Not linked</span>
              {s.count > 1 ? <span className="text-label text-[var(--ink-muted)]">{s.count} emails</span> : null}
            </span>
          </button>
        ))
      )}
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

  return (
    <div data-block="UnlinkedThread" className="flex min-w-0 flex-1 flex-col lg:flex-row">
      <section className="flex min-w-0 flex-1 flex-col bg-[var(--surface)]">
        <header className="flex flex-wrap items-center gap-[var(--space-2)] border-b border-[var(--line)] bg-card px-[var(--space-3)] py-[var(--space-2)]">
          {onBack ? (
            <button type="button" className="text-meta font-semibold text-[var(--action)] lg:hidden" onClick={onBack}>
              ‹ Inbox
            </button>
          ) : null}
          <h3 className="m-0 break-words text-title-small font-semibold">{title}</h3>
          <span className="rounded-full bg-[var(--state-late-bg)] px-2 text-label font-semibold text-[var(--state-late)]">Not linked to a family</span>
          {sender.name ? <span className="break-all text-meta text-[var(--ink-muted)]">{sender.party}</span> : null}
        </header>
        <div className="flex flex-1 flex-col gap-[var(--space-2)] overflow-y-auto p-[var(--space-3)]">
          {(rows ?? []).map((e) => (
            <EmailCard key={e.id} email={e} />
          ))}
        </div>
        <ChannelSwitch value="email" onChange={() => {}} whatsappOff="WhatsApp opens once this is linked to a family with a phone." />
        <EmailComposer
          conversationId={null}
          replyTo={lastIn}
          toLabel={sender.party}
          needsSubject={false}
          onSent={(e) => setRows((r) => [...(r ?? []), e])}
        />
      </section>
      <aside className="grid content-start gap-[var(--space-3)] border-l border-[var(--line)] bg-card p-[var(--space-3)] lg:w-80">
        <div className="grid gap-[var(--space-1)]">
          <h4 className="m-0 text-meta font-bold text-[var(--ink-muted)]">Which family is this?</h4>
          {sug === null ? (
            <span className="block h-4 animate-pulse rounded-[var(--radius-small)] bg-muted" />
          ) : sug.suggestions.length ? (
            sug.suggestions.map((s, i) => (
              <div key={s.contact_id} className="grid gap-1 rounded-[var(--radius-control)] border border-dashed border-[var(--line-control)] p-[var(--space-2)]">
                <b className="break-words font-semibold">{s.label}</b>
                <span className="text-meta text-[var(--ink-muted)]">
                  {[s.reason, s.grade].filter(Boolean).join(" · ")}
                </span>
                <button
                  type="button"
                  className={`b-act justify-self-start ${i === 0 ? "b-act-primary" : ""}`}
                  data-action="take"
                  disabled={busy}
                  onClick={() => link({ contact_id: s.contact_id })}
                >
                  <span className="b-act-i">
                    <Link2 data-icon aria-hidden />
                  </span>
                  Link to this family
                </button>
              </div>
            ))
          ) : (
            <p className="m-0 text-meta text-[var(--ink-muted)]">No family looks like this sender. Find one, or add them.</p>
          )}
        </div>
        <div className="grid gap-[var(--space-1)]">
          <label htmlFor="link-find" className="text-meta text-[var(--ink-muted)]">
            Find a family (parent, child or phone)
          </label>
          <input
            id="link-find"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-[var(--tap)] rounded-[var(--radius-control)] border border-[var(--line-control)] bg-[var(--ground)] px-[var(--space-2)] text-body"
          />
          {(q.trim().length >= 2 ? hits : []).map((h) => (
            <button
              key={h.contact_id}
              type="button"
              disabled={busy}
              className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--line)] px-[var(--space-2)] py-1 text-left text-meta hover:border-[var(--ink-faint)]"
              onClick={() => link({ contact_id: h.contact_id })}
            >
              <span className="min-w-0 break-words font-semibold text-[var(--ink)]">{h.label}</span>
              <span className="shrink-0 text-[var(--action)]">Link</span>
            </button>
          ))}
        </div>
        {making ? (
          <NewFamilyForm
            party={sender.party}
            name={sug?.from_name ?? sender.name}
            phone={sug?.phones[0] ?? ""}
            busy={busy}
            onDone={(leadId) => link({ lead_id: leadId })}
            onCancel={() => setMaking(false)}
          />
        ) : (
          <button type="button" className="b-act justify-self-start" data-action="make" onClick={() => setMaking(true)}>
            <span className="b-act-i">
              <Plus data-icon aria-hidden />
            </span>
            New family from this email
          </button>
        )}
        <p className="m-0 text-caption text-[var(--ink-faint)]">
          Linking saves this address on the family. Their next email files itself, and this joins their WhatsApp chat.
        </p>
        <div className="grid gap-1">
          <h4 className="m-0 text-meta font-bold text-[var(--ink-muted)]">Not a parent?</h4>
          <button type="button" className="b-act justify-self-start" disabled={busy} onClick={hide}>
            Hide from Inbox
          </button>
          <p className="m-0 text-caption text-[var(--ink-faint)]">Vendors, newsletters. Stays in Gmail.</p>
        </div>
        {error ? (
          <p role="alert" className="m-0 text-meta font-semibold text-[var(--state-late)]">
            {error}
          </p>
        ) : null}
      </aside>
    </div>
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
      <h4 className="m-0 text-meta font-bold text-[var(--ink-muted)]">New family</h4>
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
