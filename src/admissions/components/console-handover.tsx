"use client";

// An admitted child into the school console (ADR 0055): the Admit form on the lead panel, and how the handover stands.
import { useCallback, useEffect, useState } from "react";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GRADES, HIGHER } from "@/admissions/lib/grades";
import { admitYears, CAMPUSES, NEEDS_CAMPUS, parseAdmitForm, prefill, yearOf, type AdmitForm, type AdmitParent } from "@/admissions/lib/admit-form";

import { StatusChip } from "./parts";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const field =
  "min-h-11 w-full rounded-[var(--radius-control)] border border-input bg-background px-2 text-label text-foreground";

interface Handover {
  status: "pending" | "sent" | "refused";
  tries: number;
  last_error: string | null;
  result: { made: boolean; exceptions: string[]; already?: boolean } | null;
  form: AdmitForm;
  sent_at: string | null;
}

/** The console's reasons, in the office's words. */
const REASON: Record<string, string> = {
  two_families: "the parents' numbers belong to two families",
  name_matches_two: "two children in the console have this name",
  no_campus: "no campus offers next year's grade",
  top_grade: "next year's grade is beyond the top grade",
  parent_to_confirm: "a parent named here is not yet on that family's record",
};

type LeadForPrefill = Parameters<typeof prefill>[0];

export function ConsoleHandover({ leadId, lead, canEdit }: { leadId: string; lead: LeadForPrefill; canEdit: boolean }) {
  const [handover, setHandover] = useState<Handover | null | undefined>(undefined);
  const [form, setForm] = useState<AdmitForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/admissions/leads/${leadId}/handover`);
    if (!res.ok) return;
    const got = ((await res.json()) as { handover: Handover | null }).handover;
    setHandover(got);
    // ADR 0056: an admitted lead not yet handed over opens its Admit form at once, so the fields the console needs are
    // filled before anything else
    if (got === null && canEdit) setForm(prefill(lead));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the lead is read once, when the panel opens
  }, [leadId, canEdit]);
  useEffect(() => {
    load();
  }, [load]);

  async function send(f: AdmitForm) {
    const checked = parseAdmitForm(f);
    if ("error" in checked) return setError(checked.error);
    setError(null);
    setBusy(true);
    const res = await fetch(`/api/admissions/leads/${leadId}/handover`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ form: checked.form }),
    });
    const body = (await res.json().catch(() => ({}))) as { handover?: Handover; error?: string };
    setBusy(false);
    if (!res.ok) return setError(body.error ?? "Could not send. Try again.");
    setHandover(body.handover ?? null);
    if (body.handover?.status === "sent") {
      setForm(null);
      toast.success("In the school console");
    } else if (body.handover?.status === "refused") setError(body.handover.last_error);
    else setForm(null);
  }

  if (handover === undefined) return null;
  const sent = handover?.status === "sent";

  return (
    <section data-block="ConsoleHandover" className="grid gap-2 rounded-[var(--radius-card)] border border-input p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="m-0 text-title-small font-semibold">School console</h3>
        {sent ? (
          <StatusChip tone="ok">In the console</StatusChip>
        ) : handover?.status === "refused" ? (
          <StatusChip tone="late">Needs a fix</StatusChip>
        ) : handover?.status === "pending" ? (
          <StatusChip tone="wait">Sending</StatusChip>
        ) : (
          <StatusChip tone="quiet">Not sent yet</StatusChip>
        )}
        {!sent && !form && canEdit ? (
          <Button size="sm" className="ml-auto" onClick={() => setForm(handover?.form ?? prefill(lead))}>
            <Send className="size-4" aria-hidden />
            {handover ? "Correct and send" : "Send to console"}
          </Button>
        ) : null}
      </div>
      {sent ? (
        <p className="m-0 text-label">
          {handover.result?.already
            ? "The console already had this child from an earlier send; any change since must be made in the console"
            : handover.result?.made
              ? "Made in the console"
              : "Matched to a child already in the console"}
          {handover.result?.exceptions.length
            ? `. The office will check: ${handover.result.exceptions.map((r) => REASON[r] ?? r).join("; ")}.`
            : ". The family can sign in to the parent console."}
        </p>
      ) : handover?.status === "refused" ? (
        <p className="m-0 text-label">The console refused it: {handover.last_error}</p>
      ) : handover?.status === "pending" ? (
        <p className="m-0 text-label">Saved. It goes to the console within 5 minutes.</p>
      ) : (
        <p className="m-0 text-label">Admitted: send the family to the console so the office and the parents have it.</p>
      )}
      {form ? <AdmitFormFields form={form} setForm={setForm} busy={busy} error={error} onSend={send} onCancel={() => setForm(null)} /> : null}
    </section>
  );
}

function AdmitFormFields({
  form,
  setForm,
  busy,
  error,
  onSend,
  onCancel,
}: {
  form: AdmitForm;
  setForm: (f: AdmitForm) => void;
  busy: boolean;
  error: string | null;
  onSend: (f: AdmitForm) => void;
  onCancel: () => void;
}) {
  const box = (id: string, label: string, input: React.ReactNode) => (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-label font-semibold">
        {label}
      </label>
      {input}
    </div>
  );
  const child = (k: keyof AdmitForm["child"]) => (e: { target: { value: string } }) =>
    setForm({ ...form, child: { ...form.child, [k]: e.target.value } });
  const parent = (i: number, k: keyof AdmitParent) => (e: { target: { value: string } }) =>
    setForm({ ...form, parents: form.parents.map((p, j) => (j === i ? { ...p, [k]: e.target.value } : p)) });

  return (
    <form
      data-block="AdmitForm"
      noValidate
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSend(form);
      }}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        {box("admit-first", "Child's first name", <input id="admit-first" value={form.child.first} onChange={child("first")} className={field} />)}
        {box("admit-last", "Surname", <input id="admit-last" value={form.child.last} onChange={child("last")} className={field} />)}
        {box("admit-dob", "Birthday", <input id="admit-dob" type="date" value={form.child.birthday} onChange={child("birthday")} className={field} />)}
        {box(
          "admit-year",
          "Joins in",
          <select id="admit-year" value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} className={field}>
            {admitYears().map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>,
        )}
        {box(
          "admit-grade",
          "Grade",
          <select id="admit-grade" value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value as AdmitForm["grade"] })} className={field}>
            {form.grade === HIGHER ? <option value={HIGHER}>Pick the grade they join</option> : null}
            {GRADES.filter((g) => g !== HIGHER).map((g) => (
              <option key={g} value={g}>
                {g === "Daycare" ? "Daycare only" : g}
              </option>
            ))}
          </select>,
        )}
        {box(
          "admit-campus",
          NEEDS_CAMPUS.includes(form.grade) ? "Campus" : "Campus (if not the usual one)",
          <select id="admit-campus" value={form.campus} onChange={(e) => setForm({ ...form, campus: e.target.value })} className={field}>
            <option value="">{NEEDS_CAMPUS.includes(form.grade) ? "Pick one" : "Usual campus"}</option>
            {CAMPUSES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>,
        )}
        {box("admit-joins", "Joining date (optional)", <input id="admit-joins" type="date" value={form.joins_on} onChange={(e) => {
              // the date decides the school year: 4 Jan 2027 is 2026-27, never next year's
              const joins_on = e.target.value;
              const y = DAY.test(joins_on) ? yearOf(joins_on) : "";
              setForm({ ...form, joins_on, year: admitYears().includes(y) ? y : form.year });
            }} className={field} />)}
        {form.grade !== "Daycare" ? (
          <label className="flex min-h-[var(--tap)] items-center gap-2 text-label font-semibold">
            <input type="checkbox" checked={form.daycare} onChange={(e) => setForm({ ...form, daycare: e.target.checked })} />
            Also daycare
          </label>
        ) : null}
      </div>
      {form.parents.map((p, i) => (
        <fieldset key={i} className="grid gap-2 border-0 p-0 sm:grid-cols-2">
          <legend className="mb-1 text-label font-semibold">{i === 0 ? "Parent" : "Another parent"}</legend>
          {box(`admit-p${i}-first`, "First name", <input id={`admit-p${i}-first`} value={p.first} onChange={parent(i, "first")} className={field} />)}
          {box(`admit-p${i}-last`, "Surname", <input id={`admit-p${i}-last`} value={p.last} onChange={parent(i, "last")} className={field} />)}
          {box(`admit-p${i}-phone`, "Mobile", <input id={`admit-p${i}-phone`} type="tel" inputMode="tel" value={p.phone} onChange={parent(i, "phone")} className={field} />)}
          {box(`admit-p${i}-email`, "Email", <input id={`admit-p${i}-email`} type="email" value={p.email} onChange={parent(i, "email")} className={field} />)}
          {box(
            `admit-p${i}-rel`,
            "Relation",
            <select id={`admit-p${i}-rel`} value={p.relation} onChange={parent(i, "relation")} className={field}>
              <option value="">Not set</option>
              <option>Mother</option>
              <option>Father</option>
              <option>Guardian</option>
            </select>,
          )}
        </fieldset>
      ))}
      {form.parents.length < 3 ? (
        <Button
          type="button"
          variant="ghost"
          className="justify-self-start"
          onClick={() => setForm({ ...form, parents: [...form.parents, { first: "", last: form.child.last, phone: "", email: "", relation: "" }] })}
        >
          Add another parent
        </Button>
      ) : null}
      {error ? (
        <p role="alert" className="m-0 text-label text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          <Send className="size-4" aria-hidden />
          Send to console
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
