// Report a problem (ADR 0058): what a member of staff writes from the bar becomes one GitHub issue in this repository,
// labelled `from-the-tool`. This repository is public, so the issue holds only their words (checked here), the page's
// path with ids taken out, their role, a short browser name and the time: never a name, email, phone or id. A
// screenshot never goes to GitHub: it is kept in the private bucket `staff-report-shots` and the issue says where an
// admin opens it. No server imports, so every rule is tested on its own (staff-report.test.ts).

export const REPO = "cornerstonepune/cornerstone-admissions";
export const LABEL = "from-the-tool";
export const MAX_CHARS = 2000;
export const SHOT_BUCKET = "staff-report-shots";
export const SHOT_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const SHOT_MAX = 3 * 1024 * 1024;
export const WARNING = "Please do not type a parent's or child's name, a phone number or an email here. Say the grade and stage instead.";
export const REFUSED = "That looks like a phone number or an email; please take it out.";

const PHONE = /(?:\+?\d[\s().-]{0,2}){10,}/;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]{2,}/;

/** The kind words when any text holds a phone-number-shaped or email-shaped string, else null. */
export function refusal(...texts: string[]): string | null {
  return texts.some((t) => PHONE.test(t) || EMAIL.test(t)) ? REFUSED : null;
}

// A zero-width space after @ and # stops GitHub reading a mention or an issue link; the reader sees the same text.
export const neutralise = (t: string) => t.replace(/[@#]/g, (c) => `${c}​`);

/** The person's words in a fence longer than any run of tildes in them, so nothing is read as markdown or HTML. */
export function fenced(t: string): string {
  const longest = Math.max(0, ...(t.match(/~+/g) ?? []).map((r) => r.length));
  const f = "~".repeat(Math.max(3, longest + 1));
  return `${f}text\n${neutralise(t)}\n${f}`;
}

/** The page's path, no query, every part with a digit or over 40 characters written [id]; not this site's: "/". */
export function routeOnly(path: string): string {
  const p = (path || "/").split(/[?#]/)[0];
  if (!p.startsWith("/") || p.startsWith("//")) return "/";
  // only letters, dashes and underscores survive, so the path cannot break out of its code span in the issue
  const parts = p.split("/").filter(Boolean).map((s) => (s === "[id]" || /\d/.test(s) || s.length > 40 ? "[id]" : s.replace(/[^A-Za-z_-]/g, "")));
  return `/${parts.join("/")}`.slice(0, 200);
}

/** "Chrome 130 on Android": never the whole user agent. */
export function browserOf(ua: string): string {
  const b = ua.match(/(Edg|OPR|Firefox|Chrome|CriOS|FxiOS)\/(\d+)/) ?? (/Safari\//.test(ua) ? ua.match(/(Version)\/(\d+)/) : null);
  const names: Record<string, string> = { Edg: "Edge", OPR: "Opera", CriOS: "Chrome", FxiOS: "Firefox", Version: "Safari" };
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "another system";
  return b ? `${names[b[1]] ?? b[1]} ${b[2]} on ${os}` : `a browser on ${os}`;
}

export type Report = { what: string; expected: string; route: string; role: string; browser: string; at: Date; shotUrl: string | null };

export function issueTitle(what: string): string {
  const line = (what.split("\n").map((l) => l.trim()).find(Boolean) ?? "A problem").replace(/\s+/g, " ");
  return neutralise(line.length > 80 ? `${line.slice(0, 79).trimEnd()}…` : line);
}

const when = (at: Date) =>
  `${new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(at)} IST`;

export function issueBody(r: Report): string {
  return [
    "### What happened, or what they would like",
    fenced(r.what),
    "### What they expected",
    r.expected ? fenced(r.expected) : "not said",
    "### Page",
    `\`${routeOnly(r.route)}\``,
    "### Reported by",
    neutralise(`a portal ${r.role || "member"}`),
    "### Browser",
    neutralise(r.browser),
    "### When",
    when(r.at),
    "### Screenshot",
    r.shotUrl ? `Kept in the admissions portal, for admins only: ${r.shotUrl}` : "none",
    "",
    "_Made by the Report a problem button of the admissions portal._",
  ].join("\n\n");
}

/** Why a picture is refused, or null. */
export function shotRefusal(f: { type: string; size: number }): string | null {
  if (!(SHOT_TYPES as readonly string[]).includes(f.type)) return "The screenshot must be a picture (PNG, JPEG or WebP).";
  if (f.size > SHOT_MAX) return "The screenshot is too large. Please send a smaller one.";
  return null;
}
