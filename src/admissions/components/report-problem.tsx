"use client";

import { useState, useSyncExternalStore, type ClipboardEvent, type FormEvent } from "react";
import { usePathname } from "next/navigation";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Icon } from "@/admissions/components/icons";
import { WARNING } from "@/admissions/lib/staff-report";

// Report a problem (ADR 0058): in the bar of every signed-in page. What went wrong, what they expected and a screenshot (chosen,
// pasted, or captured from this tab where the browser can) go to the team as one GitHub issue; the picture stays in the portal.

const WIDEST = 1600;
const FIELD = "w-full rounded-[var(--radius-control)] border border-input bg-background px-2 py-2 text-label text-foreground";
const noChange = () => () => {};

/** A picture shrunk to at most WIDEST pixels across, as a JPEG, well under the 3 MB limit. */
function shrink(src: CanvasImageSource, w: number, h: number): Promise<Blob | null> {
  const k = Math.min(1, WIDEST / w);
  const c = document.createElement("canvas");
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  c.getContext("2d")?.drawImage(src, 0, 0, c.width, c.height);
  return new Promise((done) => c.toBlob(done, "image/jpeg", 0.82));
}

async function fromFile(f: File): Promise<Blob | null> {
  if (!f.type.startsWith("image/")) return null;
  const img = await createImageBitmap(f).catch(() => null);
  return img ? shrink(img, img.width, img.height) : null;
}

/** This tab, as the browser shares it (it asks first); the report window is hidden while the picture is taken. */
async function captureTab(): Promise<Blob | null> {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, preferCurrentTab: true } as DisplayMediaStreamOptions);
  const box = document.querySelector<HTMLElement>("[data-report-dialog]");
  const overlay = box?.previousElementSibling as HTMLElement | null;
  try {
    for (const el of [box, overlay]) if (el) el.style.visibility = "hidden";
    const v = document.createElement("video");
    v.srcObject = stream;
    v.muted = true;
    await v.play();
    await new Promise((r) => setTimeout(r, 400));
    return await shrink(v, v.videoWidth, v.videoHeight);
  } finally {
    stream.getTracks().forEach((t) => t.stop());
    for (const el of [box, overlay]) if (el) el.style.visibility = "";
  }
}

export function ReportProblem({ className }: { className: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null);
  const [said, setSaid] = useState<{ ok: boolean; words: string } | null>(null);
  const [shotSaid, setShotSaid] = useState("");
  const [sending, setSending] = useState(false);
  const canCapture = useSyncExternalStore(noChange, () => !!navigator.mediaDevices?.getDisplayMedia, () => false);

  const take = (blob: Blob | null) => {
    if (shot) URL.revokeObjectURL(shot.url);
    setShot(blob ? { blob, url: URL.createObjectURL(blob) } : null);
    setShotSaid(blob ? "" : "That is not a picture. Please choose a screenshot.");
  };
  const onPaste = (e: ClipboardEvent) => {
    const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/"));
    if (!f) return;
    e.preventDefault();
    void fromFile(f).then(take);
  };
  const reset = (on: boolean) => {
    setOpen(on);
    if (!on) {
      take(null);
      setShotSaid("");
      setSaid(null);
    }
  };
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.delete("pick");
    if (shot) fd.set("shot", shot.blob, "screenshot.jpg");
    setSending(true);
    const res = await fetch("/api/admissions/report", { method: "POST", body: fd }).catch(() => null);
    const body = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
    setSending(false);
    if (res?.ok) {
      e.currentTarget?.reset();
      take(null);
      setShotSaid("");
      setSaid({ ok: true, words: "Thanks, it reached the team." });
    } else setSaid({ ok: false, words: body?.error ?? "It did not reach the team. Please try again." });
  };

  return (
    <>
      <button type="button" className={className} onClick={() => reset(true)} aria-label="Report a problem" title="Report a problem: what went wrong, what you expected, a screenshot">
        <Icon name="problem" />
        <span className="max-wide:sr-only">Report a problem</span>
      </button>
      <Dialog open={open} onOpenChange={reset}>
        <DialogContent data-report-dialog className="max-h-[90dvh] gap-[var(--space-3)] overflow-y-auto">
          <DialogTitle>Report a problem</DialogTitle>
          <DialogDescription>Tell us what went wrong and what you expected; add a screenshot if it helps. It reaches the team, who fix it.</DialogDescription>
          <form onSubmit={send} onPaste={onPaste} className="flex flex-col gap-[var(--space-3)]">
            {said ? (
              <p role="status" className={`rounded-[var(--radius-control)] px-2 py-1 text-label ${said.ok ? "bg-[var(--state-ok-bg)]" : "bg-[var(--state-late-bg)]"}`}>
                {said.words}
              </p>
            ) : null}
            <label className="flex flex-col gap-1 text-label font-semibold">
              What happened, or what you would like
              <textarea name="what" required rows={4} className={FIELD} />
            </label>
            <label className="flex flex-col gap-1 text-label font-semibold">
              What did you expect? (if something went wrong)
              <textarea name="expected" rows={2} className={FIELD} />
            </label>
            <p className="text-meta text-[var(--ink-muted)]">{WARNING}</p>
            <div className="flex flex-col gap-1">
              <label htmlFor="report-shot" className="text-label font-semibold">
                Screenshot (optional)
              </label>
              <div className="flex flex-wrap items-center gap-[var(--space-2)]">
                <input id="report-shot" name="pick" type="file" accept="image/*" className="text-label" onChange={(e) => e.target.files?.[0] && void fromFile(e.target.files[0]).then(take)} />
                {canCapture ? (
                  <Button type="button" variant="outline" className="min-h-[var(--tap)]" onClick={() => void captureTab().then(take, () => setShotSaid("The browser did not share the page. You can choose or paste a screenshot instead."))}>
                    <Icon name="capture" />
                    Capture this page
                  </Button>
                ) : null}
              </div>
              <p className="text-meta text-[var(--ink-muted)]">Choose one, paste one here, or capture this page. Only admins see it; it never leaves the portal.</p>
              {shotSaid ? <p className="text-meta text-[var(--ink-muted)]" role="alert">{shotSaid}</p> : null}
              {shot ? (
                <figure className="flex flex-col items-start gap-1">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a picture made in this browser, never fetched */}
                  <img src={shot.url} alt="The screenshot that will be sent" className="max-h-48 w-auto rounded-[var(--radius-control)] border border-input" />
                  <Button type="button" variant="ghost" onClick={() => take(null)}>
                    Remove screenshot
                  </Button>
                </figure>
              ) : null}
            </div>
            <input type="hidden" name="where" value={path ?? "/"} />
            <div>
              <Button type="submit" disabled={sending} className="min-h-[var(--tap)]">
                {sending ? "Sending…" : "Send"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
