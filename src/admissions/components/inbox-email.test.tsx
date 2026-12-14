// @vitest-environment jsdom
// Inbox redesign (11 Dec): the filter tags, the Not linked list keeping staff/system mail aside, and the one-row
// email composer. Behaviour only, never layout.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
import { ChannelTags, EmailCard, EmailComposer, UnlinkedList, isQuietSender, type EmailRow, type UnlinkedSender } from "./inbox-email";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});
const render = (node: React.ReactNode) => act(async () => root.render(node));

const email = (over: Partial<EmailRow> = {}): EmailRow => ({
  id: "e1",
  conversation_id: null,
  contact_id: null,
  direction: "in",
  from_email: "mail.patil.prachi@gmail.com",
  from_name: "Prachi Patil",
  party_email: "mail.patil.prachi@gmail.com",
  to_emails: [],
  subject: "Admission for my son",
  body_text: "Dear Sir,\nMy son is 3.",
  quoted_text: null,
  attachments: [],
  tags: ["Enquiry", "Documents"],
  sent_at: "2026-12-11T06:24:00Z",
  sent_by: null,
  read_at: null,
  ...over,
});
const sender = (party: string, name: string | null = null): UnlinkedSender => ({
  party,
  name,
  latest: email({ party_email: party, from_email: party }),
  count: 1,
  unread: 1,
  tags: [],
});

describe("isQuietSender", () => {
  it("sets aside our own staff, no-reply and notification boxes", () => {
    expect(isQuietSender("akanksha@cornerstoneschool.in")).toBe(true);
    expect(isQuietSender("Akanksha@CornerstoneSchool.in")).toBe(true);
    expect(isQuietSender("mail-noreply@google.com")).toBe(true);
    expect(isQuietSender("no-reply@cal.com")).toBe(true);
    expect(isQuietSender("newsletter@timesinternet.in")).toBe(true);
    expect(isQuietSender("notifications@github.com")).toBe(true);
    expect(isQuietSender("no_reply@bank.in")).toBe(true);
    expect(isQuietSender("office@mail.cornerstoneschool.in")).toBe(true);
  });
  it("keeps parents, whatever their address", () => {
    expect(isQuietSender("mail.patil.prachi@gmail.com")).toBe(false);
    expect(isQuietSender("news.reader.mom@gmail.com")).toBe(false);
    expect(isQuietSender("parent@cornerstoneschool.in.example.com")).toBe(false);
  });
});

describe("ChannelTags", () => {
  it("offers All, WhatsApp, Email and Not linked, each with its count", async () => {
    const onChange = vi.fn();
    await render(<ChannelTags value="all" onChange={onChange} all={9} whatsapp={7} email={3} unlinked={2} />);
    const buttons = [...container.querySelectorAll("button")];
    expect(buttons.map((b) => b.textContent?.replace(/\s+/g, " ").trim())).toEqual(["All 9", "WhatsApp 7", "Email 3", "Not linked 2"]);
    await act(async () => buttons[1].click());
    expect(onChange).toHaveBeenCalledWith("whatsapp");
  });
});

describe("UnlinkedList", () => {
  it("lists people first and keeps staff/system mail behind one press", async () => {
    await render(
      <UnlinkedList
        senders={[sender("mail.patil.prachi@gmail.com", "Prachi Patil"), sender("akanksha@cornerstoneschool.in", "Akanksha"), sender("mail-noreply@google.com", "Gmail Team")]}
        active={null}
        onSelect={() => {}}
      />,
    );
    expect(container.textContent).toContain("Prachi Patil");
    expect(container.textContent).not.toContain("Gmail Team");
    const toggle = container.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
    expect(toggle.textContent).toContain("Staff and system mail");
    expect(toggle.textContent).toContain("2");
    await act(async () => toggle.click());
    expect(container.textContent).toContain("Gmail Team");
    expect(container.textContent).toContain("Akanksha");
  });
});

describe("EmailCard", () => {
  it("shows no machine tags on mail nobody has linked yet", async () => {
    await render(<EmailCard email={email()} />);
    expect(container.textContent).not.toContain("Enquiry");
  });
  it("shows the tags in a family thread, where staff can change them", async () => {
    await render(<EmailCard email={email()} onTags={() => {}} />);
    expect(container.textContent).toContain("Enquiry");
  });
});

describe("EmailComposer", () => {
  it("says who it goes to and only sends with text", async () => {
    await render(<EmailComposer conversationId="c1" replyTo={email()} toLabel="mail.patil.prachi@gmail.com" needsSubject={false} onSent={() => {}} />);
    expect(container.textContent).toContain("To mail.patil.prachi@gmail.com · Re: Admission for my son");
    const send = container.querySelector<HTMLButtonElement>("button[type=submit]")!;
    expect(send.disabled).toBe(true);
    expect(send.textContent).toContain("Send email");
  });

  it("puts both parents on the email, lets staff leave one off, and sends only the ones left", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ email: email({ direction: "out" }) }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    await render(
      <EmailComposer conversationId="c1" replyTo={null} toLabel="priya@gmail.com" recipients={["priya@gmail.com", "rohan@gmail.com"]} needsSubject={false} onSent={() => {}} />,
    );
    expect(container.textContent).toContain("priya@gmail.com");
    expect(container.textContent).toContain("rohan@gmail.com");
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Leave rohan@gmail.com off this email"]')!.click());
    // the last one left can't be removed
    expect(container.querySelector('button[aria-label="Leave priya@gmail.com off this email"]')).toBeNull();
    const box = container.querySelector<HTMLTextAreaElement>("textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, "Hello");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => container.querySelector<HTMLButtonElement>("button[type=submit]")!.click());
    const form = (fetchMock.mock.calls[0] as unknown as [string, { body: FormData }])[1].body;
    expect(form.getAll("to")).toEqual(["priya@gmail.com"]);
    vi.unstubAllGlobals();
  });

  it("asks for the parent's email when the family has none, and sends it with the first email", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ email: email({ direction: "out" }) }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const onSent = vi.fn();
    await render(<EmailComposer conversationId="c1" replyTo={null} toLabel="" needsAddress needsSubject onSent={onSent} />);
    const type = (el: HTMLInputElement | HTMLTextAreaElement, v: string) => {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const address = container.querySelector<HTMLInputElement>("input[aria-label=\"Parent's email\"]")!;
    const send = container.querySelector<HTMLButtonElement>("button[type=submit]")!;
    await act(async () => {
      type(container.querySelector<HTMLInputElement>("input[aria-label=Subject]")!, "Your visit");
      type(container.querySelector<HTMLTextAreaElement>("textarea")!, "Hello");
    });
    expect(send.disabled).toBe(true); // no address yet
    await act(async () => type(address, "priya@gmail.com"));
    expect(send.disabled).toBe(false);
    await act(async () => send.click());
    const form = (fetchMock.mock.calls[0] as unknown as [string, { body: FormData }])[1].body;
    expect(form.get("to")).toBe("priya@gmail.com");
    expect(form.get("subject")).toBe("Your visit");
    expect(onSent).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
