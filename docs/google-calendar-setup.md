# Meetings on the admissions Google Calendar (ADR 0049)

One-time, about 15 minutes, by a Workspace super admin (Nimish). After it, every meeting in the app lands on the
admissions@ calendar within 5 minutes, with Lakshmi ma'am invited.

1. **Google Cloud project.** console.cloud.google.com, signed in as nimish@cornerstoneschool.in → new project
   "cornerstone-admissions" → APIs & Services → Library → enable **Google Calendar API**.
2. **Service account.** IAM & Admin → Service accounts → Create, name "admissions-calendar", no roles → open it →
   Keys → Add key → JSON. A file downloads. Note its **Client ID** (a long number on the account's page).
   If Google refuses ("key creation is disabled"), the org policy `iam.disableServiceAccountKeyCreation` is on: as org
   admin, Organization policies → that policy → Override → Off, then retry.
3. **Delegation.** admin.google.com → Security → Access and data control → API controls → Manage domain-wide
   delegation → Add new: the Client ID, scope `https://www.googleapis.com/auth/calendar.events` → Authorise.
4. **Lakshmi ma'am's own calendar (stops Cal.com double booking her own visits).** In her Google Calendar: Settings →
   her calendar → Share with specific people → admissions@cornerstoneschool.in, "See all event details". Then, as
   admissions@, open the share email so the calendar is added, and in Cal.com → Settings → Calendars tick her
   calendar under "check for conflicts".
5. **Vercel** (project cornerstone-admissions, Production): `GOOGLE_SERVICE_ACCOUNT_JSON` = the whole JSON file,
   `ADMISSIONS_CALENDAR_ID` = `admissions@cornerstoneschool.in`, `MEETING_GUESTS` = `lakshmi@cornerstoneschool.in`.
   Redeploy. Delete the downloaded key file.
6. **Check.** Within 5 minutes the admissions calendar shows the app's upcoming meetings, each with Lakshmi ma'am as
   a guest. Vercel logs show `[calendar]` lines on any failure.
