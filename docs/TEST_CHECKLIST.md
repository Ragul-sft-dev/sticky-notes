# Sticknotes Phase 1 — Phone & Desktop Test Checklist

Use this checklist after deploying to verify every feature end-to-end across **Desktop**, **Android**, and **iPhone PWA**.

---

## 1. Security & Single-User Lock
- [ ] Open your deployed Cloudflare Pages URL in an incognito window → confirm you see the login screen and no notes load.
- [ ] In Supabase Dashboard → Authentication → Sign In / Up, confirm **Allow new users to sign up** is turned **OFF** after creating your account.
- [ ] Try signing up with a second test email → confirm Supabase rejects registration.
- [ ] Inspect browser DevTools (`Sources` / network bundle) → confirm `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PRIVATE_KEY`, and `CRON_SECRET` do **not** appear anywhere in frontend code.

## 2. Sticky Notes CRUD & Cross-Device Sync
- [ ] On Desktop, create a new sticky note (`Title`, `Details`, choose a colour like `Mint`).
- [ ] Open Sticknotes on your phone → confirm the same note appears automatically.
- [ ] Edit the note's text and change its colour (e.g., to `Sky`) → confirm update syncs across devices.
- [ ] Mark a note done and reopen it → confirm state toggles cleanly.
- [ ] Delete a dummy note → confirm it disappears on both devices.

## 3. Push Subscription & Test Notification
- [ ] **Desktop Chrome/Edge:** Go to **Push** tab → **Enable Notifications** → **Send Test Notification** → verify notification arrives.
- [ ] **Android Chrome (Installed PWA):** Go to **Push** tab → **Enable Notifications** → **Send Test Notification** → verify notification arrives even after swiping the app closed.
- [ ] **iPhone Safari Home Screen PWA:**
  - Verify Safari browser tab itself shows the iOS Home Screen install prompt (confirming iOS browser-tab limitation is handled honestly).
  - Open Sticknotes from your **Home Screen icon** → **Push** tab → **Enable Notifications** → **Send Test Notification** → lock iPhone screen and verify banner arrives.
- [ ] Confirm all subscribed devices appear under **Synced Notification Devices** in the **Push** tab.

## 4. Server-Scheduled Reminder (App Closed)
- [ ] Create a sticky note with a reminder **2 minutes from now** in IST (`Asia/Kolkata`), and set check-in delay to **1 minute** (for fast testing, or keep 1 hour default for real use).
- [ ] **Close Sticknotes completely** on both Desktop and Phone.
- [ ] Wait until the scheduled IST minute passes (up to 60 seconds for `pg_cron` tick).
- [ ] Verify push arrives with exact text:
  `Hey bro, time for: {task}`

## 5. Honest Check-in & Answers ("Yes, done", "Not yet", "Skip")
- [ ] Keep the app closed and wait for the check-in delay (e.g. 1 minute for test / 1 hour default).
- [ ] Verify check-in push arrives with exact text:
  `Be honest, did you really complete {task}? Don't cheat me, it's all for your future, bro.`
- [ ] **Android / Desktop button test:**
  - Verify notification shows **`Yes, done`** and **`Not yet / Skip`** buttons (2 buttons due to Chrome `maxActions = 2`).
  - Tap **`Yes, done`** directly on one test notification → verify the check-in logs as `Done` in History without needing to open the modal.
- [ ] **iPhone PWA tap test:**
  - Verify iOS shows standard notification (no buttons, as iOS WebKit does not support `actions`).
  - Tap the notification → verify Sticknotes opens directly to the **Honest Check-in Answer Screen**.
- [ ] **"Not yet" flow:**
  - Answer **`Not yet`** → pick a future time (e.g. `+15 min` or `+2 min` custom IST) → verify check-in status becomes `Snoozed` and re-notifies at that chosen time.
- [ ] **"Skip" flow:**
  - Answer **`Skip`** → confirm it requires a reason → enter a reason → verify History displays `Skipped` with your reason.

## 6. Nudge Escalation & "Unanswered"
- [ ] Let a test check-in fire and **do not answer it**.
- [ ] Confirm **Nudge (1/2)** arrives 30 minutes later.
- [ ] Still do not answer → confirm **Final Nudge (2/2)** arrives 30 minutes after Nudge 1.
- [ ] Still do not answer → confirm 30 minutes after Nudge 2 it stops nudging and marks the check-in **`Unanswered`** in History.

## 7. Daily & Weekly Repeat
- [ ] Create a note with **Daily** repeat at e.g. `08:00 AM IST` (or 2 mins from now).
- [ ] When the reminder fires, verify a check-in is created for today AND the note's `reminder_at` automatically advances to tomorrow at the exact same IST time.

## 8. History, Completion Rate & Streak
- [ ] Open the **History** tab.
- [ ] Verify **Completion Rate %** matches `Done / (Done + Skipped + Unanswered)`.
- [ ] Verify **IST Day Streak** increments when completing check-ins on consecutive `Asia/Kolkata` calendar days.
