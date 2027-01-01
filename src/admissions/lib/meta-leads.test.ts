// ADR 0061 · Instagram and Facebook ad forms: which leads a webhook names, what a form's answers become, and that a
// form opens a chat (not a lead) and sends the first WhatsApp once. The claims themselves are tests/db/meta-leads.test.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  row: {} as Record<string, unknown>,
  approved: true,
  replyFree: true,
  openLead: false,
  repliedAt: null as string | null,
  chat: null as Record<string, unknown> | null,
  lastError: null as string | null,
  writes: [] as { table: string; op: string; row: unknown }[],
  intake: vi.fn(),
  send: vi.fn(),
}));

vi.mock("@/lib/automations/admin-client", () => ({
  supabaseAdmin: () => ({
    rpc: async (fn: string) => ({ data: fn === "claim_meta_leads" ? [h.row] : fn === "ad_contact" ? "c" : h.replyFree, error: null }),
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "is", "not", "order", "limit", "single"]) q[m] = () => q;
      for (const op of ["insert", "update", "upsert"]) q[op] = (row: unknown) => (h.writes.push({ table, op, row }), q);
      const data: Record<string, unknown> = {
        accounts: { owner_user_id: "owner" },
        conversations: [{ ad_enquiry: h.chat }],
        profiles: [{ user_id: "lakshmi" }],
        leads: h.openLead ? [{ id: "l" }] : [],
        meta_leads: [{ leadgen_id: "1", reply_error: h.lastError, reply_at: h.repliedAt }],
        message_templates: h.approved ? [{ id: "t" }] : [],
      };
      q.then = (resolve: (v: unknown) => void) => resolve({ data: data[table] ?? null, error: null });
      return q;
    },
  }),
}));
vi.mock("./booking", () => ({ sendTemplate: h.send }));
vi.mock("./intake", async (real) => ({ ...(await real<typeof import("./intake")>()), intake: h.intake }));

import { metaLeadsConfig, readAdForm, readLeadgen, runMetaLeads } from "./meta-leads";

const CFG = { token: "EAAsecret", pageId: "77", accountId: "acc" };
const FORM = [
  { name: "full_name", values: ["Asha Test"] },
  { name: "phone_number", values: ["+919800000001"] },
  { name: "which_grade_are_you_looking_for?", values: ["grade_2"] },
];
const meta = (field_data: unknown = FORM, created = new Date().toISOString().replace(/\.\d+Z$/, "+0000"), status = 200) =>
  vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
    Response.json(status === 200 ? { created_time: created, field_data } : { error: { message: "token expired" } }, { status }),
  );
const wrote = (table: string) => h.writes.filter((w) => w.table === table).map((w) => w.row);

beforeEach(() => {
  h.writes = [];
  h.approved = h.replyFree = true;
  h.openLead = false;
  h.chat = h.repliedAt = null;
  h.lastError = null;
  h.row = { leadgen_id: "1", account_id: "acc", tries: 1, contact_id: null };
  h.intake.mockReset().mockResolvedValue({ contact_id: "c", lead_id: "l", created: true });
  h.send.mockReset().mockResolvedValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("readLeadgen", () => {
  const body = (value: object, field = "leadgen") => ({ object: "page", entry: [{ changes: [{ field, value }] }] });
  it("reads our Page's leads, once each", () => {
    const v = { leadgen_id: 123, page_id: 77, form_id: 5, ad_id: 6 };
    const twice = { object: "page", entry: [...body(v).entry, ...body(v).entry] };
    expect(readLeadgen(twice, "77")).toEqual([{ leadgen_id: "123", form_id: "5", ad_id: "6" }]);
  });
  it("ignores another Page, another field, an id that isn't one, and nonsense", () => {
    expect(readLeadgen(body({ leadgen_id: "1", page_id: "78" }), "77")).toEqual([]);
    expect(readLeadgen(body({ leadgen_id: "1", page_id: "77" }, "feed"), "77")).toEqual([]);
    expect(readLeadgen(body({ leadgen_id: "1/me", page_id: "77" }), "77")).toEqual([]);
    for (const x of [null, "x", { object: "page", entry: "x" }]) expect(readLeadgen(x, "77")).toEqual([]);
  });
});

describe("readAdForm", () => {
  it("reads Meta's questions and the school's own", () => {
    expect(
      readAdForm([
        ...FORM,
        { name: "email", values: ["Asha@Example.com"] },
        { name: "child's_name", values: ["Mira"] },
        { name: "child's_date_of_birth", values: ["14/03/2022"] },
        { name: "city", values: ["Pune"] },
      ]),
    ).toMatchObject({ phone: "+919800000001", parent: "Asha Test", child: "Mira", dob: "2022-03-14", grade: "Grade 2", area: "Pune", answers: expect.stringContaining("email: Asha@Example.com") });
  });
  it("reads the school's live form: the grade band names the campus, and every answer is kept", () => {
    const live = (band: string) =>
      readAdForm([
        { name: "which_grade_are_you_applying_for?", values: [band] },
        { name: "when_are_you_planning_admission?", values: ["next_year"] },
        { name: "where_does_your_child_study_currently?", values: ["Test School"] },
        { name: "full_name", values: ["Asha Test"] },
        { name: "phone_number", values: ["+919800000001"] },
      ]);
    expect(live("nursery_-_skg")).toMatchObject({ campus: "neev", parent: "Asha Test", child: undefined });
    expect(live("Grades 1–5").campus).toBe("gurukul");
    expect(live("grades_6_and_above.").campus).toBeUndefined();
    expect(live("Grades 1–5").answers).toBe(
      "which grade are you applying for?: Grades 1–5; when are you planning admission?: Next year; where does your child study currently?: Test School; full name: Asha Test",
    );
  });
  it("reads the options as Meta's API really sends them, underscores first (1 Jan 2027)", () => {
    const f = readAdForm([
      { name: "which_grade_are_you_applying_for?", values: ["_grades_1–5"] },
      { name: "when_are_you_planning_admission?", values: ["_mid-year_transfer"] },
      { name: "email", values: ["asha_test@example.com"] },
    ]);
    expect(f).toMatchObject({ grade: "Grades 1–5", campus: "gurukul" });
    expect(f.answers).toBe("which grade are you applying for?: Grades 1–5; when are you planning admission?: Mid-year transfer; email: asha_test@example.com");
  });
  it("prefers the WhatsApp number, and passes over a yes/no question that says WhatsApp", () => {
    const f = [...FORM, { name: "whatsapp_number", values: ["9800000002"] }, { name: "may_we_message_you_on_whatsapp?", values: ["Yes"] }];
    expect(readAdForm(f).phone).toBe("9800000002");
    expect(readAdForm([...FORM, f[4]]).phone).toBe("+919800000001");
  });
  it("has no phone for Meta's test lead", () => {
    expect(readAdForm([{ name: "phone_number", values: ["<test lead: dummy data for phone_number>"] }]).phone).toBeUndefined();
  });
});

describe("runMetaLeads", () => {
  it("opens a chat with the answers on it, makes no lead, and sends the template once", async () => {
    const fetched = meta();
    expect(await runMetaLeads("1", fetched, CFG)).toEqual({ done: 1, failed: 0 });
    expect(String(fetched.mock.calls[0][0])).not.toContain("EAAsecret"); // the token never sits in an address
    expect(h.intake).not.toHaveBeenCalled();
    expect(wrote("conversations")).toEqual([
      { account_id: "acc", user_id: "owner", contact_id: "c" },
      { ad_enquiry: expect.objectContaining({ at: expect.any(String), parent: "Asha Test", grade: "Grade 2", campus: "gurukul" }) },
    ]);
    expect(JSON.stringify(wrote("conversations"))).not.toContain("9800000001");
    expect(h.send).toHaveBeenCalledExactlyOnceWith(expect.anything(), { account_id: "acc", contact_id: "c", owner_id: "owner" }, "ad_enquiry_received");
    expect(wrote("meta_leads").at(-1)).toMatchObject({ status: "done", reply_error: null });
  });
  it("puts a family with an open lead on that lead, never changing it", async () => {
    h.openLead = true;
    await runMetaLeads("1", meta(), CFG);
    expect(wrote("conversations")[1]).toMatchObject({ ad_enquiry: { on_lead: true } });
    expect(h.intake.mock.calls[0][2]).toMatchObject({ contactId: "c", sources: ["insta_fb"], fill: false });
    expect(h.send).toHaveBeenCalledOnce();
  });
  it("sends nothing when the family had it already", async () => {
    h.replyFree = false;
    await runMetaLeads("1", meta(), CFG);
    expect(h.send).not.toHaveBeenCalled();
    expect(JSON.stringify(wrote("contact_notes"))).not.toContain("Please call");
    h.lastError = "sending"; // that send was cut off: staff must know
    await runMetaLeads("1", meta(), CFG);
    expect(h.send).not.toHaveBeenCalled();
    expect(JSON.stringify(wrote("contact_notes"))).toContain("Please call");
  });
  it("doesn't file again what the parent's own WhatsApp brought first, but files anything it lacked", async () => {
    const at = new Date().toISOString();
    h.chat = { at, answers: "full name: Asha Test; which grade are you looking for?: Grade 2; phone on the form: 919800000001" };
    await runMetaLeads("1", meta(), CFG);
    expect(wrote("conversations")).toEqual([]);
    expect(wrote("contact_notes")).toEqual([]);
    // cut short by the parent, or another child's form on the same number
    for (const answers of ["", "full name: Asha Test; which grade are you looking for?: Grade 5"]) {
      h.writes = [];
      h.chat = { at, answers };
      await runMetaLeads("1", meta(), CFG);
      expect(wrote("conversations")).toHaveLength(2);
      expect(JSON.stringify(wrote("contact_notes"))).toContain("Grade 2");
    }
  });
  it("asks nobody to call a family the welcome menu has answered", async () => {
    h.approved = false;
    h.repliedAt = new Date().toISOString();
    await runMetaLeads("1", meta(), CFG);
    expect(JSON.stringify(wrote("contact_notes"))).not.toContain("Please call");
    for (const error of ["the welcome menu did not go out", "sending"]) {
      h.writes = [];
      h.lastError = error; // "sending" on this form's own row: its send was cut off
      await runMetaLeads("1", meta(), CFG);
      expect(JSON.stringify(wrote("contact_notes"))).toContain("Please call");
    }
  });
  it("keeps the answers before it marks the chat, and then the family, as done", async () => {
    await runMetaLeads("1", meta(), CFG);
    expect(h.writes.slice(0, 4).map((w) => w.table)).toEqual(["conversations", "contact_notes", "conversations", "meta_leads"]);
    expect(wrote("contacts")).toEqual([]);
  });
  it("doesn't open or note the family again on a retry", async () => {
    h.row = { ...h.row, contact_id: "c", tries: 2 };
    await runMetaLeads("1", meta(), CFG);
    expect(wrote("conversations")).toEqual([]);
    expect(wrote("contact_notes")).toEqual([]);
    expect(h.send).toHaveBeenCalledOnce();
  });
  it("files a form older than a day with a note to call, not a message", async () => {
    await runMetaLeads("1", meta(FORM, "2026-01-01T00:00:00+0000"), CFG);
    expect(wrote("conversations")).toHaveLength(2);
    expect(h.send).not.toHaveBeenCalled();
    expect(JSON.stringify(wrote("contact_notes"))).toContain("more than a day");
  });
  it("leaves a note to call when the template isn't approved or WhatsApp refuses", async () => {
    h.approved = false;
    await runMetaLeads("1", meta(), CFG);
    expect(h.send).not.toHaveBeenCalled();
    expect(JSON.stringify(wrote("contact_notes"))).toContain("not approved yet");
    h.approved = true;
    h.writes = [];
    h.send.mockResolvedValue(false);
    await runMetaLeads("1", meta(), CFG);
    expect(JSON.stringify(wrote("contact_notes"))).toContain("WhatsApp refused it");
  });
  it("tells staff about a form with no usable phone", async () => {
    await runMetaLeads("1", meta([{ name: "phone_number", values: ["123"] }]), CFG);
    expect(wrote("conversations")).toEqual([]);
    expect(wrote("notifications")).toHaveLength(1);
    expect(wrote("meta_leads").at(-1)).toMatchObject({ status: "no_phone" });
  });
  it("keeps a lead Meta won't give for later, and tells staff on the third try and the last", async () => {
    expect(await runMetaLeads("1", meta(FORM, "", 401), CFG)).toEqual({ done: 0, failed: 1 });
    expect(wrote("meta_leads").at(-1)).toEqual({ status: "pending", last_error: "Meta 401: token expired" });
    expect(wrote("notifications")).toEqual([]);
    h.row.tries = 3;
    await runMetaLeads("1", meta(FORM, "", 401), CFG);
    expect(wrote("notifications")).toHaveLength(1);
    h.row.tries = 93;
    await runMetaLeads("1", meta(FORM, "", 401), CFG);
    expect(JSON.stringify(wrote("notifications").at(-1))).toContain("stopped trying");
  });
  it("never keeps the token Meta quotes back", async () => {
    await runMetaLeads("1", vi.fn(async () => Response.json({ error: { message: "Malformed access token EAAsecret" } }, { status: 400 })), CFG);
    expect(wrote("meta_leads").at(-1)).toMatchObject({ last_error: "Meta 400: Malformed access token [token]" });
  });
  it("does nothing until it is set up", async () => {
    expect(metaLeadsConfig({ META_LEADS_TOKEN: "x" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(await runMetaLeads(undefined, meta(), null)).toMatchObject({ skipped: "not configured" });
  });
});
