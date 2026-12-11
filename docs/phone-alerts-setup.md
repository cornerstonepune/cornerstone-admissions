# Phone alerts (ADR 0051): one-time set-up

1. On any computer with Node: `npx web-push generate-vapid-keys`. It prints a Public Key and a Private Key.
2. Vercel → cornerstone-admissions → Settings → Environment Variables (Production):
   `NEXT_PUBLIC_VAPID_PUBLIC_KEY` = the public key, `VAPID_PRIVATE_KEY` = the private key (Sensitive),
   `VAPID_SUBJECT` = `mailto:admissions@cornerstoneschool.in`. Redeploy. Never change the keys afterwards.
3. Apply migration 132 to the hosted database.
4. **Lakshmi ma'am's phone**
   - Android (Chrome): open the portal → menu ⋮ → Install app. Open it → Inbox → Turn on alerts → Allow.
   - iPhone (Safari): open the portal → Share → Add to Home Screen. Open Admissions from the Home Screen → Inbox →
     Turn on alerts → Allow.
5. Check: send a WhatsApp to +91 91751 38049 from another phone. The alert reads "Parent (Child)" and opens the chat.
