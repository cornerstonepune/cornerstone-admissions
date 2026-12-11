// The admissions mailbox through the Gmail API (ADR 0054), as the mailbox's own user through the service account's
// domain-wide delegation (ADR 0049). Scope gmail.modify: read, send, and mark read; it cannot delete mail for good.
import { randomUUID } from "node:crypto";
import { delegatedToken, serviceAccount, type ServiceAccount } from "./google-auth";
import type { GmailMessage } from "./email-parse";

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.modify";
const API = "https://gmail.googleapis.com/gmail/v1/users/me";
const UPLOAD = "https://gmail.googleapis.com/upload/gmail/v1/users/me";
const UPLOAD_OVER = 1_000_000; // characters of raw message; a plain reply stays on the JSON endpoint
type Fetch = typeof fetch;

export interface MailboxConfig extends ServiceAccount {
  /** The mailbox read and sent from, e.g. admissions@cornerstoneschool.in. */
  mailbox: string;
  /** How the school signs its emails in the From line. */
  fromName: string;
}

/** Null when not set up: then the sync does nothing and sending says so. */
export function mailboxConfig(env: NodeJS.ProcessEnv = process.env): MailboxConfig | null {
  const sa = serviceAccount(env);
  // defaults to the calendar's mailbox (admissions@, ADR 0049), so one set-up serves both
  const mailbox = (env.ADMISSIONS_MAILBOX || env.ADMISSIONS_CALENDAR_ID)?.trim().toLowerCase();
  if (!sa || !mailbox || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mailbox)) return null;
  return { ...sa, mailbox, fromName: env.ADMISSIONS_MAILBOX_NAME?.trim() || "Cornerstone Admissions" };
}

/** One plain address and nothing else: no list, no name, no spaces (so a send is always to one person). */
export const isOneAddress = (s: string) => /^[^\s@<>",;:()[\]\\]+@[^\s@<>",;:()[\]\\]+\.[^\s@<>",;:()[\]\\]+$/.test(s);

export class Gmail {
  constructor(
    private token: string,
    private fetchImpl: Fetch = fetch,
  ) {}

  static async connect(cfg: MailboxConfig, fetchImpl: Fetch = fetch, now = Date.now()): Promise<Gmail> {
    return new Gmail(await delegatedToken(cfg, cfg.mailbox, GMAIL_SCOPE, fetchImpl, now), fetchImpl);
  }

  private async call<T>(method: string, path: string, query: Record<string, string> = {}, body?: unknown): Promise<T> {
    const url = new URL(`${API}${path}`);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    const res = await this.fetchImpl(url.toString(), {
      method,
      headers: { authorization: `Bearer ${this.token}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Gmail ${method} ${path.split("?")[0]} ${res.status}: ${text.slice(0, 200)}`);
    }
    return (await res.json()) as T;
  }

  /** Message ids matching a Gmail search, newest first, up to `max`. */
  async list(q: string, max: number): Promise<{ id: string; threadId: string }[]> {
    const out: { id: string; threadId: string }[] = [];
    let pageToken: string | undefined;
    do {
      const r = await this.call<{ messages?: { id: string; threadId: string }[]; nextPageToken?: string }>("GET", "/messages", {
        q,
        maxResults: String(Math.min(100, max - out.length)),
        ...(pageToken ? { pageToken } : {}),
      });
      out.push(...(r.messages ?? []));
      pageToken = r.nextPageToken;
    } while (pageToken && out.length < max);
    return out;
  }

  get(id: string): Promise<GmailMessage> {
    return this.call<GmailMessage>("GET", `/messages/${encodeURIComponent(id)}`, { format: "full" });
  }

  /** An attachment's bytes. */
  async attachment(messageId: string, attachmentId: string): Promise<Buffer> {
    const r = await this.call<{ data?: string }>(
      "GET",
      `/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`,
    );
    return Buffer.from((r.data ?? "").replace(/-/g, "+").replace(/_/g, "/"), "base64");
  }

  /** Sends a raw RFC 822 message, in a Gmail thread when given. Lands in the mailbox's Sent. */
  send(raw: string, threadId?: string | null): Promise<GmailMessage> {
    // with files the message is large: Google's upload endpoint takes the raw bytes (up to 35 MB), not JSON
    if (raw.length > UPLOAD_OVER) return this.upload(raw, threadId);
    return this.call<GmailMessage>("POST", "/messages/send", {}, {
      raw: Buffer.from(raw, "utf8").toString("base64url"),
      ...(threadId ? { threadId } : {}),
    });
  }

  private async upload(raw: string, threadId?: string | null): Promise<GmailMessage> {
    const boundary = `cs_up_${randomUUID().replace(/-/g, "")}`;
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(threadId ? { threadId } : {})}\r\n` +
      `--${boundary}\r\nContent-Type: message/rfc822\r\n\r\n${raw}\r\n--${boundary}--\r\n`;
    const res = await this.fetchImpl(`${UPLOAD}/messages/send?uploadType=multipart`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.token}`, "content-type": `multipart/related; boundary=${boundary}` },
      body,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Gmail POST upload/messages/send ${res.status}: ${text.slice(0, 200)}`);
    }
    return (await res.json()) as GmailMessage;
  }

  /** Takes UNREAD off in Gmail too, so admissions@ and the portal agree on what's been read. */
  markRead(id: string): Promise<unknown> {
    return this.call("POST", `/messages/${encodeURIComponent(id)}/modify`, {}, { removeLabelIds: ["UNREAD"] });
  }
}

/** A header value in RFC 2047 when it isn't plain ASCII (names and subjects in Hindi/Marathi, ₹, curly quotes). */
export function encodeHeader(value: string): string {
  const clean = value.replace(/[\r\n]+/g, " ");
  return /^[\x20-\x7e]*$/.test(clean) ? clean : `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

const addr = (email: string, name?: string | null) => {
  const e = email.replace(/[\r\n<>]/g, "");
  return name ? `${encodeHeader(name.replace(/"/g, "'"))} <${e}>` : e;
};

export interface OutgoingEmail {
  from: { email: string; name: string };
  to: { email: string; name?: string | null }[];
  subject: string;
  text: string;
  inReplyTo?: string | null;
  references?: string | null;
  messageId: string;
  attachments?: OutgoingAttachment[];
}

export interface OutgoingAttachment {
  filename: string;
  mime: string;
  data: Buffer;
}

/** Limits on files attached to one reply: what the server can take in one request, and Gmail's own ceiling. */
export const ATTACH_MAX_FILES = 5;
export const ATTACH_MAX_BYTES = 4_000_000;

/** A file name safe for a MIME header: no path, quotes or line breaks, at most 150 characters. */
export function safeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const clean = base.replace(/[\r\n"\\\x00-\x1f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 150);
  return clean || "attachment";
}

/** A MIME type as sent, if it looks like one; anything else is plain bytes. */
export function safeMime(mime: string): string {
  return /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i.test(mime.trim()) ? mime.trim().toLowerCase() : "application/octet-stream";
}

const b64lines = (b: Buffer) => b.toString("base64").replace(/.{76}/g, "$&\r\n");

/** A plain-text email, UTF-8, base64 body; In-Reply-To/References so the parent's mail app threads it. */
export function buildRaw(m: OutgoingEmail): string {
  const lines = [
    `From: ${addr(m.from.email, m.from.name)}`,
    `To: ${m.to.map((t) => addr(t.email, t.name)).join(", ")}`,
    `Subject: ${encodeHeader(m.subject)}`,
    `Message-ID: ${m.messageId}`,
    m.inReplyTo ? `In-Reply-To: ${m.inReplyTo.replace(/[\r\n]+/g, " ")}` : null,
    m.inReplyTo ? `References: ${[m.references, m.inReplyTo].filter(Boolean).join(" ").replace(/[\r\n]+/g, " ")}` : null,
    "MIME-Version: 1.0",
  ].filter((l): l is string => l !== null);
  const text = b64lines(Buffer.from(m.text.replace(/\r?\n/g, "\r\n"), "utf8"));
  const files = m.attachments ?? [];
  if (!files.length) {
    lines.push("Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64");
    return `${lines.join("\r\n")}\r\n\r\n${text}\r\n`;
  }
  const boundary = `cs_${randomUUID().replace(/-/g, "")}`;
  lines.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
  const parts = [
    `--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${text}\r\n`,
    ...files.map((f) => {
      const name = encodeHeader(safeFilename(f.filename)).replace(/"/g, "");
      return (
        `--${boundary}\r\nContent-Type: ${safeMime(f.mime)}; name="${name}"\r\n` +
        `Content-Disposition: attachment; filename="${name}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64lines(f.data)}\r\n`
      );
    }),
  ];
  return `${lines.join("\r\n")}\r\n\r\n${parts.join("")}--${boundary}--\r\n`;
}
