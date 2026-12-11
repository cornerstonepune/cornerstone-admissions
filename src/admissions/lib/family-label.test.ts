import { describe, expect, it } from "vitest";
import { familyLabel } from "./family-label";
import { normalizeConversation } from "@/lib/inbox/conversations";

describe("familyLabel", () => {
  it("reads Parent (Child), falls back to the number, and never repeats a child already in the name", () => {
    expect(familyLabel({ name: "Anand Panchal", phone: "+91", child_name: "Sarang" })).toBe("Anand Panchal (Sarang)");
    expect(familyLabel({ name: "", phone: "+919800000000", child_name: null })).toBe("+919800000000");
    expect(familyLabel({ name: "+91 98000 00000", phone: "+919800000000", child_name: "Tista" })).toBe("Parent of Tista");
    expect(familyLabel({ name: "Sarang's mother", phone: "+91", child_name: "Sarang" })).toBe("Sarang's mother");
    expect(familyLabel(null, "Unknown")).toBe("Unknown");
  });

  it("the Inbox select's newest lead names the child; the v1 select adds no field", () => {
    const base = { id: "c", contact: { id: "p", name: "Nikita", phone: "+91", contact_tags: [] } };
    const withLeads = normalizeConversation({
      ...base,
      contact: { ...base.contact, leads: [
        { child_name: "Old", created_at: "2025-01-01T00:00:00Z" },
        { child_name: "Ovee", created_at: "2026-12-01T00:00:00Z" },
      ] },
    } as never);
    expect(withLeads.contact?.child_name).toBe("Ovee");
    expect("leads" in (withLeads.contact ?? {})).toBe(false);
    expect("child_name" in (normalizeConversation(base as never).contact ?? {})).toBe(false);
  });
});
