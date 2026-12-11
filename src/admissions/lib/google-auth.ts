// Google sign-in for the admissions service account (ADR 0049, 0054): one key with domain-wide delegation, acting as a
// school mailbox. The calendar sync and the email sync both use it; each asks only for its own scope.
import { createSign } from "node:crypto";

export interface ServiceAccount {
  clientEmail: string;
  privateKey: string;
}

/** The key from GOOGLE_SERVICE_ACCOUNT_JSON (the JSON itself or base64 of it). Null when unset or unreadable. */
export function serviceAccount(env: NodeJS.ProcessEnv = process.env): ServiceAccount | null {
  const raw = env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8")) as {
      client_email?: string;
      private_key?: string;
    };
    return sa.client_email && sa.private_key ? { clientEmail: sa.client_email, privateKey: sa.private_key } : null;
  } catch {
    return null;
  }
}

/** An access token acting as `subject` (a Workspace user) with `scope`, signed with the service account's key. */
export async function delegatedToken(
  sa: ServiceAccount,
  subject: string,
  scope: string,
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
): Promise<string> {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const iat = Math.floor(now / 1000);
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: sa.clientEmail,
    sub: subject,
    scope,
    aud: "https://oauth2.googleapis.com/token",
    iat,
    exp: iat + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(sa.privateKey, "base64url");
  const res = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; error_description?: string; error?: string };
  if (!res.ok || !body.access_token) throw new Error(`Google sign-in failed: ${body.error_description ?? body.error ?? res.status}`);
  return body.access_token;
}
