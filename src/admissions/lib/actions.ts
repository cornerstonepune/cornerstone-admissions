// What staff approve from a conversation (ADR 0044): tasks with a due day, and the follow-up meeting as a time.
// No server imports: the lead panel uses these too.
import { istDay, validDay, type FollowUp } from "./conversation-extract";

export const MAX_TASKS = 5;
export const TASK_TEXT_MAX = 300;
const DAY = 86_400_000;

/** Tomorrow in India, as YYYY-MM-DD: a task's day when none was agreed. */
export const tomorrowDay = (now = new Date()) => istDay(new Date(now.getTime() + DAY));

/** Checks the tasks a staff member approved: at most 5, each 1–300 characters, due from today to a year ahead (India).
 * A task falls due at 10:00 India time on its day; no day means tomorrow. */
export function parseTasks(raw: unknown, now = new Date()): { text: string; dueAt: string }[] | { error: string } {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return { error: "Tasks must be a list" };
  if (raw.length > MAX_TASKS) return { error: `At most ${MAX_TASKS} tasks at a time` };
  const today = istDay(now);
  const lastDay = istDay(new Date(now.getTime() + 366 * DAY));
  const tasks: { text: string; dueAt: string }[] = [];
  for (const t of raw) {
    const o = (t && typeof t === "object" ? t : {}) as Record<string, unknown>;
    const text = typeof o.text === "string" ? o.text.trim() : "";
    if (!text || text.length > TASK_TEXT_MAX) return { error: `Each task needs 1 to ${TASK_TEXT_MAX} characters` };
    const due = typeof o.due === "string" && o.due ? o.due : tomorrowDay(now);
    if (!validDay(due) || due < today || due > lastDay) return { error: "A task's day must be from today to a year ahead" };
    tasks.push({ text, dueAt: `${due}T10:00:00+05:30` });
  }
  return tasks;
}

/** A follow-up's moment as ISO, in India time; no agreed time means 10:00. */
export const followUpStartsAt = (f: Pick<FollowUp, "date" | "time">) =>
  new Date(`${f.date}T${f.time || "10:00"}:00+05:30`).toISOString();
