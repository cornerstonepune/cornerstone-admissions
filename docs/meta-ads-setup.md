# Connecting the Instagram ad form to the portal (ADR 0061)

Everything is in the school's own Meta business (*cornerstoneschool*, 118012049542660). Page: *Cornerstone Pune*,
`223828151538458`. App: *Cornerstone Admissions*, `1864095234595494`. Do it after the code and migration 137 are live.

1. **Give admissions-bot the Page.** Business settings → Users → System users → admissions-bot → Assign assets → Pages →
   Cornerstone Pune → turn on full access → Save. (Leads access is at its default, so Page access is enough.)
2. **Make its token.** Same screen → Generate token → app *Cornerstone Admissions* → never expires → tick `leads_retrieval`,
   `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `pages_manage_ads`, `ads_management` → copy it. Do not press
   *Revoke tokens*: that kills the WhatsApp one. If a permission isn't offered, add the Marketing API / lead ads use case
   to the app first (developers.facebook.com → the app → Use cases).
3. **Vercel → Settings → Environment Variables (Production):** `META_LEADS_TOKEN` = that token, `META_LEADS_PAGE_ID` =
   `223828151538458`, `META_LEADS_VERIFY_TOKEN` = any long random text. Redeploy.
4. **Point Meta at us.** developers.facebook.com → the app → Webhooks → choose **Page** (leave the WhatsApp one alone) →
   callback `https://admissions.cornerstoneschool.in/api/admissions/meta-leads`, verify token from step 3 → Verify and
   save → subscribe to **leadgen**.
5. **Switch the Page on for the app.** In Terminal; it asks for the token and doesn't show or save it:

   ```bash
   read -rs "T?Token: "; P=$(curl -s -H "Authorization: Bearer $T" "https://graph.facebook.com/v27.0/223828151538458?fields=access_token" | python3 -c 'import sys,json;print(json.load(sys.stdin)["access_token"])'); curl -s -X POST -H "Authorization: Bearer $P" "https://graph.facebook.com/v27.0/223828151538458/subscribed_apps?subscribed_fields=leadgen"; unset T P
   ```
   It should answer `{"success":true}`.
6. **Test.** Send the form with your own number (Lead ads forms → the form → Test form, or
   developers.facebook.com/tools/lead-ads-testing). Meta's dummy lead has no real phone, so it only rings the bell; a real
   number makes the enquiry and the WhatsApp.

The template `ad_enquiry_received` must be approved first; until then the enquiry is made and a "please call" note left.
