// ADR 0058 · POST /api/admissions/report: a phone number is refused and nothing is sent; a good report makes one issue
// whose body has no picture, only where an admin opens it; the token is never returned.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ uploads: [] as string[] }));
vi.mock("@/lib/auth/account", () => ({
  requireRole: vi.fn(async () => ({ userId: "u1", accountId: "acc", role: "agent" })),
  toErrorResponse: vi.fn(() => Response.json({ error: "auth failed" }, { status: 401 })),
}));
vi.mock("@/lib/automations/admin-client", () => ({
  supabaseAdmin: () => ({ storage: { from: () => ({ upload: async (path: string) => (h.uploads.push(path), { error: null }) }) } }),
}));

import { POST } from "./route";

const post = (fields: Record<string, string | Blob>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return POST(new Request("https://p.test/api/admissions/report", { method: "POST", body: fd, headers: { "user-agent": "Chrome/130 Windows" } }));
};

describe("POST /api/admissions/report", () => {
  const sent: { url: string; body: { title: string; body: string; labels: string[] } }[] = [];
  beforeEach(() => {
    sent.length = 0;
    h.uploads.length = 0;
    process.env.GITHUB_REPORTS_TOKEN = "secret-token";
    process.env.NEXT_PUBLIC_SITE_URL = "https://p.test";
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      sent.push({ url, body: JSON.parse(String(init.body)) });
      return new Response("{}", { status: 201 });
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("refuses a phone number and sends nothing", async () => {
    const res = await post({ what: "call 98765 43210", where: "/today" });
    expect(res.status).toBe(422);
    expect(sent).toHaveLength(0);
  });

  it("makes one issue in the admissions repository, the picture kept in the portal", async () => {
    const res = await post({ what: "The pipeline did not load", expected: "The leads", where: "/leads/abc1", shot: new File([new Uint8Array([1, 2, 3])], "s.jpg", { type: "image/jpeg" }) });
    expect(res.status).toBe(200);
    expect(JSON.stringify(await res.json())).not.toContain("secret-token");
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("https://api.github.com/repos/cornerstonepune/cornerstone-admissions/issues");
    expect(sent[0].body.labels).toEqual(["from-the-tool"]);
    expect(sent[0].body.body).toContain("`/leads/[id]`");
    expect(h.uploads).toHaveLength(1);
    expect(h.uploads[0]).toMatch(/^acc\/[0-9a-f-]{36}$/);
    expect(sent[0].body.body).toContain(`https://p.test/api/admissions/report/shot/${h.uploads[0].slice(4)}`);
  });

  it("says so when reporting is not connected", async () => {
    delete process.env.GITHUB_REPORTS_TOKEN;
    const res = await post({ what: "Something", where: "/" });
    expect(res.status).toBe(503);
    expect(sent).toHaveLength(0);
  });
});
