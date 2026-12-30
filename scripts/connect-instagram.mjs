// Connects the Instagram ad form to the admissions portal (ADR 0061). Run by Nimish after pressing Copy on the Meta token.
// It reads the token from the clipboard, never prints it and never writes it to a file.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PAGE = "223828151538458", FORM = "2674853802959640", APP = "1864095234595494";
const GRAPH = process.env.TEST_GRAPH ?? "https://graph.facebook.com/v27.0";
const SITE = process.env.TEST_SITE ?? "https://admissions.cornerstoneschool.in";
const SCOPE = ["--scope", "cornerstone-school"];
const checkOnly = process.argv.includes("--check");
const dir = mkdtempSync(join(tmpdir(), "connect-ig-"));
const say = (s) => console.log(s);
class Stop extends Error {}
const stop = (s) => { throw new Stop(s); };
const run = (cmd, args, input) => spawnSync(cmd, args, { cwd: dir, input, encoding: "utf8" });
const vercel = (args, input) => run("vercel", [...args, ...SCOPE], input);

async function graph(path, token, method = "GET") {
  const res = await fetch(`${GRAPH}/${path}`, { method, headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok && !body.error, body, why: body.error?.message ?? `HTTP ${res.status}` };
}

function save(name, value) {
  const help = run("vercel", ["env", "add", "--help"]);
  const text = `${help.stdout}${help.stderr}`;
  const base = ["env", "add", name, ...(text.includes("--environment") ? ["--environment", "production"] : ["production"]), "--sensitive"];
  let r = vercel(base, value);
  if (r.status !== 0) // already there from an earlier run: replace it
    r = vercel([...base, "--force", ...(text.includes("--confirm-name") ? ["--confirm-name", name] : []), "--yes"], value);
  if (r.status !== 0) stop(`Vercel did not save ${name}: ${r.stderr.replaceAll(value, "***").trim().split("\n").pop()}`);
}

try {
  const link = vercel(["link", "--yes", "--project", "cornerstone-admissions"]);
  if (link.status !== 0) stop(`Vercel is not signed in on this Mac. Run: vercel login\n${link.stderr.trim()}`);
  if (checkOnly) {
    const live = vercel(["inspect", new URL(SITE).host]);
    say(live.status === 0 ? "Vercel: signed in, linked, live portal found. Ready." : `Vercel can't find the live portal: ${live.stderr.trim()}`);
  }
  else {
    const token = (run("pbpaste", []).stdout ?? "").trim();
    if (!/^EAA[A-Za-z0-9]{50,}$/.test(token)) stop("The clipboard doesn't hold a Meta token. Press Copy on the token in Meta, then run this again.");

    // 1. Is it the right token, and will Meta let it read the forms?
    const perms = await graph("me/permissions", token);
    if (!perms.ok) stop(`Meta refused the token: ${perms.why}`);
    const have = new Set((perms.body.data ?? []).filter((p) => p.status === "granted").map((p) => p.permission));
    const missing = ["leads_retrieval", "pages_show_list", "pages_read_engagement", "pages_manage_metadata", "pages_manage_ads", "ads_management"].filter((p) => !have.has(p));
    if (missing.length) stop(`The token is missing: ${missing.join(", ")}. Generate it again with those ticked.`);
    const page = await graph(`${PAGE}?fields=access_token`, token);
    if (!page.ok || !page.body.access_token) stop(`The token can't open the Cornerstone Pune Page: ${page.why}`);
    const leads = await graph(`${FORM}/leads?fields=id&limit=1`, page.body.access_token);
    if (!leads.ok) stop(`Meta won't let us read the form's answers yet: ${leads.why}`);
    say(`1/4 Token works. Meta lets us read the form (${leads.body.data?.length ? "answers found" : "no answers returned"}).`);

    // 2. Save the settings, then rebuild the live portal so it picks them up.
    const verify = randomBytes(24).toString("hex");
    save("META_LEADS_TOKEN", token);
    save("META_LEADS_PAGE_ID", PAGE);
    save("META_LEADS_VERIFY_TOKEN", verify);
    say("2/4 Saved in Vercel. Rebuilding the portal, about 2 minutes...");
    const dep = vercel(["redeploy", new URL(SITE).host]);
    if (dep.status !== 0) stop(`The rebuild failed: ${dep.stderr.trim().split("\n").pop()}`);
    const q = new URLSearchParams({ "hub.mode": "subscribe", "hub.verify_token": verify, "hub.challenge": "42" });
    let ready = false;
    for (let i = 0; i < 12 && !ready; i++) {
      const r = await fetch(`${SITE}/api/admissions/meta-leads?${q}`).catch(() => null);
      ready = !!r?.ok && (await r.text()) === "42";
      if (!ready) await new Promise((f) => setTimeout(f, process.env.TEST_SITE ? 10 : 5000));
    }
    if (!ready) stop("The portal was rebuilt but doesn't answer with the new settings yet. Tell Claude.");
    say("3/4 The portal is ready for Meta.");

    // 3. Switch the Page on for our app.
    const sub = await graph(`${PAGE}/subscribed_apps?subscribed_fields=leadgen`, page.body.access_token, "POST");
    if (!sub.ok) stop(`Everything is saved, but the Page could not be switched on: ${sub.why}. Tell Claude.`);
    run("pbcopy", [], verify);
    say(`4/4 The Page is switched on. One step left in the browser:
  https://developers.facebook.com/apps/${APP}/use_cases/customize/webhooks/?business_id=118012049542660&use_case_enum=WEBHOOKS
  Choose Page. Callback URL: ${SITE}/api/admissions/meta-leads
  Verify token: paste (it is on your clipboard now). Press Verify and save, then switch on "leadgen".`);
  }
} catch (e) {
  console.error(`\nStopped. ${e instanceof Stop ? e.message : "Unexpected problem: " + e.message}`);
  process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
