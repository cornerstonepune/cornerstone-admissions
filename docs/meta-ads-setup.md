# Connecting the Instagram ad form to the portal (ADR 0061)

Everything is in the school's own Meta business (*cornerstoneschool*, 118012049542660). Page: *Cornerstone Pune*,
`223828151538458`. App: *Cornerstone Admissions*, `1864095234595494`.

**Done 30 Dec 2026:** migration 137 and the code are live. System user *admissions-bot* has the Page with Community
activity, Ads, Insights and Leads (not full access: that could delete the Page). The app has the use case *Capture &
manage ad leads* with `pages_manage_metadata` added.

**Left, by whoever holds the Meta and Vercel sign-ins:**

1. **Make the token.** [System users](https://business.facebook.com/latest/settings/system_users?business_id=118012049542660)
   → admissions-bot → Generate token → *Cornerstone Admissions* → never expires → tick `leads_retrieval`,
   `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `pages_manage_ads`, `ads_management` → Copy.
   Do not press *Revoke tokens*: that kills the WhatsApp one.
2. **Run `node scripts/connect-instagram.mjs`** with the token still on the clipboard. It checks that Meta lets us read
   the form, saves `META_LEADS_TOKEN`, `META_LEADS_PAGE_ID` and `META_LEADS_VERIFY_TOKEN` in Vercel (Production),
   rebuilds the live portal, subscribes the Page to the app, and puts the verify token on the clipboard. It never shows
   the token. Safe to run again; `--check` only tests the Vercel sign-in.
3. **Point Meta at us.** [Webhooks](https://developers.facebook.com/apps/1864095234595494/use_cases/customize/webhooks/?business_id=118012049542660&use_case_enum=WEBHOOKS)
   → **Page** (leave the WhatsApp one alone) → callback `https://admissions.cornerstoneschool.in/api/admissions/meta-leads`,
   paste the verify token → Verify and save → subscribe to **leadgen**.
4. **Test** with your own number: [lead ads testing tool](https://developers.facebook.com/tools/lead-ads-testing). Meta's
   dummy lead has no real phone, so it only rings the bell; a real number makes the chat and the WhatsApp.

The template `ad_enquiry_received` must be approved first; until then the chat is made and a "please call" note left.
