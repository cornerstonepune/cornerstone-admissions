"use client";

// The lead panel's conversation pieces (ADR 0039, 0044): the one place to log what happened (a call, visit, meeting or
// note — recorded here, uploaded or typed), the box that asks staff to approve what Claude suggested from it, and a
// conversation's sections for the timeline. Audio goes straight from the browser to the private bucket; the server
// transcribes (Sarvam) and analyses (Claude) it.
import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Phone, PhoneMissed, School, Square, StickyNote, Upload, Users, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { AUDIO_BUCKET, AUDIO_MAX_BYTES, audioMime } from "@/admissions/lib/audio";
import { CONCERN_LABELS, istDay, type ConcernTag, type FollowUp } from "@/admissions/lib/conversation-extract";
import { MEETING_KINDS, meetingLine, type MeetingKind } from "@/admissions/lib/meetings";
import { followUpStartsAt, MAX_TASKS, TASK_TEXT_MAX, tomorrowDay } from "@/admissions/lib/actions";
import { StatusChip, type Tone } from "./parts";

type Kind = "call" | "visit" | "meeting" | "note";
type Choice = { id: string; label: string };
export interface Conversation {
  id: string;
  kind: Kind;
  happened_at: string;
  by_name: string | null;
  has_audio: boolean;
  audio_url: string | null;
  audio_deleted_at: string | null;
  duration_s: number | null;
  typed_note: string | null;
  status: "pending" | "transcribing" | "analysing" | "done" | "failed";
  error: string | null;
  transcript_en: string | null;
  summary: string | null;
  concerns: { tag: ConcernTag; detail: string }[];
  questions: string[];
  action_points: { text: string; owner: "school" | "parent" | null; due: string | null }[];
  interest: "hot" | "warm" | "cold" | null;
  suggested_stage: string | null;
  follow_up: FollowUp | null;
  actions_reviewed_at: string | null;
}

export const KINDS: { value: Kind; label: string; chip: string; icon: LucideIcon }[] = [
  { value: "call", label: "Phone call", chip: "Call", icon: Phone },
  { value: "visit", label: "Campus visit", chip: "Visit", icon: School },
  { value: "meeting", label: "Meeting", chip: "Meeting", icon: Users },
  { value: "note", label: "Note", chip: "Note", icon: StickyNote },
];

// Each concern keeps its colour everywhere, with its words beside it (never colour alone).
const CONCERN_TONE: Record<ConcernTag, string> = {
  fees: "text-[var(--subject-numeracy)] bg-[var(--subject-numeracy-bg)]",
  distance_transport: "text-[var(--subject-movement)] bg-[var(--subject-movement-bg)]",
  curriculum_board: "text-[var(--subject-language)] bg-[var(--subject-language-bg)]",
  teachers_quality: "text-[var(--subject-life)] bg-[var(--subject-life-bg)]",
  safety: "text-[var(--state-late)] bg-[var(--state-late-bg)]",
  facilities: "text-[var(--subject-world)] bg-[var(--subject-world-bg)]",
  timings: "text-[var(--subject-music)] bg-[var(--subject-music-bg)]",
  age_grade_eligibility: "text-[var(--kind-child)] bg-[var(--kind-child-bg)]",
  admission_process: "text-[var(--kind-period)] bg-[var(--kind-period-bg)]",
  comparing_schools: "text-[var(--subject-arts)] bg-[var(--subject-arts-bg)]",
  other: "text-[var(--state-quiet)] bg-[var(--state-quiet-bg)]",
};
const INTEREST: Record<"hot" | "warm" | "cold", Tone> = { hot: "ok", warm: "wait", cold: "quiet" };
const OPEN = ["pending", "transcribing", "analysing"];

const field =
  "min-h-11 w-full rounded-[var(--radius-control)] border border-input bg-background px-2 text-label text-foreground";
const chip = (on: boolean) =>
  `inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-label font-semibold ${
    on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background hover:bg-muted"
  }`;
const mins = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
// datetime-local wants local time without a zone.
const localNow = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

function durationOf(blob: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const a = new Audio();
    a.preload = "metadata";
    a.onloadedmetadata = () => {
      URL.revokeObjectURL(a.src);
      resolve(Number.isFinite(a.duration) ? a.duration : null);
    };
    a.onerror = () => resolve(null);
    a.src = URL.createObjectURL(blob);
  });
}

/** The lead's conversations, looked at again every 15 seconds while one is being processed. */
export function useConversations(leadId: string) {
  const [list, setList] = useState<Conversation[] | null>(null);
  const [setUp, setSetUp] = useState({ transcription: true, analysis: true });

  // Each load also asks the server to check anything still processing ("check now").
  const load = useCallback(async () => {
    const res = await fetch(`/api/admissions/leads/${leadId}/conversations`);
    if (!res.ok) return toast.error("Couldn't load the conversations");
    const body = await res.json();
    setList(body.conversations);
    setSetUp(body.setUp);
  }, [leadId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first fetch on open; state is set after it resolves
    load();
  }, [load]);

  // A row waiting for a missing key isn't being worked on: no point polling for it.
  const working = list?.some((c) => OPEN.includes(c.status) && !c.error);
  useEffect(() => {
    if (!working) return;
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [working, load]);

  return { list, setUp, load };
}

function ConcernTags({ concerns }: { concerns: Conversation["concerns"] }) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
      {concerns.map((c, i) => (
        <li
          key={`${c.tag}-${i}`}
          title={c.detail}
          className={`rounded-full px-2 py-0.5 text-caption font-semibold ${CONCERN_TONE[c.tag] ?? CONCERN_TONE.other}`}
        >
          {CONCERN_LABELS[c.tag] ?? "Other"}
          <span className="font-normal"> · {c.detail}</span>
        </li>
      ))}
    </ul>
  );
}

function StatusLine({ c, onRetry }: { c: Conversation; onRetry: () => void }) {
  if (c.status === "failed") {
    return (
      <p className="m-0 flex flex-wrap items-center gap-2 text-label">
        <StatusChip tone="late">Failed</StatusChip>
        <span className="text-muted-foreground">{c.error}</span>
        <Button type="button" variant="link" onClick={onRetry}>
          Retry
        </Button>
      </p>
    );
  }
  if (c.status === "done") return c.error ? <StatusChip tone="quiet">{c.error}</StatusChip> : null;
  // A missing key leaves the row waiting with that reason; anything else is work in progress.
  return <StatusChip tone={c.error ? "quiet" : "wait"}>{c.error ?? "Reading the call…"}</StatusChip>;
}

/** A conversation in the timeline: its state, recording, summary, concerns, questions, next steps and transcript. */
export function ConversationBody({ c, onRetry }: { c: Conversation; onRetry: () => void }) {
  return (
    <>
      <StatusLine c={c} onRetry={onRetry} />
      {c.interest ? (
        <span>
          <StatusChip tone={INTEREST[c.interest]}>{c.interest[0].toUpperCase() + c.interest.slice(1)}</StatusChip>
        </span>
      ) : null}
      {c.summary ? <p className="m-0 text-label">{c.summary}</p> : null}
      {c.concerns.length ? <ConcernTags concerns={c.concerns} /> : null}
      {c.questions.length ? (
        <div className="grid gap-1">
          <span className="text-caption font-semibold text-muted-foreground">They asked</span>
          <ul className="m-0 grid gap-1 pl-4 text-label">
            {c.questions.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {c.action_points.length ? (
        <div className="grid gap-1">
          <span className="text-caption font-semibold text-muted-foreground">Next steps said</span>
          <ul className="m-0 grid gap-1 pl-4 text-label">
            {c.action_points.map((p, i) => {
              const meta = [p.owner === "school" ? "us" : p.owner, p.due].filter(Boolean).join(" · ");
              return (
                <li key={i}>
                  {p.text}
                  {meta ? <span className="text-muted-foreground"> · {meta}</span> : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {c.typed_note ? <p className="m-0 whitespace-pre-wrap text-label text-muted-foreground">{c.typed_note}</p> : null}
      {c.audio_url ? <audio controls preload="none" src={c.audio_url} className="w-full" /> : null}
      {!c.has_audio && c.audio_deleted_at ? (
        <p className="m-0 text-caption text-muted-foreground">Recording removed after 12 months; the text stays.</p>
      ) : null}
      {c.transcript_en ? (
        <details className="text-label">
          <summary className="cursor-pointer text-[var(--link)]">Show transcript</summary>
          <p className="m-0 mt-1 whitespace-pre-wrap">{c.transcript_en}</p>
        </details>
      ) : null}
    </>
  );
}

/** "Log what happened": the one place to log. "Didn't pick up" logs the call outcome at once (no AI). */
export function Composer({
  leadId,
  campuses,
  campusId,
  analysis,
  onSaved,
}: {
  leadId: string;
  campuses: Choice[];
  campusId: string | null;
  analysis: boolean;
  onSaved: () => void;
}) {
  const [kind, setKind] = useState<Kind>("call");
  const [at, setAt] = useState(localNow);
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [recorded, setRecorded] = useState<{ blob: Blob; seconds: number } | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [meet, setMeet] = useState(false);
  const [when, setWhen] = useState("");
  const [meetKind, setMeetKind] = useState<MeetingKind>("campus");
  const [campus, setCampus] = useState(campusId ?? "");
  const [link, setLink] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [recording]);
  useEffect(() => () => recorder.current?.stream.getTracks().forEach((t) => t.stop()), []);

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const started = Date.now();
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecorded({ blob: new Blob(chunks, { type: rec.mimeType }), seconds: (Date.now() - started) / 1000 });
        setRecording(false);
      };
      recorder.current = rec;
      rec.start();
      clearAudio();
      setSeconds(0);
      setRecording(true);
    } catch {
      toast.error("Couldn't use the microphone. Allow it in the browser, or upload a recording instead.");
    }
  }

  function clearAudio() {
    setFile(null);
    setRecorded(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function noAnswer() {
    setBusy(true);
    const res = await fetch(`/api/admissions/leads/${leadId}/calls`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outcome: "No answer", notes: note.trim() || undefined }),
    });
    setBusy(false);
    if (!res.ok) return toast.error((await res.json().catch(() => null))?.error ?? "Couldn't log the call");
    setNote("");
    toast.success("Logged: didn't pick up");
    onSaved();
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const audio = file ?? recorded?.blob ?? null;
    if (meet && !when) return toast.error("Pick the meeting's date and time");
    const meeting = meet
      ? { starts_at: new Date(when).toISOString(), kind: meetKind, campus_id: campus || null, url: meetKind === "virtual" ? link : null }
      : undefined;
    // A meeting set with nothing else said is still logged, as its own line.
    const text = note.trim() || (meeting && !audio ? meetingLine({ startsAt: meeting.starts_at, kind: meetKind }) : "");
    if (!audio && !text) return toast.error("Add a recording or type what happened");
    setBusy(true);
    try {
      let audioPath: string | null = null;
      let duration: number | null = recorded?.seconds ?? null;
      if (audio) {
        const mime = audioMime(audio.type, file?.name);
        if (!mime) return toast.error("That isn't an audio file we can take (m4a, mp3, aac, amr, wav, ogg, opus, webm)");
        if (audio.size > AUDIO_MAX_BYTES) return toast.error("That recording is over 50 MB");
        if (file) duration = await durationOf(file);
        const res = await fetch(`/api/admissions/leads/${leadId}/conversations/upload`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mime }),
        });
        const up = await res.json().catch(() => null);
        if (!res.ok) return toast.error(up?.error ?? "Couldn't prepare the upload");
        const { error } = await createClient()
          .storage.from(AUDIO_BUCKET)
          .uploadToSignedUrl(up.path, up.token, audio, { contentType: mime });
        if (error) return toast.error("The recording didn't upload. Check the connection and try again.");
        audioPath = up.path;
      }
      const res = await fetch(`/api/admissions/leads/${leadId}/conversations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          happened_at: new Date(at).toISOString(),
          typed_note: text,
          audio_path: audioPath,
          duration_s: duration,
          meeting,
        }),
      });
      if (!res.ok) return toast.error((await res.json().catch(() => null))?.error ?? "Couldn't save");
      setNote("");
      clearAudio();
      setMeet(false);
      setWhen("");
      setLink("");
      setAt(localNow());
      if (meeting) toast.success("Meeting added to the Calendar");
      toast.success(analysis ? "Saved. Suggestions to approve appear here in a few minutes." : "Saved.");
      onSaved();
    } finally {
      setBusy(false);
    }
  }

  const hasAudio = recording || !!recorded || !!file;
  return (
    <form onSubmit={save} aria-labelledby="log-title" className="grid gap-3 rounded-[var(--radius-card)] border border-border p-3">
      <h3 id="log-title" className="m-0 text-title-small font-semibold">
        Log what happened
      </h3>
      <div role="group" aria-label="What was it" className="flex flex-wrap gap-2">
        {KINDS.map((k) => (
          <button key={k.value} type="button" aria-pressed={kind === k.value} onClick={() => setKind(k.value)} className={chip(kind === k.value)}>
            <k.icon className="size-4" aria-hidden />
            {k.chip}
          </button>
        ))}
        <button type="button" onClick={noAnswer} disabled={busy} className={`${chip(false)} disabled:opacity-50`}>
          <PhoneMissed className="size-4" aria-hidden />
          Didn&apos;t pick up
        </button>
      </div>

      <label htmlFor="log-note" className="sr-only">
        What happened
      </label>
      <textarea
        id="log-note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="What was said, what was agreed…"
        className={`${field} py-2`}
        rows={3}
      />

      <div className="flex flex-wrap items-center gap-2">
        {recording ? (
          <Button type="button" variant="destructive" onClick={() => recorder.current?.stop()}>
            <Square className="mr-1 size-4" aria-hidden />
            Stop · {mins(seconds)}
          </Button>
        ) : (
          <Button type="button" variant="outline" onClick={startRecording} disabled={busy}>
            <Mic className="mr-1 size-4" aria-hidden />
            Record
          </Button>
        )}
        <Button type="button" variant="outline" onClick={() => fileInput.current?.click()} disabled={busy || recording}>
          <Upload className="mr-1 size-4" aria-hidden />
          Upload audio
        </Button>
        <input
          ref={fileInput}
          type="file"
          tabIndex={-1}
          aria-hidden
          accept="audio/*,.m4a,.mp3,.aac,.amr,.wav,.ogg,.opus,.webm"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setRecorded(null);
          }}
          className="sr-only"
        />
        <label className="flex items-center gap-1 text-label">
          <span className="text-muted-foreground">When</span>
          <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={`${field} w-auto`} required />
        </label>
      </div>
      {file || recorded ? (
        <p className="m-0 flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
          {file ? `Recording: ${file.name}` : `Voice note ready · ${mins(recorded!.seconds)}`}
          <Button type="button" variant="link" onClick={clearAudio}>
            Remove
          </Button>
        </p>
      ) : null}
      {hasAudio ? <p className="m-0 text-caption text-muted-foreground">Tell the parent the call is recorded.</p> : null}

      <label className="flex min-h-9 items-center gap-2 text-label font-semibold">
        <input type="checkbox" checked={meet} onChange={(e) => setMeet(e.target.checked)} className="size-4" />
        Set a meeting
      </label>
      {meet ? (
        <fieldset className="grid gap-2 rounded-[var(--radius-card)] border border-border p-3 sm:grid-cols-2">
          <legend className="px-1 text-label font-semibold">Meeting</legend>
          <label className="grid gap-1 text-label font-semibold">
            Date and time
            <input type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} className={field} />
          </label>
          <label className="grid gap-1 text-label font-semibold">
            Kind
            <select value={meetKind} onChange={(e) => setMeetKind(e.target.value as MeetingKind)} className={field}>
              {(Object.keys(MEETING_KINDS) as MeetingKind[]).map((k) => (
                <option key={k} value={k}>
                  {MEETING_KINDS[k]}
                </option>
              ))}
            </select>
          </label>
          {campuses.length ? (
            <label className="grid gap-1 text-label font-semibold">
              Campus
              <select value={campus} onChange={(e) => setCampus(e.target.value)} className={field}>
                <option value="">Not decided</option>
                {campuses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {meetKind === "virtual" ? (
            <label className="grid gap-1 text-label font-semibold">
              Meeting link (optional)
              <input
                type="url"
                inputMode="url"
                placeholder="https://meet.google.com/…"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                className={field}
              />
            </label>
          ) : null}
          <p className="m-0 text-caption text-muted-foreground sm:col-span-2">
            The parent gets the WhatsApp confirmation now, and reminders the day before and that morning.
          </p>
        </fieldset>
      ) : null}

      <Button type="submit" disabled={busy || recording} className="justify-self-start">
        {busy ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}

type Stage = { id: string; name: string };

/** What Claude found that staff could act on: the follow-up meeting, the school's tasks, a stage move. */
export function proposals(c: Conversation) {
  return {
    meeting: c.follow_up,
    tasks: c.action_points.filter((p) => p.owner === "school").slice(0, MAX_TASKS),
    stage: c.suggested_stage,
  };
}

/** "Suggested from this call — approve?": nothing is created until a person approves it (ADR 0044). */
export function Suggestions({
  leadId,
  c,
  stages,
  currentStageId,
  campusId,
  bookedDay,
  onDone,
}: {
  leadId: string;
  c: Conversation;
  stages: Stage[];
  currentStageId: string | null;
  campusId: string | null;
  bookedDay: string | null; // the day of the meeting already booked, in India
  onDone: () => void;
}) {
  const p = proposals(c);
  const today = istDay(new Date());
  const stage = p.stage ? stages.find((s) => s.name === p.stage && s.id !== currentStageId) : undefined;
  const [meeting, setMeeting] = useState(
    p.meeting
      ? { on: bookedDay !== p.meeting.date, date: p.meeting.date, time: p.meeting.time || "10:00", kind: p.meeting.kind as MeetingKind }
      : null,
  );
  const [tasks, setTasks] = useState(
    p.tasks.map((t) => ({ on: true, text: t.text.slice(0, TASK_TEXT_MAX), due: t.due && t.due >= today ? t.due : tomorrowDay() })),
  );
  const [moveStage, setMoveStage] = useState(false); // a stage move is never pre-ticked
  const [busy, setBusy] = useState(false);
  const label = KINDS.find((k) => k.value === c.kind)?.chip.toLowerCase() ?? "conversation";
  const count = (meeting?.on ? 1 : 0) + tasks.filter((t) => t.on).length + (stage && moveStage ? 1 : 0);
  const setTask = (i: number, patch: Partial<(typeof tasks)[number]>) =>
    setTasks((list) => list.map((t, j) => (j === i ? { ...t, ...patch } : t)));

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    const res = await fetch(`/api/admissions/leads/${leadId}/conversations/${c.id}/actions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    const out = await res.json().catch(() => null);
    if (!res.ok) {
      toast.error(out?.error ?? "Couldn't save");
      // A partial failure is already reviewed; show what's there now.
      if (out?.failed) onDone();
      return;
    }
    if (!body.dismiss) toast.success(count === 1 ? "Added" : `${count} added`);
    onDone();
  }

  function approve() {
    if (meeting?.on && !meeting.date) return toast.error("Pick the meeting's day");
    if (tasks.some((t) => t.on && !t.text.trim())) return toast.error("A task needs words");
    send({
      meeting: meeting?.on
        ? { starts_at: followUpStartsAt(meeting), kind: meeting.kind, campus_id: meeting.kind === "campus" ? campusId : null }
        : undefined,
      tasks: tasks.filter((t) => t.on).map((t) => ({ text: t.text.trim(), due: t.due })),
      stage_id: stage && moveStage ? stage.id : undefined,
    });
  }

  return (
    <section
      aria-labelledby={`suggest-${c.id}`}
      className="grid gap-2 rounded-[var(--radius-card)] border border-[var(--state-wait)] bg-[var(--state-wait-bg)] p-3"
    >
      <h3 id={`suggest-${c.id}`} className="m-0 text-title-small font-semibold">
        Suggested from this {label} — approve?
      </h3>
      {c.summary ? <p className="m-0 text-label">{c.summary}</p> : null}
      <ul className="m-0 grid list-none gap-2 p-0">
        {meeting ? (
          <li className="grid gap-1">
            <label className="flex items-center gap-2 text-label font-semibold">
              <input type="checkbox" checked={meeting.on} onChange={(e) => setMeeting({ ...meeting, on: e.target.checked })} className="size-4" />
              Book the follow-up
              {bookedDay === meeting.date ? <span className="font-normal text-muted-foreground">(a meeting is already booked that day)</span> : null}
            </label>
            <div className="flex flex-wrap gap-2 pl-6">
              <input
                type="date"
                aria-label="Meeting day"
                min={today}
                value={meeting.date}
                onChange={(e) => setMeeting({ ...meeting, date: e.target.value })}
                className={`${field} w-auto`}
              />
              <input
                type="time"
                aria-label="Meeting time"
                value={meeting.time}
                onChange={(e) => setMeeting({ ...meeting, time: e.target.value })}
                className={`${field} w-auto`}
              />
              <select
                aria-label="Meeting kind"
                value={meeting.kind}
                onChange={(e) => setMeeting({ ...meeting, kind: e.target.value as MeetingKind })}
                className={`${field} w-auto`}
              >
                {(Object.keys(MEETING_KINDS) as MeetingKind[]).map((k) => (
                  <option key={k} value={k}>
                    {MEETING_KINDS[k]}
                  </option>
                ))}
              </select>
            </div>
          </li>
        ) : null}
        {tasks.map((t, i) => (
          <li key={i} className="flex flex-wrap items-center gap-2">
            <input
              type="checkbox"
              aria-label={`Add task: ${t.text}`}
              checked={t.on}
              onChange={(e) => setTask(i, { on: e.target.checked })}
              className="size-4"
            />
            <input
              aria-label="Task"
              maxLength={TASK_TEXT_MAX}
              value={t.text}
              onChange={(e) => setTask(i, { text: e.target.value })}
              className={`${field} min-w-0 flex-1`}
            />
            <input
              type="date"
              aria-label="Task due"
              min={today}
              value={t.due}
              onChange={(e) => setTask(i, { due: e.target.value })}
              className={`${field} w-auto`}
            />
          </li>
        ))}
        {stage ? (
          <li>
            <label className="flex items-center gap-2 text-label font-semibold">
              <input type="checkbox" checked={moveStage} onChange={(e) => setMoveStage(e.target.checked)} className="size-4" />
              Move to {stage.name}
            </label>
          </li>
        ) : null}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={approve} disabled={busy || count === 0}>
          Approve {count}
        </Button>
        <Button type="button" variant="ghost" onClick={() => send({ dismiss: true })} disabled={busy}>
          Dismiss
        </Button>
      </div>
    </section>
  );
}
