"use client";

// A chat with no lead (ADR 0061): a bar under the thread's header with what we know and "Make this a lead", which opens
// a short form filled in from the ad form and the WhatsApp answers. Saved through /api/admissions/chat/lead.
import { useState, type FormEvent, type ReactNode } from "react";
import { Megaphone, Plus } from "lucide-react";
import { toast } from "sonner";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";
import { canSendMessages } from "@/lib/auth/roles";
import { GRADES } from "@/admissions/lib/grades";
import { plainAnswer } from "@/admissions/lib/ad-enquiry";
import { shortWhen } from "@/admissions/lib/short-when";
import type { Conversation } from "@/types";

interface Known {
  parent: string;
  child: string;
  dob: string;
  grade: string;
  source: string;
  sources: { key: string; label: string }[];
}

const field =
  "min-h-[var(--tap)] w-full rounded-[var(--radius-control)] border border-[var(--line-control)] bg-[var(--ground)] px-[var(--space-2)] text-body";

/** The answers without their questions or the name (the questions are in the family's notes, and on hover). */
const said = (answers = "") =>
  answers
    .split("; ")
    .filter((a) => a && !/^[^:]*\bname\b[^:]*:/.test(a))
    .map((a) => plainAnswer(a.replace(/^[^:]*: /, "")));

export function NoLeadBar({ conversation, onMade }: { conversation: Conversation; onMade: () => void }) {
  const { accountRole } = useAuth();
  const [known, setKnown] = useState<Known | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ad = conversation.ad_enquiry;

  const open = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admissions/chat/lead?conversation_id=${conversation.id}`);
      const b = await res.json();
      if (!res.ok) throw new Error(b.error);
      setKnown(b as Known);
    } catch {
      toast.error("Couldn't open the form. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!known || busy) return;
    const { parent, child, dob, grade, source } = known;
    if (!parent.trim()) return setError("Enter the parent's name.");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admissions/chat/lead", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ conversation_id: conversation.id, parent, child, dob, grade, source }),
      });
      const b = (await res.json().catch(() => ({}))) as { created?: boolean; error?: string };
      if (!res.ok) return setError(b.error ?? "Couldn't save. Nothing was lost.");
      setKnown(null);
      toast.success(b.created ? "Lead made. It is in Enquiry on the pipeline." : "This family already has a lead.");
      onMade();
    } catch {
      setError("Couldn't save. Nothing was lost.");
    } finally {
      setBusy(false);
    }
  };

  const set = (k: keyof Known) => (e: { target: { value: string } }) => setKnown((v) => v && { ...v, [k]: e.target.value });
  const row = (k: string, label: string, control: ReactNode) => (
    <div className="grid gap-1">
      <label htmlFor={`lead-${k}`} className="text-label font-semibold">
        {label}
      </label>
      {control}
    </div>
  );

  return (
    <div
      data-block="NoLeadBar"
      className="flex flex-wrap items-center gap-x-[var(--space-2)] gap-y-[var(--space-1)] border-b border-[var(--line)] bg-[var(--state-wait-bg)] px-[var(--space-3)] py-[var(--space-1)] text-meta"
    >
      <b className="shrink-0 font-semibold text-[var(--state-wait)]">No lead yet</b>
      {accountRole && canSendMessages(accountRole) ? (
        <button type="button" className="b-act ml-auto shrink-0" data-action="make" disabled={busy} onClick={open}>
          <span className="b-act-i">
            <Plus data-icon aria-hidden />
          </span>
          Make this a lead
        </button>
      ) : null}
      {ad ? (
        <p className="m-0 basis-full break-words text-[var(--ink)]" title={ad.answers}>
          <Megaphone aria-hidden className="mr-1 inline size-3.5 text-[var(--action)]" />
          {[`Instagram ad, ${shortWhen(ad.at)}`, ...said(ad.answers)].join(" · ")}
        </p>
      ) : null}

      <Dialog open={known !== null} onOpenChange={(o) => !o && setKnown(null)}>
        <DialogContent className="gap-[var(--space-3)]">
          <DialogTitle>Make this a lead</DialogTitle>
          <DialogDescription>Check what we know and add what they told you. Only the parent&apos;s name is needed.</DialogDescription>
          {known ? (
            <form onSubmit={save} noValidate className="grid gap-[var(--space-2)]">
              {row("parent", "Parent's name", <input id="lead-parent" value={known.parent} onChange={set("parent")} maxLength={80} className={field} />)}
              {row("child", "Child's name", <input id="lead-child" value={known.child} onChange={set("child")} maxLength={80} className={field} />)}
              <div className="grid gap-[var(--space-2)] sm:grid-cols-2">
                {row("dob", "Date of birth", <input id="lead-dob" type="date" value={known.dob} onChange={set("dob")} className={field} />)}
                {row(
                  "grade",
                  "Grade",
                  <select id="lead-grade" value={known.grade} onChange={set("grade")} className={field}>
                    <option value="">Not set</option>
                    {GRADES.map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>,
                )}
              </div>
              {row(
                "source",
                "How did they reach us?",
                <select id="lead-source" value={known.source} onChange={set("source")} className={field}>
                  <option value="">Not set</option>
                  {known.sources.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>,
              )}
              {error ? (
                <p role="alert" className="m-0 text-meta font-semibold text-[var(--state-late)]">
                  {error}
                </p>
              ) : null}
              <button type="submit" className="b-act b-act-primary justify-self-start" data-action="make" disabled={busy}>
                <span className="b-act-i">
                  <Plus data-icon aria-hidden />
                </span>
                {busy ? "Saving…" : "Make lead"}
              </button>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
