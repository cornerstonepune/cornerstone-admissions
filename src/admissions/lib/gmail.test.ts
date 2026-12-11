// ADR 0054 · The admissions mailbox: set-up shared with the calendar, and the email we send is to one parent, threaded.
import { describe, expect, it } from "vitest";
import { buildRaw, encodeHeader, isOneAddress, mailboxConfig } from "./gmail";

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
