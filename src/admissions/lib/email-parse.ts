// Reading a Gmail message into what the Inbox shows (ADR 0054): who, to whom, subject, the new text, the quoted part
// folded away, attachments. Pure functions; no network. HTML mail becomes plain text: the portal never renders a
// parent's HTML (no scripts, no tracking pixels, no layout that breaks the thread).

export interface GmailHeader {
  name: string;
  value: string;
}
export interface GmailPart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: { size?: number; data?: string; attachmentId?: string };
  parts?: GmailPart[];
}
export interface GmailMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailPart;
}

export interface Address {
  name: string | null;
  email: string;
}
export interface Attachment {
  id: string;
  filename: string;
  mime: string;
  size: number;
}
export interface ParsedEmail {
  gmailId: string;
  threadId: string;
  rfcMessageId: string | null;
  references: string | null;
  from: Address | null;
  to: Address[];
  cc: Address[];
  subject: string;
  body: string;
  quoted: string | null;
  attachments: Attachment[];
  sentAt: string;
  labels: string[];
  /** Sent by a system or to a list (newsletters, sign-up mail, notifications), not by a person writing to us. */
  automated: boolean;
}

export function header(part: GmailPart | undefined, name: string): string | null {
  const h = part?.headers?.find((x) => x.name.toLowerCase() === name.toLowerCase());
  return h ? h.value : null;
}

const EMAIL = /[^\s<>"',;:()[\]]+@[^\s<>"',;:()[\]]+\.[^\s<>"',;:()[\]]+/;

/** One address: `Name <a@b.c>`, `"Last, First" <a@b.c>` or `a@b.c`. Null when there is no address in it. */
export function parseAddress(raw: string): Address | null {
  const angle = raw.match(/<([^>]+)>/);
  const email = (angle ? angle[1] : raw).match(EMAIL)?.[0]?.toLowerCase();
  if (!email) return null;
  let name = angle ? raw.slice(0, angle.index).trim() : "";
  name = name.replace(/^"(.*)"$/, "$1").replace(/\\"/g, '"').trim();
  return { name: name && name.toLowerCase() !== email ? name : null, email };
}

/** A To/Cc header: commas inside quotes belong to a name, not a split. */
export function parseAddressList(raw: string | null): Address[] {
  if (!raw) return [];
  const out: Address[] = [];
  let cur = "";
  let quoted = false;
  let angle = false;
  for (const ch of raw) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === "<") angle = true;
    if (!quoted && ch === ">") angle = false;
    if (ch === "," && !quoted && !angle) {
      const a = parseAddress(cur);
      if (a) out.push(a);
      cur = "";
    } else cur += ch;
  }
  const last = parseAddress(cur);
  if (last) out.push(last);
  return out;
}

export function decodeBase64Url(data: string): string {
  return Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

/** HTML mail as readable text: blocks and line breaks kept, tags, styles and scripts gone. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|head|title)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<blockquote[^>]*>/gi, "\n> ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(n) ? String.fromCodePoint(n) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function walk(part: GmailPart | undefined, visit: (p: GmailPart) => void) {
  if (!part) return;
  visit(part);
  for (const p of part.parts ?? []) walk(p, visit);
}

const isAttachment = (p: GmailPart) => Boolean(p.filename) && Boolean(p.body?.attachmentId);

/** The message text: the first text/plain part, else the first text/html part as text. */
export function bodyText(payload: GmailPart | undefined): string {
  let plain: string | null = null;
  let html: string | null = null;
  walk(payload, (p) => {
    if (isAttachment(p) || !p.body?.data) return;
    if (p.mimeType === "text/plain" && plain === null) plain = decodeBase64Url(p.body.data);
    if (p.mimeType === "text/html" && html === null) html = decodeBase64Url(p.body.data);
  });
  const text = plain ?? (html !== null ? htmlToText(html) : "");
  return text.replace(/\r\n/g, "\n").trim();
}

export function attachmentsOf(payload: GmailPart | undefined): Attachment[] {
  const out: Attachment[] = [];
  walk(payload, (p) => {
    if (isAttachment(p))
      out.push({ id: p.body!.attachmentId!, filename: p.filename!, mime: p.mimeType ?? "application/octet-stream", size: p.body?.size ?? 0 });
  });
  return out;
}

// Where a reply's quoted history starts: Gmail/Apple "On … wrote:" (may wrap over two lines), Outlook's header block,
// or a forwarded-message marker. Everything from there is folded away behind "Show quoted text".
const QUOTE_STARTS = [
  /^On [^\n]{0,200}(\n[^\n]{0,200})?wrote:\s*$/m,
  /^-{2,}\s*Original Message\s*-{2,}\s*$/im,
  /^From: [^\n]+\n(Sent|Date): [^\n]+/m,
  /^-{2,}\s*Forwarded message\s*-{2,}\s*$/im,
];

export function splitQuoted(text: string): { body: string; quoted: string | null } {
  let cut = -1;
  for (const re of QUOTE_STARTS) {
    const m = re.exec(text);
    if (m && (cut === -1 || m.index < cut)) cut = m.index;
  }
  // a trailing block of "> " lines with nothing after it
  if (cut === -1) {
    const m = /(\n>[^\n]*)+\s*$/.exec(text);
    if (m) cut = m.index + 1;
  }
  if (cut <= 0) return { body: text.trim(), quoted: null };
  const body = text.slice(0, cut).trim();
  const quoted = text.slice(cut).trim();
  return body ? { body, quoted: quoted || null } : { body: text.trim(), quoted: null };
}

export function parseGmailMessage(m: GmailMessage): ParsedEmail {
  const p = m.payload;
  const date = header(p, "Date");
  const internal = m.internalDate ? Number(m.internalDate) : NaN;
  const sentAt = Number.isFinite(internal)
    ? new Date(internal).toISOString()
    : date && !Number.isNaN(Date.parse(date))
      ? new Date(date).toISOString()
      : new Date().toISOString();
  const { body, quoted } = splitQuoted(bodyText(p));
  return {
    gmailId: m.id,
    threadId: m.threadId,
    rfcMessageId: header(p, "Message-ID") ?? header(p, "Message-Id"),
    references: header(p, "References"),
    from: parseAddress(header(p, "From") ?? ""),
    to: parseAddressList(header(p, "To")),
    cc: parseAddressList(header(p, "Cc")),
    subject: (header(p, "Subject") ?? "").trim(),
    body,
    quoted,
    attachments: attachmentsOf(p),
    sentAt,
    labels: m.labelIds ?? [],
    automated: isAutomated(p),
  };
}

/** Headers that mark bulk or machine mail: a list (unsubscribe link, List-Id), bulk precedence, or auto-submitted. */
export function isAutomated(p: GmailPart | undefined): boolean {
  if (header(p, "List-Unsubscribe") || header(p, "List-Id")) return true;
  if (/^(bulk|list|junk)$/i.test((header(p, "Precedence") ?? "").trim())) return true;
  const auto = (header(p, "Auto-Submitted") ?? "").trim().toLowerCase();
  return auto !== "" && auto !== "no";
}

/** "Re: " once, never "Re: Re: ". */
export function replySubject(subject: string): string {
  const s = subject.trim() || "Your message";
  return /^re:/i.test(s) ? s : `Re: ${s}`;
}
