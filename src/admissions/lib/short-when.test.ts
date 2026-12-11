import { describe, expect, it } from "vitest";
import { shortWhen } from "./short-when";

// 11 Dec 2026, 23:30 IST (Friday)
const now = new Date("2026-12-11T18:00:00Z");

describe("shortWhen", () => {
  it("shows the time for today, in India time", () => {
    expect(shortWhen("2026-12-11T09:03:00Z", now)).toMatch(/^2:33\s?pm$/i);
  });
  it("counts days in India, not UTC: 00:30 IST on the 11th is today", () => {
    expect(shortWhen("2026-12-10T19:00:00Z", now)).toMatch(/^12:30\s?am$/i);
  });
  it("says Yesterday, then the weekday, then the date", () => {
    expect(shortWhen("2026-12-10T06:00:00Z", now)).toBe("Yesterday");
    expect(shortWhen("2026-12-08T06:00:00Z", now)).toBe("Tue");
    expect(shortWhen("2026-12-01T06:00:00Z", now)).toBe("1 Dec");
    expect(shortWhen("2025-11-20T06:00:00Z", now)).toBe("20 Nov 2025");
  });
  it("is blank for nothing", () => {
    expect(shortWhen(null, now)).toBe("");
    expect(shortWhen("not a date", now)).toBe("");
  });
});
