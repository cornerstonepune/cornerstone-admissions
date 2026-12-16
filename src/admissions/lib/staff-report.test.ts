// ADR 0058: what a staff report may hold before it becomes a public GitHub issue.
import { describe, expect, it } from "vitest";
import { browserOf, fenced, issueBody, issueTitle, REFUSED, refusal, routeOnly, shotRefusal } from "./staff-report";

const at = new Date("2026-12-16T09:05:00Z");

describe("staff report", () => {
  it("refuses a phone number or an email, and lets plain words through", () => {
    expect(refusal("call 98765 43210")).toBe(REFUSED);
    expect(refusal("fine", "mail a@b.com")).toBe(REFUSED);
    expect(refusal("The pipeline would not load for Grade 2")).toBeNull();
  });

  it("keeps the page's path without its ids or query", () => {
    expect(routeOnly("/leads/3f2a9c1e-0000-4000-8000-000000000000?tab=x")).toBe("/leads/[id]");
    expect(routeOnly("https://elsewhere.test/x")).toBe("/");
    expect(routeOnly("/a`@b<img>")).toBe("/abimg");
  });

  it("fences the words so nothing is markdown, and no @ or # can ping or link", () => {
    expect(fenced("ask @team about #12\n~~~")).toBe("~~~~text\nask @​team about #​12\n~~~\n~~~~");
    expect(issueTitle("@everyone look")).toBe("@​everyone look");
    expect(issueTitle("x".repeat(100)).length).toBeLessThanOrEqual(80);
  });

  it("the issue holds the words, the expectation, the page, the role, the browser, the time and where the picture is", () => {
    const body = issueBody({ what: "Nothing saved", expected: "A saved lead", route: "/leads/abc123", role: "agent", browser: browserOf("Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36"), at, shotUrl: "https://p.test/api/admissions/report/shot/x" });
    expect(body).toContain("Nothing saved");
    expect(body).toContain("A saved lead");
    expect(body).toContain("`/leads/[id]`");
    expect(body).toContain("a portal agent");
    expect(body).toContain("Chrome 130 on Android");
    expect(body).not.toContain("Mozilla");
    expect(body).toContain("16 Dec 2026, 14:35 IST");
    expect(body).toContain("for admins only: https://p.test/api/admissions/report/shot/x");
    expect(issueBody({ what: "x", expected: "", route: "/", role: "agent", browser: "b", at, shotUrl: null })).toContain("### Screenshot\n\nnone");
  });

  it("takes a picture of at most 3 MB and nothing else", () => {
    expect(shotRefusal({ type: "image/jpeg", size: 1000 })).toBeNull();
    expect(shotRefusal({ type: "text/plain", size: 10 })).toMatch(/must be a picture/);
    expect(shotRefusal({ type: "image/png", size: 4 * 1024 * 1024 })).toMatch(/too large/);
  });
});
