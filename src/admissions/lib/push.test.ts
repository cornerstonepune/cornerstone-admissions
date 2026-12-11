// ADR 0051 · Phone alerts: who the alert names, what it says, and that a dead subscription is dropped.
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  subs: [] as { id: string; user_id: string; endpoint: string; p256dh: string; auth: string }[],
  deleted: [] as unknown[],
  members: [] as string[],
  send: vi.fn(),
}));
vi.mock("web-push", () => ({ default: { setVapidDetails: vi.fn(), sendNotification: h.send } }));
vi.mock("@/lib/automations/admin-client", () => ({
  supabaseAdmin: () => ({
    from: (t: string) => {
      const b: Record<string, unknown> = {};
      let del = false;
      b.select = () => b;
      b.delete = () => ((del = true), b);
      b.eq = (_c: string, v: unknown) => {
        if (del) {
          h.deleted.push(v);
          return Promise.resolve({ error: null });
        }
        return t === "push_subscriptions" ? Promise.resolve({ data: h.subs, error: null }) : b;
      };
      b.in = () => Promise.resolve({ data: h.members.map((user_id) => ({ user_id })), error: null });
      b.maybeSingle = async () => ({
        data: { name: "Anand Panchal", phone: "+91", leads: [{ child_name: "Sarang", created_at: "2026-12-01" }] },
        error: null,
      });
      return b;
    },
  }),
}));

import { alertFor, isPushEndpoint, notifyNewMessage, vapid } from "./push";

beforeEach(() => {
  h.subs = [];
  h.deleted = [];
  h.members = ["u1"];
  h.send.mockReset();
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "pub";
  process.env.VAPID_PRIVATE_KEY = "priv";
});

describe("alertFor", () => {
  it("names the family and says what came: text, or the kind of attachment", () => {
    expect(alertFor({ name: "Nikita", child_name: "Ovee" }, "text", "See you at 3")).toEqual({ title: "Nikita (Ovee)", body: "See you at 3" });
    expect(alertFor({ name: "", phone: "+91", child_name: "Tista" }, "audio", "")).toEqual({ title: "Parent of Tista", body: "Voice note" });
    expect(alertFor({}, "text", "x".repeat(200)).body).toHaveLength(140);
  });
});

describe("notifyNewMessage", () => {
  it("does nothing until the keys are set", async () => {
    delete process.env.VAPID_PRIVATE_KEY;
    expect(vapid()).toBeNull();
    expect(await notifyNewMessage({ accountId: "a", conversationId: "c", contactId: "p", contentType: "text", text: "hi" })).toMatchObject({ skipped: "not configured" });
  });

  it("alerts every device of the account, opening the chat, and drops a gone subscription", async () => {
    h.subs = [
      { id: "s1", user_id: "u1", endpoint: "https://fcm.googleapis.com/1", p256dh: "k", auth: "a" },
      { id: "s2", user_id: "u1", endpoint: "https://fcm.googleapis.com/2", p256dh: "k", auth: "a" },
    ];
    h.send.mockResolvedValueOnce({}).mockRejectedValueOnce(Object.assign(new Error("gone"), { statusCode: 410 }));
    expect(await notifyNewMessage({ accountId: "a", conversationId: "conv-9", contactId: "p", contentType: "text", text: "Is 11 ok?" })).toEqual({ sent: 1, removed: 1 });
    const payload = JSON.parse(h.send.mock.calls[0][1]);
    expect(payload).toEqual({ title: "Anand Panchal (Sarang)", body: "Is 11 ok?", url: "/inbox?c=conv-9", tag: "conv-9" });
    expect(h.deleted).toEqual(["s2"]);
  });

  it("never alerts a removed member's device, and drops it", async () => {
    h.subs = [{ id: "old", user_id: "gone-user", endpoint: "https://fcm.googleapis.com/x", p256dh: "k", auth: "a" }];
    expect(await notifyNewMessage({ accountId: "a", conversationId: "c", contactId: "p", contentType: "text", text: "hi" })).toEqual({ sent: 0, removed: 1 });
    expect(h.send).not.toHaveBeenCalled();
    expect(h.deleted).toEqual(["old"]);
  });
});

describe("isPushEndpoint", () => {
  it("accepts only the browsers' push services", () => {
    expect(isPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isPushEndpoint("https://web.push.apple.com/QG")).toBe(true);
    expect(isPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
    expect(isPushEndpoint("https://evil.example/fcm.googleapis.com")).toBe(false);
    expect(isPushEndpoint("https://fcm.googleapis.com.evil.example/x")).toBe(false);
    expect(isPushEndpoint("http://fcm.googleapis.com/x")).toBe(false);
    expect(isPushEndpoint("https://169.254.169.254/latest")).toBe(false);
  });
});
