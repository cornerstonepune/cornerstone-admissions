// ADR 0054 · Reading a Gmail message: addresses, the new text vs the quoted history, HTML as text, attachments.
import { describe, expect, it } from "vitest";
import { htmlToText, isAutomated, parseAddress, parseAddressList, parseGmailMessage, replySubject, splitQuoted } from "./email-parse";

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");

describe("addresses", () => {
  it("reads a name and an address, lower-cased", () => {
    expect(parseAddress("Rohan Deshmukh <Rohan.D@Yahoo.co.in>")).toEqual({ name: "Rohan Deshmukh", email: "rohan.d@yahoo.co.in" });
    expect(parseAddress('"Kulkarni, Priya" <priya@gmail.com>')).toEqual({ name: "Kulkarni, Priya", email: "priya@gmail.com" });
    expect(parseAddress("anita@gmail.com")).toEqual({ name: null, email: "anita@gmail.com" });
    expect(parseAddress("no address here")).toBeNull();
  });
  it("splits a list on commas outside quotes", () => {
    expect(parseAddressList('"Shah, N" <n@x.in>, admissions@cornerstoneschool.in').map((a) => a.email)).toEqual([
      "n@x.in",
      "admissions@cornerstoneschool.in",
    ]);
  });
});

describe("quoted history", () => {
  it("folds a Gmail reply's 'On … wrote:' and what follows", () => {
    const r = splitQuoted("Thanks ma'am, UPI works.\n\nOn Tue, 10 Dec 2026 at 10:42, Cornerstone Admissions <\nadmissions@cornerstoneschool.in> wrote:\n> The fee is …");
    expect(r.body).toBe("Thanks ma'am, UPI works.");
    expect(r.quoted).toMatch(/^On Tue/);
  });
  it("folds an Outlook header block", () => {
    const r = splitQuoted("Noted.\n\nFrom: Admissions <admissions@x.in>\nSent: 10 December 2026\nSubject: Fees");
    expect(r.body).toBe("Noted.");
  });
  it("keeps a message that is only a quote whole, never empty", () => {
    expect(splitQuoted("> hello").body).toBe("> hello");
    expect(splitQuoted("Hello, is there a seat?").quoted).toBeNull();
  });
});

describe("HTML mail", () => {
  it("becomes readable text with no tags or scripts", () => {
    expect(htmlToText("<p>Hello&nbsp;ma&#39;am</p><script>alert(1)</script><div>Seat for <b>Nursery</b>?<br>Thanks</div>")).toBe(
      "Hello ma'am\nSeat for Nursery?\nThanks",
    );
  });
});

describe("parseGmailMessage", () => {
  it("prefers the text part, lists attachments, uses Gmail's time", () => {
    const e = parseGmailMessage({
      id: "m1",
      threadId: "t1",
      internalDate: String(Date.parse("2026-12-11T05:12:00Z")),
      labelIds: ["INBOX", "UNREAD"],
      payload: {
        mimeType: "multipart/mixed",
        headers: [
          { name: "From", value: "Priya Kulkarni <priya@gmail.com>" },
          { name: "To", value: "admissions@cornerstoneschool.in" },
          { name: "Subject", value: "Documents for Aarav" },
          { name: "Message-ID", value: "<abc@mail.gmail.com>" },
        ],
        parts: [
          {
            mimeType: "multipart/alternative",
            parts: [
              { mimeType: "text/plain", body: { data: b64("Please find attached.\n\nOn Mon, X wrote:\n> old") } },
              { mimeType: "text/html", body: { data: b64("<p>Please find attached.</p>") } },
            ],
          },
          { mimeType: "application/pdf", filename: "birth.pdf", body: { attachmentId: "att-1", size: 240000 } },
        ],
      },
    });
    expect(e).toMatchObject({
      from: { name: "Priya Kulkarni", email: "priya@gmail.com" },
      subject: "Documents for Aarav",
      body: "Please find attached.",
      rfcMessageId: "<abc@mail.gmail.com>",
      sentAt: "2026-12-11T05:12:00.000Z",
      attachments: [{ id: "att-1", filename: "birth.pdf", mime: "application/pdf", size: 240000 }],
    });
    expect(e.quoted).toMatch(/wrote:/);
  });
  it("falls back to the HTML part as text", () => {
    const e = parseGmailMessage({ id: "m2", threadId: "t2", payload: { mimeType: "text/html", body: { data: b64("<div>Hi</div>") } } });
    expect(e.body).toBe("Hi");
  });
});

it("replySubject adds Re: once", () => {
  expect(replySubject("Fees")).toBe("Re: Fees");
  expect(replySubject("RE: Fees")).toBe("RE: Fees");
  expect(replySubject("")).toBe("Re: Your message");
});

describe("isAutomated", () => {
  const h = (headers: [string, string][]) => ({ mimeType: "text/plain", headers: headers.map(([name, value]) => ({ name, value })) });
  it("marks list, bulk and auto-submitted mail; a person's email is not", () => {
    expect(isAutomated(h([["From", "Priya <priya@gmail.com>"]]))).toBe(false);
    expect(isAutomated(h([["List-Unsubscribe", "<mailto:u@et.com>"]]))).toBe(true);
    expect(isAutomated(h([["Precedence", "bulk"]]))).toBe(true);
    expect(isAutomated(h([["Auto-Submitted", "auto-generated"]]))).toBe(true);
    expect(isAutomated(h([["Auto-Submitted", "no"]]))).toBe(false);
  });
});
