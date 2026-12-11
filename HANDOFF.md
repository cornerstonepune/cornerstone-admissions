# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-11 · **By:** Redesign the admissions Inbox (ADR 0054 amendment 2) · **Model:** Opus 5.5
**Milestone:** M7 live for testing · **Branch:** claude/project-thread-5un4fx

## State
- Inbox redesign (this branch, UI only, no migration): WhatsApp filter tag, staff/system mail folded in Not linked,
  one-row email composer, WhatsApp-style row times, one mark per row, one-row link bar on phone, short alerts button.
  Shots: /mnt/project-files/admissions-inbox/ (local Supabase + seeded families, 1440 and 390).
- 11 Dec evening: email LIVE (migration 133 applied, deployed, Google env set; first sync stored 6, calendar wrote 3 visits).
  Round 2 (this branch): two-pane Inbox, compact rows, link bar for Not linked, WhatsApp/Email divider lines,
  attach files to replies (5 files, 4 MB: the Vercel request limit), noise (no-reply, list mail) stored hidden.
- ADR 0054: admissions@ email in the Inbox, one thread per family (WhatsApp + email), Not linked list with Link to
  family, reply by email from admissions@, system tags, family timeline with WhatsApp + email.
- Migration 133 `email_messages` + `link_email_sender()`; redeem_invitation counts it. db/schema.sql regenerated.
- Cron: `runEmailSync` (src/admissions/lib/email-sync.ts) beside the calendar sync. Off until the Google key and a
  mailbox are set (ADMISSIONS_MAILBOX, default ADMISSIONS_CALENDAR_ID).
- Local: 300 DB tests + 2,253 unit tests pass (all migrations replayed on local Supabase via Docker Hub images).
## Next step
1. Merge on green; apply migration 133 on the hosted DB; deploy. First cron run imports 60 days of mail.
2. Check live: an email to admissions@ shows in the Inbox within 5 minutes; a reply reaches the parent's mailbox.
## Blocked / open questions
- Calendar sync (from main): a claim stuck at 'writing' is never retaken; stamp errors unchecked.
- Numbers: migration 131 = PR 137, 132 = PR 139; ADR 0051-0053 taken by PRs 137/139.
## Don't repeat
- Migration and ADR numbers collide across threads: check main and open PRs before numbering.
- Live migrations are applied by hand; deploy only after the migration the code needs is live.
- Local Supabase in the cloud container: `sudo dockerd`, then `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io npx supabase@2.113.0 db start` (ECR blocked).
