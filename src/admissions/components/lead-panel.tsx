"use client";

import { GRADES, gradeLabel, splitDaycare } from "@/admissions/lib/grades";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { openParentChat } from "@/admissions/lib/open-chat";
import {
  ArrowRight,
  Baby,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  MessageCircle,
  MoreHorizontal,
  Phone,
} from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useCan } from "@/hooks/use-can";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MEETING_KINDS, type MeetingKind } from "@/admissions/lib/meetings";
import { istDay } from "@/admissions/lib/conversation-extract";
import { useFamilyComms, type TimelineEntry } from "./family-comms";
import { ConsoleHandover } from "./console-handover";
import { Count, KeyValue, KindTile, StatusChip, Stepper, Timeline, stageColour, type Tone } from "./parts";
import {
  Composer,
  ConversationBody,
  KINDS,
  proposals,
  Suggestions,
  useConversations,
  type Conversation,
} from "./lead-conversations";

type Label = { label: string } | null;
type Choice = { id: string; label: string };
interface LeadDetail {
  lead: {
    id: string;
    contact_id: string;
    child_name: string | null;
    child_dob: string | null;
    grade: string | null;
    daycare?: boolean;
    area: string | null;
    campus_id: string | null;
    source_id: string | null;
    exit: "lost" | "dormant" | null;
    admitted_at: string | null;
    created_at: string;
    days_in_stage: number | null;
    campus: Label;
    source: Label;
    lost_reason: Label;
    deal: {
      stage_id: string;
      notes: string | null;
      conversation_id: string | null;
      contact: { name: string | null; phone: string; email: string | null; email2?: string | null } | null;
    };
  };
  stages: { id: string; name: string; position: number }[];
  history: { id: string; stage_id: string; entered_at: string; moved_by_name: string | null }[];
  activity: {
    id: string;
    kind: "follow_up_send" | "call_task";
    due_at: string;
    done_at: string | null;
    outcome: string | null;
    notes: string | null;
    by_name: string | null;
  }[];
  visit: { starts_at: string; status: string; kind: MeetingKind; meeting_url: string | null } | null;
  lostReasons: Choice[];
  campuses: Choice[];
  sources: Choice[];
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const fullDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function age(dob: string): string {
  const b = new Date(dob);
  const now = new Date();
  let months = (now.getFullYear() - b.getFullYear()) * 12 + now.getMonth() - b.getMonth();
  if (now.getDate() < b.getDate()) months -= 1;
  return `${Math.floor(months / 12)} y ${months % 12} m`;
}

const field =
  "min-h-11 w-full rounded-[var(--radius-control)] border border-input bg-background px-2 text-label text-foreground";
const action =
  "inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-control)] border border-input bg-background px-3 text-label font-semibold hover:bg-muted";

/** "Move to Lost": a lost reason is required; without one the form shows why and sends nothing (G3.3). */
export function LostForm({
  reasons,
  busy,
  onSubmit,
  onCancel,
}: {
  reasons: readonly { id: string; label: string }[];
  busy?: boolean;
  onSubmit: (reasonId: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  return (
    <form
      data-block="LostForm"
      noValidate
      className="grid gap-2 rounded-[var(--radius-card)] border border-border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!reason) return setMissing(true);
        onSubmit(reason);
      }}
    >
      <label htmlFor="lost-reason" className="text-label font-semibold">
        Why was this lead lost? (required)
      </label>
      <select
        id="lost-reason"
        name="lost_reason_id"
        required
        aria-invalid={missing || undefined}
        aria-describedby={missing ? "lost-reason-error" : undefined}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value);
          setMissing(false);
        }}
        className={field}
      >
        <option value="">Choose a reason</option>
        {reasons.map((r) => (
          <option key={r.id} value={r.id}>
            {r.label}
          </option>
        ))}
      </select>
      {missing ? (
        <p id="lost-reason-error" role="alert" className="m-0 text-label text-destructive">
          Pick a reason to close this lead as Lost.
        </p>
      ) : null}
      {reasons.length === 0 ? (
        <p className="m-0 text-caption text-muted-foreground">No lost reasons yet: an admin adds them in Settings.</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          Close as Lost
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Edit mode: the child's and parent's details. Only what changed is sent; the server checks it all again. */
export function EditForm({
  data,
  busy,
  onSubmit,
  onCancel,
}: {
  data: LeadDetail;
  busy?: boolean;
  onSubmit: (fields: Record<string, string>) => void;
  onCancel: () => void;
}) {
  const { lead } = data;
  const initial: Record<string, string> = {
    child_name: lead.child_name ?? "",
    child_dob: lead.child_dob ?? "",
    grade: splitDaycare(lead.grade).grade ?? "",
    daycare: lead.daycare || splitDaycare(lead.grade).daycare ? "yes" : "no",
    campus_id: lead.campus_id ?? "",
    area: lead.area ?? "",
    source_id: lead.source_id ?? "",
    notes: lead.deal.notes ?? "",
    parent_name: lead.deal.contact?.name ?? "",
    phone: lead.deal.contact?.phone ?? "",
    email: lead.deal.contact?.email ?? "",
    email2: lead.deal.contact?.email2 ?? "",
  };
  const [values, setValues] = useState(initial);
  const set = (k: string) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [k]: e.target.value }));
  // a setting switched off in Settings still shows as the lead's current choice
  const withCurrent = (list: Choice[], id: string | null, current: Label) =>
    id && !list.some((c) => c.id === id) ? [...list, { id, label: current?.label ?? "Current" }] : list;

  const text = (k: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="grid gap-1">
      <label htmlFor={`edit-${k}`} className="text-label font-semibold">
        {label}
      </label>
      <input id={`edit-${k}`} value={values[k]} onChange={set(k)} className={field} {...props} />
    </div>
  );
  const pick = (k: string, label: string, list: Choice[]) => (
    <div className="grid gap-1">
      <label htmlFor={`edit-${k}`} className="text-label font-semibold">
        {label}
      </label>
      <select id={`edit-${k}`} value={values[k]} onChange={set(k)} className={field}>
        <option value="">Not set</option>
        {list.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <form
      data-block="EditForm"
      noValidate
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(Object.fromEntries(Object.entries(values).filter(([k, v]) => v !== initial[k])));
      }}
    >
      <Section title="Child">
        {text("child_name", "Name", { maxLength: 80 })}
        {text("child_dob", "Date of birth", { type: "date" })}
        {pick("grade", "Grade", GRADES.map((g) => ({ id: g, label: g })))}
        <label className="flex min-h-[var(--tap)] items-center gap-2 text-label font-semibold">
          <input type="checkbox" checked={values.daycare === "yes"} onChange={(e) => setValues((v) => ({ ...v, daycare: e.target.checked ? "yes" : "no" }))} />
          Also wants daycare
        </label>
        {pick("campus_id", "Campus", withCurrent(data.campuses, lead.campus_id, lead.campus))}
      </Section>
      <Section title="Parent">
        {text("parent_name", "Name", { maxLength: 80, autoComplete: "name" })}
        {text("phone", "Phone", { type: "tel", inputMode: "tel", required: true })}
        {text("email", "Email", { type: "email", inputMode: "email", maxLength: 254 })}
        {text("email2", "Second parent's email", { type: "email", inputMode: "email", maxLength: 254 })}
        {text("area", "Area", { maxLength: 120 })}
        {pick("source_id", "Source", withCurrent(data.sources, lead.source_id, lead.source))}
      </Section>
      <div className="grid gap-1">
        <label htmlFor="edit-notes" className="text-label font-semibold">
          Notes
        </label>
        <textarea id="edit-notes" value={values.notes} onChange={set("notes")} className={`${field} py-2`} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          Save details
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-2">
      <h3 className="m-0 text-title-small font-semibold">{title}</h3>
      {children}
    </section>
  );
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** One feed, newest first: conversations, calls logged, tasks done, stage moves, WhatsApp follow-ups sent, meetings. */
function timeline(
  data: LeadDetail,
  list: Conversation[],
  retry: (id: string) => void,
  comms: TimelineEntry[] = [],
): TimelineEntry[] {
  const stageName = (id: string) => data.stages.find((s) => s.id === id)?.name ?? "a stage";
  const entries: TimelineEntry[] = [
    ...comms,
    ...list.map((c) => {
      const k = KINDS.find((x) => x.value === c.kind) ?? KINDS[3];
      return {
        key: `c-${c.id}`,
        at: c.happened_at,
        kind: "note" as const,
        icon: k.icon,
        title: k.label,
        line: [c.by_name, c.duration_s ? `${Math.floor(c.duration_s / 60)} min` : null].filter(Boolean).join(" · ") || undefined,
        when: when(c.happened_at),
        body: <ConversationBody c={c} onRetry={() => retry(c.id)} />,
      };
    }),
    ...data.activity
      .filter((a) => a.done_at)
      .map((a) => ({
        key: `a-${a.id}`,
        at: a.done_at!,
        kind: "note" as const,
        icon: a.kind === "follow_up_send" ? MessageCircle : a.outcome === "Done" ? CheckSquare : Phone,
        title:
          a.kind === "follow_up_send"
            ? "WhatsApp follow-up sent"
            : a.outcome === "Done"
              ? "Task done"
              : `Call · ${a.outcome ?? "Called"}`,
        line: a.kind === "follow_up_send" ? undefined : [a.by_name, a.notes].filter(Boolean).join(" · ") || undefined,
        when: when(a.done_at!),
      })),
    ...data.history.map((h) => ({
      key: `h-${h.id}`,
      at: h.entered_at,
      kind: "child" as const,
      icon: ArrowRight,
      title: `Moved to ${stageName(h.stage_id)}`,
      line: h.moved_by_name ? `by ${h.moved_by_name}` : undefined,
      when: when(h.entered_at),
    })),
  ];
  // a meeting that has happened (or didn't) is history; a booked one is in Next up
  if (data.visit && data.visit.status !== "booked") {
    entries.push({
      key: "visit",
      at: data.visit.starts_at,
      kind: "period",
      icon: CalendarDays,
      title: `${MEETING_KINDS[data.visit.kind] ?? "Campus visit"} · ${VISIT_STATUS[data.visit.status] ?? data.visit.status}`,
      when: when(data.visit.starts_at),
    });
  }
  return entries.sort((a, b) => b.at.localeCompare(a.at));
}

const VISIT_STATUS: Record<string, string> = {
  booked: "Booked",
  visited: "Visited",
  no_show: "No-show",
  rescheduled: "Rescheduled",
  cancelled: "Cancelled",
};

/** S-lead: the lead's right-side panel (a full-height sheet on a phone), one page (ADR 0044). */
export function LeadPanel({
  leadId,
  onOpenChange,
  onChanged,
}: {
  leadId: string | null;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  return (
    <Sheet open={!!leadId} onOpenChange={onOpenChange}>
      <SheetContent side="right" data-block="DetailPanel" className="w-full gap-0 overflow-y-auto p-0 data-[side=right]:sm:max-w-2xl">
        {/* keyed: a new lead starts fresh, with no stale data or open forms */}
        {leadId ? <LeadPage key={leadId} leadId={leadId} onOpenChange={onOpenChange} onChanged={onChanged} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function LeadPage({
  leadId,
  onOpenChange,
  onChanged,
}: {
  leadId: string;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  const [data, setData] = useState<LeadDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [askLost, setAskLost] = useState(false);
  const [editing, setEditing] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const router = useRouter();
  const canEdit = useCan("send-messages"); // agent and up
  const canDelete = useCan("edit-settings"); // admin and up (ADR 0038)
  const conversations = useConversations(leadId);
  const contactId = data?.lead.contact_id;
  // ADR 0054: the family's WhatsApp and email on the same timeline
  const comms = useFamilyComms(contactId, data?.lead.deal.contact?.name?.trim() || "Parent");
  const [show, setShow] = useState<"all" | "whatsapp" | "email" | "other">("all");
  // The parent's own chat, opened or made now (nothing is sent), not the Inbox list.
  const openChat = useCallback(async () => {
    if (!contactId) return;
    setOpening(true);
    const r = await openParentChat(contactId);
    setOpening(false);
    if ("error" in r) toast.error(r.error);
    else router.push(`/inbox?c=${r.conversationId}`);
  }, [contactId, router]);

  const load = useCallback(async () => {
    setFailed(false);
    const res = await fetch(`/api/admissions/leads/${leadId}`);
    if (!res.ok) return setFailed(true);
    setData(await res.json());
  }, [leadId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first fetch on open; state is set after it resolves
    load();
  }, [load]);

  const refresh = () => {
    load();
    conversations.load();
    onChanged();
  };

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    const res = await fetch(`/api/admissions/leads/${leadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (!res.ok) {
      toast.error((await res.json().catch(() => null))?.error ?? "Couldn't save");
      return;
    }
    setAskLost(false);
    setEditing(false);
    onChanged();
    load();
  }

  async function remove() {
    setBusy(true);
    const res = await fetch(`/api/admissions/leads/${leadId}`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) {
      toast.error((await res.json().catch(() => null))?.error ?? "Couldn't delete this lead");
      return;
    }
    setAskDelete(false);
    toast.success("Lead deleted");
    onOpenChange(false);
    onChanged();
  }

  async function tick(taskId: string) {
    setBusy(true);
    const res = await fetch(`/api/admissions/leads/${leadId}/calls`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ task_id: taskId }),
    });
    setBusy(false);
    if (!res.ok) toast.error((await res.json().catch(() => null))?.error ?? "Couldn't mark it done");
    load();
    onChanged();
  }

  async function retry(id: string) {
    const res = await fetch(`/api/admissions/leads/${leadId}/conversations/${id}/retry`, { method: "POST" });
    if (!res.ok) return toast.error((await res.json().catch(() => null))?.error ?? "Couldn't retry");
    conversations.load();
  }

  if (!data) {
    return (
      <div className="grid gap-3 p-4">
        <SheetTitle className="sr-only">Lead</SheetTitle>
        {failed ? (
          <p className="flex flex-wrap items-center gap-2">
            <StatusChip tone="late">Couldn&apos;t load this lead</StatusChip>
            <Button variant="link" onClick={load}>
              Try again
            </Button>
          </p>
        ) : (
          <>
            <span className="block h-4 animate-pulse rounded-[var(--radius-small)] bg-muted" />
            <span className="block h-4 animate-pulse rounded-[var(--radius-small)] bg-muted" />
          </>
        )}
      </div>
    );
  }

  const { lead } = data;
  const contact = lead.deal.contact;
  const stageIndex = data.stages.findIndex((s) => s.id === lead.deal.stage_id);
  const stage = data.stages[stageIndex];
  const open = !lead.exit && !lead.admitted_at;
  const state = lead.exit === "lost" ? "Lost" : lead.exit === "dormant" ? "Dormant" : stage?.name;
  const tasks = data.activity
    .filter((a) => a.kind === "call_task" && !a.done_at)
    .sort((a, b) => a.due_at.localeCompare(b.due_at));
  const booked = data.visit?.status === "booked" ? data.visit : null;
  const list = conversations.list ?? [];
  const reading = list.filter((c) => ["pending", "transcribing", "analysing"].includes(c.status) && !c.error);
  const toReview = list.filter((c) => {
    if (c.status !== "done" || c.actions_reviewed_at) return false;
    const p = proposals(c);
    return !!p.meeting || p.tasks.length > 0 || !!p.stage;
  });
  const today = istDay(new Date());

  return (
    <div className="grid content-start gap-4 p-4">
      <header className="grid gap-2 pr-8">
        <div className="flex items-start gap-2">
          <KindTile kind="child" icon={Baby} />
          <div className="grid min-w-0 gap-0.5">
            <span className="flex items-center gap-1.5 text-eyebrow font-semibold uppercase text-muted-foreground">
              {stage && !lead.exit ? (
                <span aria-hidden className="size-2 rounded-full" style={{ background: stageColour(stageIndex) }} />
              ) : null}
              {state}
              {open && lead.days_in_stage != null ? ` · ${lead.days_in_stage} days` : ""}
            </span>
            <SheetTitle className="text-title-section">{lead.child_name ?? "Child not given yet"}</SheetTitle>
            <SheetDescription className="text-caption">
              {[gradeLabel(lead.grade), lead.daycare ? "+ Daycare" : null, lead.campus?.label, lead.source?.label, contact?.name ? `Parent: ${contact.name}` : null]
                .filter(Boolean)
                .join(" · ")}
              {contact ? (
                <>
                  {" · "}
                  <a href={`tel:${contact.phone}`} className="text-[var(--link)]">
                    {contact.phone}
                  </a>
                </>
              ) : null}
            </SheetDescription>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {open && canEdit ? (
            <DropdownMenu>
              <DropdownMenuTrigger disabled={busy} className={action}>
                Move to… <ChevronDown className="size-4" aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {data.stages
                  .filter((s) => s.id !== stage?.id)
                  .map((s) => (
                    <DropdownMenuItem key={s.id} onClick={() => patch({ stage_id: s.id })}>
                      {s.name}
                    </DropdownMenuItem>
                  ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setAskLost(true)}>Lost…</DropdownMenuItem>
                <DropdownMenuItem onClick={() => patch({ exit: "dormant" })}>Dormant</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          <button type="button" onClick={openChat} disabled={opening} className={action}>
            <MessageCircle className="size-4" aria-hidden />
            WhatsApp
          </button>
          {canEdit || canDelete ? (
            <DropdownMenu>
              <DropdownMenuTrigger disabled={busy} aria-label="More actions" className={`ml-auto ${action} px-2`}>
                <MoreHorizontal className="size-4" aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {canEdit ? (
                  <DropdownMenuItem
                    onClick={() => {
                      setDetailsOpen(true);
                      setEditing(true);
                    }}
                  >
                    Edit details
                  </DropdownMenuItem>
                ) : null}
                {canEdit && canDelete ? <DropdownMenuSeparator /> : null}
                {canDelete ? (
                  <DropdownMenuItem variant="destructive" onClick={() => setAskDelete(true)}>
                    Delete lead…
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </header>

      {askDelete ? (
        // inline, like the Lost form: a dialog over the side sheet stacks under it
        <div
          role="alertdialog"
          aria-labelledby="delete-lead-title"
          aria-describedby="delete-lead-words"
          className="grid gap-2 rounded-[var(--radius-card)] border border-destructive p-3"
        >
          <b id="delete-lead-title" className="text-label">
            Delete this lead?
          </b>
          <p id="delete-lead-words" className="m-0 text-label">
            This permanently removes {lead.child_name ?? "this child"}&apos;s lead, its calls, conversations, follow-ups
            and stage history. It cannot be undone. The parent and their WhatsApp chat stay. To close a real lead, move it
            to Lost or Dormant instead.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" disabled={busy} onClick={remove}>
              Delete lead
            </Button>
            <Button variant="ghost" onClick={() => setAskDelete(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {askLost ? (
        <LostForm
          reasons={data.lostReasons}
          busy={busy}
          onSubmit={(id) => patch({ exit: "lost", lost_reason_id: id })}
          onCancel={() => setAskLost(false)}
        />
      ) : null}

      {lead.admitted_at ? <ConsoleHandover leadId={leadId} lead={{ ...lead, daycare: !!lead.daycare }} canEdit={canEdit} /> : null}

      <Stepper
        label="Stages"
        steps={data.stages.map((s, i) => ({
          words: s.name,
          colour: stageColour(i),
          tone: (lead.exit
            ? "quiet"
            : i < stageIndex || (i === stageIndex && lead.admitted_at)
              ? "ok"
              : i === stageIndex
                ? "wait"
                : "quiet") as Tone,
        }))}
      />
      {lead.exit === "lost" ? (
        <p className="m-0 text-label">
          <StatusChip tone="quiet">Lost</StatusChip> {lead.lost_reason?.label}
        </p>
      ) : null}

      <Section title="Next up">
        {booked || tasks.length ? (
          <ul className="m-0 grid list-none gap-2 p-0 text-label">
            {booked ? (
              <li className="flex flex-wrap items-center gap-2">
                <CalendarDays className="size-4 text-muted-foreground" aria-hidden />
                <b>{when(booked.starts_at)}</b>
                <span>· {MEETING_KINDS[booked.kind] ?? "Campus visit"}</span>
                {booked.meeting_url ? (
                  <a href={booked.meeting_url} target="_blank" rel="noopener noreferrer" className="text-[var(--link)]">
                    Join link
                  </a>
                ) : null}
              </li>
            ) : null}
            {tasks.map((t) => {
              const late = istDay(t.due_at) < today;
              return (
                <li key={t.id} className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    aria-label={`Mark done: ${t.notes ?? "Call"}`}
                    disabled={busy || !canEdit}
                    onChange={() => tick(t.id)}
                    className="mt-1 size-4"
                  />
                  <span className="min-w-0 flex-1">{t.notes ?? "Call the family"}</span>
                  <StatusChip tone={late ? "late" : istDay(t.due_at) === today ? "wait" : "quiet"}>
                    {late ? "Overdue · " : ""}
                    {day(t.due_at)}
                  </StatusChip>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="m-0 text-caption text-muted-foreground">Nothing booked and no tasks open.</p>
        )}
      </Section>

      {canEdit ? (
        <Composer
          leadId={leadId}
          campuses={data.campuses}
          campusId={lead.campus_id}
          analysis={conversations.setUp.analysis}
          onSaved={refresh}
        />
      ) : null}
      {!conversations.setUp.transcription || !conversations.setUp.analysis ? (
        <p className="m-0 text-caption text-muted-foreground">
          {!conversations.setUp.transcription ? "Transcription not set up: recordings are saved and wait. " : ""}
          {!conversations.setUp.analysis ? "Analysis not set up: summaries and suggestions wait." : ""}
        </p>
      ) : null}

      {reading.map((c) => (
        <p key={c.id} className="m-0 flex items-center gap-2 text-label">
          <StatusChip tone="wait">Reading the {KINDS.find((k) => k.value === c.kind)?.chip.toLowerCase() ?? "note"}…</StatusChip>
          <span className="text-caption text-muted-foreground">Suggestions appear here when it&apos;s done.</span>
        </p>
      ))}
      {canEdit
        ? toReview.map((c) => (
            <Suggestions
              key={c.id}
              leadId={leadId}
              c={c}
              stages={data.stages}
              currentStageId={open ? lead.deal.stage_id : null}
              campusId={lead.campus_id}
              bookedDay={booked ? istDay(booked.starts_at) : null}
              onDone={refresh}
            />
          ))
        : null}

      <Section title="Timeline">
        {conversations.list === null ? (
          <span className="block h-4 animate-pulse rounded-[var(--radius-small)] bg-muted" />
        ) : (
          (() => {
            const all = timeline(data, list, retry, comms ?? []);
            const count = (c: typeof show) => (c === "all" ? all.length : all.filter((e) => (e.channel ?? "other") === c).length);
            const label = { all: "All", whatsapp: "WhatsApp", email: "Email", other: "Calls, meetings, steps" } as const;
            return (
              <>
                <nav className="b-seg" aria-label="Show on the timeline">
                  {(["all", "whatsapp", "email", "other"] as const).map((c) => (
                    <button key={c} type="button" aria-pressed={show === c} onClick={() => setShow(c)}>
                      {label[c]} <Count n={count(c)} />
                    </button>
                  ))}
                </nav>
                <Timeline entries={show === "all" ? all : all.filter((e) => (e.channel ?? "other") === show)} />
              </>
            );
          })()
        )}
      </Section>

      <details
        open={detailsOpen}
        onToggle={(e) => setDetailsOpen((e.target as HTMLDetailsElement).open)}
        className="rounded-[var(--radius-card)] border border-border p-3"
      >
        <summary className="cursor-pointer text-title-small font-semibold">Child and parent details</summary>
        <div className="mt-3 grid gap-4">
          {editing ? (
            <EditForm
              data={data}
              busy={busy}
              onSubmit={(fields) => (Object.keys(fields).length ? patch({ fields }) : setEditing(false))}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <>
              <Section title="Child">
                <KeyValue
                  rows={[
                    { label: "Name", value: lead.child_name },
                    {
                      label: "Date of birth",
                      value: lead.child_dob ? `${fullDay(lead.child_dob)} · ${age(lead.child_dob)}` : null,
                    },
                    { label: "Grade", value: gradeLabel(lead.grade) },
                    { label: "Daycare", value: lead.daycare ? "Yes" : "No" },
                    { label: "Campus", value: lead.campus?.label },
                  ]}
                />
              </Section>
              <Section title="Parent">
                <KeyValue
                  rows={[
                    { label: "Name", value: contact?.name },
                    {
                      label: "Phone",
                      value: contact ? (
                        <a href={`tel:${contact.phone}`} className="text-[var(--link)]">
                          {contact.phone}
                        </a>
                      ) : null,
                    },
                    {
                      label: "Email",
                      value: contact?.email ? (
                        <a href={`mailto:${contact.email}`} className="break-all text-[var(--link)]">
                          {contact.email}
                        </a>
                      ) : null,
                    },
                    {
                      label: "Second parent's email",
                      value: contact?.email2 ? (
                        <a href={`mailto:${contact.email2}`} className="break-all text-[var(--link)]">
                          {contact.email2}
                        </a>
                      ) : null,
                    },
                    { label: "Area", value: lead.area },
                    { label: "Source", value: lead.source?.label },
                    { label: "First contact", value: fullDay(lead.created_at) },
                  ]}
                />
              </Section>
              {lead.deal.notes ? (
                <Section title="Notes">
                  <p className="m-0 whitespace-pre-wrap text-label">{lead.deal.notes}</p>
                </Section>
              ) : null}
            </>
          )}
        </div>
      </details>
    </div>
  );
}
