// ADR 0055 · The handover to the console: its own key, 200 = in the console, 422 = staff fix the form, anything else retried.
import { describe, expect, it, vi } from "vitest";
import { consoleConfig, runConsoleHandovers, sendToConsole, type HandoverRow } from "./console-handover";

const row: HandoverRow = {
  lead_id: "11111111-1111-1111-1111-111111111111",
  status: "pending",
  tries: 0,
  requested_by_email: "staff@example.com",
  form: {
    child: { first: "Aarav", last: "Shah", birthday: "2022-05-04" },
    year: "2027-28",
    grade: "PG",
    campus: "",
    daycare: false,
    joins_on: "",
    parents: [{ first: "Mira", last: "Shah", phone: "9876543210", email: "", relation: "Mother" }],
  },
};
const cfg = { url: "https://engine.example", key: "k-123", account: "a1" };
const answer = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("the console handover", () => {
  it("is off until the console's address, key and the school's account are all set", () => {
    expect(consoleConfig({ CONSOLE_ENGINE_URL: "https://e/" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(consoleConfig({ CONSOLE_ENGINE_URL: "https://e/", CONSOLE_ADMISSIONS_KEY: "k" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(
      consoleConfig({ CONSOLE_ENGINE_URL: "https://e/", CONSOLE_ADMISSIONS_KEY: "k", CONSOLE_ACCOUNT_ID: "a1" } as unknown as NodeJS.ProcessEnv),
    ).toEqual({ url: "https://e", key: "k", account: "a1" });
  });

  it("posts the form once to the console's one route with its own key", async () => {
    const f = answer(200, { family: "f1", child: "c1", made: true, exceptions: [], already: false });
    const out = await sendToConsole(row, cfg, f as unknown as typeof fetch);
    expect(out).toEqual({ status: "sent", result: { family: "f1", child: "c1", made: true, exceptions: [], already: false } });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://engine.example/admissions/admit");
    expect((init.headers as Record<string, string>)["x-admissions-key"]).toBe("k-123");
    expect(JSON.parse(init.body as string)).toMatchObject({ lead: row.lead_id, by: "staff@example.com", grade: "PG", year: "2027-28" });
  });

  it("keeps a refusal's reason for staff and retries everything else", async () => {
    expect(await sendToConsole(row, cfg, answer(422, { detail: "say which campus" }) as unknown as typeof fetch)).toEqual({
      status: "refused",
      error: "say which campus",
    });
    expect((await sendToConsole(row, cfg, answer(503, {}) as unknown as typeof fetch)).status).toBe("pending");
    const down = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    });
    expect(await sendToConsole(row, cfg, down as unknown as typeof fetch)).toEqual({ status: "pending", error: "ECONNREFUSED" });
  });

  it("sends nothing from the cron when not set up", async () => {
    expect(await runConsoleHandovers(fetch, null)).toEqual({ sent: 0, refused: 0, pending: 0, skipped: "not configured" });
  });
});
