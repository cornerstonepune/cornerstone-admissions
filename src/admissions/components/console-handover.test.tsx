// @vitest-environment jsdom
// ADR 0056: an admitted lead that has not been handed over opens its Admit form at once (for staff who may edit);
// one already sent, or a viewer, sees no form.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConsoleHandover } from "./console-handover";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const lead = { child_name: "Kid Testchild", child_dob: null, grade: "Grade 3", daycare: false, campus: null, deal: { contact: { name: "Mum Testchild", phone: "+919000000001", email: null } } };

async function open(handover: unknown, canEdit = true) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ handover }), { status: 200 })));
  await act(async () => {
    root.render(<ConsoleHandover leadId="l1" lead={lead as never} canEdit={canEdit} />);
  });
}

describe("ConsoleHandover", () => {
  it("opens the Admit form at once when the lead has not been handed over", async () => {
    await open(null);
    expect(container.querySelector("#admit-dob")).not.toBeNull();
    expect(container.querySelector<HTMLInputElement>("#admit-first")?.value).toBe("Kid");
  });
  it("opens no form while a send waits", async () => {
    await open({ status: "pending", tries: 1, last_error: null, result: null, form: {}, sent_at: null });
    expect(container.querySelector("#admit-dob")).toBeNull();
  });
  it("opens no form for a viewer", async () => {
    await open(null, false);
    expect(container.querySelector("#admit-dob")).toBeNull();
  });
  it("opens no form once the child is in the console", async () => {
    await open({ status: "sent", tries: 1, last_error: null, result: { made: true, exceptions: [] }, form: {}, sent_at: "2026-12-14" });
    expect(container.querySelector("#admit-dob")).toBeNull();
  });
});
