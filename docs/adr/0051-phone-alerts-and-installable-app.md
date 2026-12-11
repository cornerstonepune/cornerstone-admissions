# 0051 — Phone alerts for new WhatsApp messages; the portal installs like an app

**Date:** 2026-12-11 · **Status:** accepted (Nimish, in chat: "go")

## Context
On a phone the portal is a browser tab: Lakshmi ma'am doesn't hear a parent's message the way she would on WhatsApp.
That gap mattered more than calls (thread gap list, 11 Dec).

## Decision
- **Installable:** `src/app/manifest.ts` (name "Cornerstone Admissions", opens on /inbox, standalone, the logo tile as
  192/512 icons). On Android it's "Install app"; on iPhone, Share › Add to Home Screen (needed for alerts, iOS 16.4+).
- **Web Push** (standard VAPID, the `web-push` library as Next's PWA guide uses): `public/sw.js` shows the alert and
  opens the chat on tap; one alert per chat (`tag`), a newer message replaces it. Nothing is cached offline.
- **Who gets it:** every device where a member of the account pressed **Inbox › Turn on alerts**. No per-person routing
  yet: the admissions team is small and everyone answers. A device belongs to whoever turned alerts on there last.
- **What it says:** "Parent (Child)" and the first 140 characters, or "Photo"/"Voice note"… Shown on the lock screen;
  staff phones only.
- **Table `push_subscriptions`** (migration 132; the eighth admissions table, so the table-count test moves from 44 to
  45): RLS own rows only; the push route writes with the service role, as the caller, keyed by endpoint. The webhook
  sends after storing a parent's message; a 404/410 from the push service deletes that row. Off until the VAPID keys
  are set.

## Not done
- Alerts for email, or for assigned chats only.
- Offline use.
