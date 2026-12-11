// The system's tags on an email as it arrives (ADR 0054): a fixed list, matched by plain keyword rules in code, so a tag
// is free, instant and explainable ("it says 'fee'"). Staff change them freely afterwards. No model reads the mail.

export const EMAIL_TAGS = ["Enquiry", "Visit", "Documents", "Fees", "Transport", "Daycare"] as const;
export type EmailTag = (typeof EMAIL_TAGS)[number];

const RULES: [EmailTag, RegExp][] = [
  ["Enquiry", /\b(admissions?|enquir(y|ies|e)|inquir(y|ies|e)|seats?|vacanc(y|ies)|availability|interested|apply|application|curriculum|cbse|icse|cambridge|igcse|ib)\b/i],
  ["Visit", /\b(visit|tour|see the (school|campus)|campus|appointment|meet(ing)?|come (by|over|and see))\b/i],
  ["Documents", /\b(documents?|certificates?|aadhaa?r|report cards?|transfer certificate|tc|birth|photos?|passport|attached|attachment|enclosed|forms?)\b/i],
  ["Fees", /\b(fees?|payment|pay|paid|upi|neft|cheque|instal?ments?|discount|cost|deposit|refund|receipt|amount)\b|₹|\brs\.?\s?\d/i],
  ["Transport", /\b(bus|transport|van|pick[- ]?up|drop|route)\b/i],
  ["Daycare", /\b(day ?care|after[- ]?school|creche|crèche)\b/i],
];

/** Tags for an email from its subject and new text (never the quoted history: that is the last email's topic). */
export function tagEmail(subject: string, body: string): EmailTag[] {
  const text = `${subject}\n${body}`;
  return RULES.filter(([, re]) => re.test(text)).map(([tag]) => tag);
}

// ── Who wrote it: a suggestion for "Link to family" ─────────────────────────────────────────────────────────────────

export interface FamilyCandidate {
  contact_id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  child_names: string[];
}
export interface Suggestion {
  contact_id: string;
  reason: string;
  score: number;
}

const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
/** Indian mobile numbers written in an email, as their last 10 digits. */
export function phonesIn(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/(?:\+?91[\s-]?)?(?:0)?[6-9]\d(?:[\s-]?\d){8}/g)) {
    const d = digits(m[0]).slice(-10);
    if (d.length === 10) found.add(d);
  }
  return [...found];
}

const words = (s: string) => s.toLowerCase().match(/[a-zऀ-ॿ]{3,}/g) ?? [];

/**
 * Families this email may be from, best first: the same address (exact), a phone number written in it, the parent's
 * name in the sender's name, a child's first name in the text. At most `limit`.
 */
export function suggestFamilies(
  email: { fromEmail: string; fromName: string | null; subject: string; body: string },
  families: FamilyCandidate[],
  limit = 3,
): Suggestion[] {
  const phones = phonesIn(`${email.subject}\n${email.body}`);
  const textWords = new Set(words(`${email.subject}\n${email.body}`));
  const senderWords = new Set(words(email.fromName ?? email.fromEmail.split("@")[0].replace(/[._\d]+/g, " ")));
  const out: Suggestion[] = [];
  for (const f of families) {
    if (f.email && f.email.trim().toLowerCase() === email.fromEmail) {
      out.push({ contact_id: f.contact_id, reason: "Same email address on file", score: 100 });
      continue;
    }
    const phone = digits(f.phone).slice(-10);
    if (phone.length === 10 && phones.includes(phone)) {
      out.push({ contact_id: f.contact_id, reason: `Same phone as in the email: ${phone.slice(0, 5)} ${phone.slice(5)}`, score: 80 });
      continue;
    }
    const nameHits = words(f.name ?? "").filter((w) => senderWords.has(w));
    const child = f.child_names.map((c) => words(c)[0]).find((w) => w && textWords.has(w));
    const score = (nameHits.length ? 30 + 10 * Math.min(nameHits.length, 2) : 0) + (child ? 25 : 0);
    if (score > 0) {
      const why = [nameHits.length ? "Parent's name matches the sender" : null, child ? `Child's name in the email` : null];
      out.push({ contact_id: f.contact_id, reason: why.filter(Boolean).join(" · "), score });
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
