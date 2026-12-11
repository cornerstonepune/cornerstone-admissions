// ADR 0054 · The admissions mailbox: set-up shared with the calendar, and the email we send is to one parent, threaded.
import { describe, expect, it } from "vitest";
import { buildRaw, encodeHeader, Gmail, isOneAddress, mailboxConfig, safeFilename, safeMime } from "./gmail";

const env = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv;
const SA = JSON.stringify({ client_email: "admissions-calendar@p.iam.gserviceaccount.com", private_key: "KEY" });

describe("mailboxConfig", () => {
  it("is off until the key and a mailbox are set; the calendar's address serves as the mailbox", () => {
    expect(mailboxConfig(env({}))).toBeNull();
    expect(mailboxConfig(env({ GOOGLE_SERVICE_ACCOUNT_JSON: SA }))).toBeNull();
    expect(mailboxConfig(env({ GOOGLE_SERVICE_ACCOUNT_JSON: SA, ADMISSIONS_CALENDAR_ID: "Admissions@cornerstoneschool.in" }))).toMatchObject({
      mailbox: "admissions@cornerstoneschool.in",
      fromName: "Cornerstone Admissions",
    });
    expect(
      mailboxConfig(env({ GOOGLE_SERVICE_ACCOUNT_JSON: SA, ADMISSIONS_CALENDAR_ID: "cal@x.in", ADMISSIONS_MAILBOX: "mail@x.in" }))?.mailbox,
    ).toBe("mail@x.in");
  });
});

describe("buildRaw", () => {
  const raw = buildRaw({
    from: { email: "admissions@cornerstoneschool.in", name: "Cornerstone Admissions" },
    to: [{ email: "priya@gmail.com", name: "Priya Kulkarni" }],
    subject: "Re: Documents — ₹ fee",
    text: "Dear Priya,\nYes, the Aadhaar copy too.",
    inReplyTo: "<abc@mail.gmail.com>",
    messageId: "<m1@cornerstoneschool.in>",
  });
  const [head, body] = raw.split("\r\n\r\n");
  it("has one recipient and threads under the parent's email", () => {
    expect(head).toContain("To: Priya Kulkarni <priya@gmail.com>");
    expect(head).not.toMatch(/^(Cc|Bcc):/m);
    expect(head).toContain("In-Reply-To: <abc@mail.gmail.com>");
    expect(head).toContain("References: <abc@mail.gmail.com>");
    expect(head).toContain("From: Cornerstone Admissions <admissions@cornerstoneschool.in>");
  });
  it("encodes a non-ASCII subject and keeps the text intact", () => {
    expect(head).toMatch(/^Subject: =\?UTF-8\?B\?/m);
    expect(Buffer.from(body.replace(/\r\n/g, ""), "base64").toString("utf8")).toBe("Dear Priya,\r\nYes, the Aadhaar copy too.");
  });
  it("can't be made to add a header through a name or subject", () => {
    expect(encodeHeader("Hi\r\nBcc: evil@x.in")).toBe("Hi Bcc: evil@x.in");
  });
});

it("isOneAddress accepts one address and nothing more", () => {
  expect(isOneAddress("priya@gmail.com")).toBe(true);
  for (const bad of ["a@x.com, b@y.com", "a@x.com b@y.com", "A <a@x.com>", "a,b@x.com", "no-at.example.com", "a@x.com\nBcc: c@d.in"])
    expect(isOneAddress(bad)).toBe(false);
});

describe("attachments on a reply", () => {
  it("builds multipart/mixed: the text, then each file in base64 with a safe name", () => {
    const raw = buildRaw({
      from: { email: "admissions@cornerstoneschool.in", name: "Cornerstone Admissions" },
      to: [{ email: "priya@gmail.com" }],
      subject: "Re: Fees",
      text: "Fee sheet attached.",
      messageId: "<m@cornerstoneschool.in>",
      attachments: [{ filename: 'fees "2027".pdf\r\nBcc: x@y.z', mime: "application/pdf", data: Buffer.from("%PDF-1.4 hello") }],
    });
    const boundary = /boundary="([^"]+)"/.exec(raw)![1];
    expect(raw).toContain(`--${boundary}\r\nContent-Type: text/plain; charset=UTF-8`);
    expect(raw).toContain('Content-Type: application/pdf; name="fees 2027 .pdf Bcc: x@y.z"');
    expect(raw).not.toMatch(/^Bcc:/m);
    expect(raw).toContain(Buffer.from("%PDF-1.4 hello").toString("base64"));
    expect(raw.trimEnd().endsWith(`--${boundary}--`)).toBe(true);
  });

  it("keeps file names and types to what a header can hold", () => {
    expect(safeFilename("C:\\Users\\me\\form.pdf")).toBe("form.pdf");
    expect(safeFilename("../../etc/passwd")).toBe("passwd");
    expect(safeFilename("")).toBe("attachment");
    expect(safeMime("image/jpeg")).toBe("image/jpeg");
    expect(safeMime("text/html; charset=x\r\nX: y")).toBe("application/octet-stream");
  });
});

describe("Gmail.send", () => {
  it("sends a large message (with files) through the upload endpoint, in its thread", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify({ id: "s1", threadId: "t9" }), { status: 200 });
    }) as unknown as typeof fetch;
    const g = new Gmail("tok", fake);
    const raw = `Subject: x\r\n\r\n${"A".repeat(1_100_000)}`;
    expect(await g.send(raw, "t9")).toMatchObject({ id: "s1" });
    expect(calls[0].url).toBe("https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=multipart");
    const body = String(calls[0].init.body);
    expect(body).toContain('{"threadId":"t9"}');
    expect(body).toContain("Content-Type: message/rfc822\r\n\r\nSubject: x");
  });
});
