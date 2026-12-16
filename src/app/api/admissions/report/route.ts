import { NextResponse } from "next/server";
import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { supabaseAdmin } from "@/lib/automations/admin-client";
import { checkRateLimit } from "@/lib/rate-limit";
import { browserOf, issueBody, issueTitle, LABEL, MAX_CHARS, refusal, REPO, routeOnly, SHOT_BUCKET, shotRefusal } from "@/admissions/lib/staff-report";

/**
 * POST /api/admissions/report — Report a problem (ADR 0058), multipart: what, expected, where, shot (optional picture).
 * Any signed-in member. The picture goes to the private bucket; the words become one GitHub issue in this repository
 * (GITHUB_REPORTS_TOKEN, server-side only, never logged or returned). 5 an hour per person.
 */
const PER_HOUR = 5;
const no = (error: string, status = 422) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  try {
    const { userId, accountId, role } = await requireRole("viewer");
    const form = await request.formData();
    const what = String(form.get("what") ?? "").trim();
    const expected = String(form.get("expected") ?? "").trim();
    const route = routeOnly(String(form.get("where") ?? "/"));
    const shot = form.get("shot");
    const picture = shot instanceof File && shot.size > 0 ? shot : null;

    if (!what) return no("Please say what happened, or what you would like.");
    if (what.length + expected.length > MAX_CHARS) return no(`Please keep it under ${MAX_CHARS} characters.`);
    const refused = refusal(what, expected, route);
    if (refused) return no(refused);
    const badShot = picture ? shotRefusal(picture) : null;
    if (badShot) return no(badShot);

    const token = process.env.GITHUB_REPORTS_TOKEN?.trim();
    if (!token) return no("Reporting is not connected yet. Please tell the office in person.", 503);
    if (!checkRateLimit(`staff-report:${userId}`, { limit: PER_HOUR, windowMs: 3_600_000 }).success) {
      return no(`You have sent ${PER_HOUR} reports in the last hour. Please wait a little.`, 429);
    }

    let shotUrl: string | null = null;
    if (picture) {
      const id = crypto.randomUUID();
      const up = await supabaseAdmin().storage.from(SHOT_BUCKET).upload(`${accountId}/${id}`, picture, { contentType: picture.type });
      if (up.error) return no("The screenshot could not be kept. Please send without it, or try again.", 500);
      const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
      shotUrl = `${site}/api/admissions/report/shot/${id}`;
    }

    const body = issueBody({ what, expected, route, role, browser: browserOf(request.headers.get("user-agent") ?? ""), at: new Date(), shotUrl });
    const res = await fetch(`https://api.github.com/repos/${REPO}/issues`, {
      method: "POST",
      headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" },
      body: JSON.stringify({ title: issueTitle(what), body, labels: [LABEL] }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (!res || res.status !== 201) return no("It did not reach the team. Please try again in a minute.", 502);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
