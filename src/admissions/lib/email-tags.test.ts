// ADR 0054 · The system's tags on an email, and which family an unknown sender may be.
import { describe, expect, it } from "vitest";
import { phonesIn, suggestFamilies, tagEmail } from "./email-tags";

describe("tagEmail", () => {
  it("tags by what the email is about", () => {
    expect(tagEmail("Admission enquiry for Nursery", "Can we visit the campus on Saturday?")).toEqual(["Enquiry", "Visit"]);
    expect(tagEmail("Re: Fee structure", "Is the term fee payable by UPI?")).toEqual(["Fees"]);
    expect(tagEmail("Documents", "Attached the birth certificate and Aadhaar")).toEqual(["Documents"]);
    expect(tagEmail("Bus", "Is there a pick-up from Aundh? And after-school daycare?")).toEqual(["Transport", "Daycare"]);
    expect(tagEmail("Hello", "Thank you")).toEqual([]);
  });
});

describe("phonesIn", () => {
  it("finds Indian mobiles however they're written", () => {
    expect(phonesIn("call 98220 41733 or +91-98230-11872, office 020 2567 1234")).toEqual(["9822041733", "9823011872"]);
  });
});

describe("suggestFamilies", () => {
  const families = [
    { contact_id: "a", name: "Rohan Deshmukh", phone: "+919822041733", email: null, child_names: ["Ira"] },
    { contact_id: "b", name: "Meera Iyer", phone: "+919800000001", email: "meera@x.in", child_names: ["Advait"] },
    { contact_id: "c", name: "Anita Rao", phone: "+919800000002", email: null, child_names: ["Kabir"] },
  ];
  it("puts a phone written in the email first, with why", () => {
    const s = suggestFamilies({ fromEmail: "r.d@yahoo.co.in", fromName: null, subject: "Seat", body: "My number is 98220 41733" }, families);
    expect(s[0]).toMatchObject({ contact_id: "a", reason: "Same phone as in the email: 98220 41733" });
  });
  it("matches the same address exactly, and the parent's or child's name", () => {
    expect(suggestFamilies({ fromEmail: "meera@x.in", fromName: null, subject: "", body: "" }, families)[0].contact_id).toBe("b");
    const byName = suggestFamilies({ fromEmail: "x@y.in", fromName: "Anita Rao", subject: "", body: "about Kabir" }, families);
    expect(byName[0]).toMatchObject({ contact_id: "c" });
    expect(byName[0].reason).toContain("Child's name");
  });
  it("suggests nobody when nothing matches", () => {
    expect(suggestFamilies({ fromEmail: "z@q.in", fromName: "Zed", subject: "Hi", body: "Hello" }, families)).toEqual([]);
  });
});
