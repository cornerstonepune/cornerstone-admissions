// ADR 0061 · The ad-form webhook: only a request Meta signed gets in, it fails closed, and a lead is stored before the 200.
import crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ store: vi.fn(), run: vi.fn(), after: [] as (() => Promise<void>)[] }));
vi.mock("next/server", async (real) => ({ ...(await real<typeof import("next/server")>()), after: (f: () => Promise<void>) => h.after.push(f) }));
vi.mock("@/lib/automations/admin-client", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/admissions/lib/meta-leads", async (real) => ({
  ...(await real<typeof import("@/admissions/lib/meta-leads")>()),
  storeLeads: h.store,
  runMetaLeads: h.run,
}));

import { GET, POST } from "./route";

const URL_ = "https://x.test/api/admissions/meta-leads";
const BODY = JSON.stringify({ object: "page", entry: [{ changes: [{ field: "leadgen", value: { leadgen_id: "9", page_id: "77" } }] }] });
const post = (body = BODY, secret = "app-secret") =>
  POST(
    new Request(URL_, {
      method: "POST",
      body,
      headers: { "x-hub-signature-256": `sha256=${crypto.createHmac("sha256", secret).update(body).digest("hex")}` },
    }),
  );

beforeEach(() => {
  h.store.mockReset().mockResolvedValue(undefined);
  h.run.mockReset();
  h.after = [];
  vi.stubEnv("META_APP_SECRET", "app-secret");
  vi.stubEnv("META_LEADS_TOKEN", "t");
  vi.stubEnv("META_LEADS_PAGE_ID", "77");
  vi.stubEnv("ADMISSIONS_ACCOUNT_ID", "acc");
  vi.stubEnv("META_LEADS_VERIFY_TOKEN", "vt");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST", () => {
  it("stores the lead, answers 200, then works on it", async () => {
    expect((await post()).status).toBe(200);
    expect(h.store).toHaveBeenCalledWith({}, "acc", [{ leadgen_id: "9", form_id: null, ad_id: null }]);
    await h.after[0]();
    expect(h.run).toHaveBeenCalledWith("9");
  });
  it("reads a long id sent as a bare number without rounding it", async () => {
    await post(BODY.replace('"9"', "99999999999999999"));
    expect(h.store.mock.calls[0][2][0].leadgen_id).toBe("99999999999999999");
  });
  it("refuses a wrong signature, and any request when the secret is missing", async () => {
    expect((await post(BODY, "guess")).status).toBe(401);
    vi.stubEnv("META_APP_SECRET", "");
    expect((await post()).status).toBe(401);
    expect(h.store).not.toHaveBeenCalled();
  });
  it("asks Meta to try again when it isn't set up or can't store", async () => {
    h.store.mockRejectedValue(new Error("db down"));
    expect((await post()).status).toBe(500);
    vi.stubEnv("META_LEADS_TOKEN", "");
    expect((await post()).status).toBe(503);
  });
});

describe("GET", () => {
  const get = (token: string) => GET(new Request(`${URL_}?hub.mode=subscribe&hub.challenge=42&hub.verify_token=${token}`));
  it("answers Meta's check only with our token, and never when none is set", async () => {
    expect(await (await get("vt")).text()).toBe("42");
    expect((await get("no")).status).toBe(403);
    vi.stubEnv("META_LEADS_VERIFY_TOKEN", "");
    expect((await get("")).status).toBe(403);
  });
});
