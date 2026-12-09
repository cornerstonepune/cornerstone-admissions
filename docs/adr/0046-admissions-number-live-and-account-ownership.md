# 0046 — The admissions WhatsApp number is live; who owns which account

**Date:** 2026-12-09 · **Status:** accepted (Nimish, in chat)

## Context
Nimish got a fresh SIM for admissions, **+91 91751 38049**, and connected it to the live app on 9 Dec (it replaces the
Meta test number of M2). He also asked that the number, the mailbox, the calendar, the QR codes and Cal.com be owned
by an admissions address that Lakshmi ma'am manages, not by him.

## Decision
- **The number lives only in our Inbox.** No WhatsApp or WhatsApp Business app on any phone may hold it: registering it
  in an app pulls it off the Cloud API and the Inbox goes silent with no error. Not "coexistence" (Business app and
  API together): our app doesn't read replies typed on a phone, and that mode needs Meta's Embedded Signup. Lakshmi
  ma'am uses the Inbox, also from her phone's browser. Check: `https://wa.me/919175138049` shows no person's name.
- **Meta setup (non-secret ids):** app *Cornerstone Admissions* `1864095234595494`, business portfolio
  `118012049542660`, WhatsApp Business Account `2639335499919617`, Phone Number ID `1433828129823009`, display name
  "Cornerstone Admissions". Token: system user **admissions-bot**, expiry never, `whatsapp_business_messaging` +
  `whatsapp_business_management`. The app is **published** (privacy policy `https://www.cornerstoneschool.in/privacy`);
  webhook `https://cornerstone-admissions.vercel.app/api/whatsapp/webhook`.
- **Vercel production** now also has `META_APP_SECRET`, `META_APP_ID`, `ADMISSIONS_WHATSAPP_NUMBER=919175138049` and
  `ENCRYPTION_KEY` (created 9 Dec; it was missing, so no secret could have been saved before). Never change
  `ENCRYPTION_KEY`: a new key cannot open anything locked with the old one. Its only other copy is Nimish's password
  manager.
- **Ownership:** a Google Workspace user `admissions@cornerstoneschool.in` (a real user, not a group: Cal.com must sign
  in to its calendar) owns the admissions accounts: the mailbox, Cal.com and its calendar. Lakshmi ma'am holds and
  uses it; Nimish stays a second admin on each, so one person leaving or losing a phone never locks the school out.
  The SIM is with Lakshmi ma'am and must be kept recharged.
- **Meta is the exception** (Nimish, 9 Dec): Meta lets only real people into a business portfolio, and accepting the
  invite as admissions@ meant creating a Facebook profile for a non-person, which Meta disables. So Nimish stays the
  only Meta admin for now. Known risk: if his Facebook is locked, nobody can manage the WhatsApp account; the fix is to
  invite Lakshmi ma'am with her own Facebook (Messaging account, full access) when convenient.
- **Stays with Nimish:** Vercel, Supabase, GitHub, the Anthropic and Sarvam keys, the domain's DNS.
- **One name parents see: "Cornerstone Admissions"** (Nimish, 9 Dec): the WhatsApp display name, the Cal.com account
  name (set 9 Dec through the API) and the Google user's name. The welcome menu's first line names it too; that text
  lives in the live flow, so it is edited in Flows, not in `messages/*.json`.
- **In our app everyone logs in as themselves**, never as admissions@, so `settings_changes` keeps saying who changed
  what. Lakshmi ma'am becomes **Admin** (she manages Set up); this reverses the 6 Dec handoff's "switch her to Agent".
- **Cal.com:** move the existing account to admissions@ (keeps event types, webhook and its secret) rather than open a
  new one. Renaming its username (`nimish-shah-zp0z89`) breaks every booking link, so a rename goes together with:
  the three links in the *Admissions welcome* flow (ADR 0035), each campus's Visit link in Admissions Settings, and the
  website's booking button.
- **ADR 0026 risk, re-read:** `whatsapp_config.access_token` is AES-256-GCM ciphertext under a key only the server has,
  and no route returns it decrypted; a staff login can read only ciphertext. The column revoke stays a follow-up, not a
  blocker.

## Consequences
- M2's hand checks G2.1 (inbound in the Inbox) and G2.2 (reply delivered) passed on the real number, 9 Dec. G2.3 (a
  template sends) is still unchecked: no admission template is approved yet.
- The welcome menu (ADR 0035) ran for a first-time phone and put a call back on Today, 9 Dec.
- Open: the privacy page doesn't mention WhatsApp, the admissions system, Claude or Sarvam; the website lives in
  another repo, so Nimish gets a drafted section. Clean-up once stable: the `chatwoot` system user (full control of
  the app), the test WhatsApp account, and a fresh admissions-bot token (the current one passed through a browser URL).
