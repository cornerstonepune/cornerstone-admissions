"use client";

// Inbox › Alerts (ADR 0051): turn on alerts for new WhatsApp messages on this phone or computer. On an iPhone, alerts
// work only once the portal is added to the Home Screen, so it says how.
import { useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { toast } from "sonner";

type State = "loading" | "unsupported" | "install-first" | "blocked" | "off" | "on";

function key(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const installed = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

export function PhoneAlerts() {
  const [state, setState] = useState<State>("loading");
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  useEffect(() => {
    (async () => {
      if (!publicKey) return setState("unsupported");
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        return setState(isIos() && !installed() ? "install-first" : "unsupported");
      }
      if (Notification.permission === "denied") return setState("blocked");
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      setState((await reg.pushManager.getSubscription()) ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, [publicKey]);

  const turnOn = async () => {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(publicKey!) });
      const res = await fetch("/api/admissions/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub),
      });
      if (!res.ok) throw new Error();
      setState("on");
      toast.success("Alerts are on for this device");
    } catch {
      setState(Notification.permission === "denied" ? "blocked" : "off");
      toast.error("Alerts couldn't be turned on");
    }
  };

  const turnOff = async () => {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await fetch("/api/admissions/push", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      }).catch(() => undefined);
      await sub.unsubscribe();
    }
    setState("off");
  };

  if (state === "loading" || state === "unsupported") return null;
  if (state === "install-first") {
    return (
      <p className="max-w-[40ch] text-caption text-[var(--ink-muted)]">
        For alerts on this iPhone: Share › Add to Home Screen, then open Admissions from the Home Screen.
      </p>
    );
  }
  if (state === "blocked") {
    return (
      <p className="max-w-[40ch] text-caption text-[var(--ink-muted)]">
        Alerts are blocked for this site. Allow notifications in the browser&apos;s site settings, then reload.
      </p>
    );
  }
  return (
    <button type="button" className="b-act" data-action={state === "on" ? "sign" : "make"} onClick={state === "on" ? turnOff : turnOn}>
      <span className="b-act-i" aria-hidden>
        {state === "on" ? <Bell className="size-4" /> : <BellOff className="size-4" />}
      </span>
      {state === "on" ? "Alerts on" : "Turn on alerts"}
    </button>
  );
}
