# Sticknotes (Phase 1) — Setup, Minimal Push Test & Deployment Guide

Everything in Sticknotes runs on **$0/month free tiers** with no paid domain required.

---

## What You Need to Do Yourself (Accounts, Keys & Secret Rules)

### Accounts (All Free)
1. **GitHub** (free private repo) — stores your code (never commit `.env` or secret keys).
2. **Supabase** (free tier at [supabase.com](https://supabase.com)) — Login, Postgres Database, Edge Functions, and `pg_cron`.
3. **Cloudflare** (free tier at [dash.cloudflare.com](https://dash.cloudflare.com)) — hosts the React + Vite PWA on a free `https://*.pages.dev` URL.

### Keys & Where Each One Lives (Security Rules)
| Key | Secret? | Where it goes | Never put in... |
|---|---|---|---|
| `VITE_SUPABASE_URL` | Public | Cloudflare Pages + local `.env` | — |
| `VITE_SUPABASE_ANON_KEY` | Public | Cloudflare Pages + local `.env` | — |
| `VITE_VAPID_PUBLIC_KEY` | Public | Cloudflare Pages + local `.env` + Supabase Secrets | — |
| `VAPID_PRIVATE_KEY` | **SECRET** | **Supabase Secrets only** | Frontend `.env`, Cloudflare, or Git |
| `VAPID_SUBJECT` (`mailto:you@...`) | Config | **Supabase Secrets only** | — |
| `CRON_SECRET` (random hex string) | **SECRET** | **Supabase Secrets + `private.cron_config` SQL** | Frontend `.env`, Cloudflare, or Git |
| `SUPABASE_SERVICE_ROLE_KEY` | **SECRET** | Auto-injected by Supabase into Edge Functions | Frontend `.env`, Cloudflare, or Git |

> `.gitignore` already excludes `.env`, `.env.local`, and `supabase/.temp`. Never run `git add .env`.

---

## Free-Tier Limits & Real Device Constraints

- **Cloudflare Pages (Free):** Free `*.pages.dev` HTTPS subdomain, unlimited static bandwidth/requests, 500 builds/month.
- **Supabase (Free):** 500 MB database, 500,000 Edge Function invocations/month, 5 GB egress, **auto-pauses after 7 days of total API inactivity** (open the app once a week to keep it awake).
- **Web Push Library:** Backend uses the maintained `@block65/webcrypto-web-push@2.0.0` library (`npm:@block65/webcrypto-web-push@2.0.0`), which uses standard Web Crypto (`aes128gcm` + VAPID) compatible with Deno/Supabase Edge Functions, Apple Push, Google FCM, and Mozilla Push.
- **iPhone / iPad (iOS 16.4+):** Push only works after **Safari → Share → Add to Home Screen** and opening from the Home Screen icon. Apple does **not** render notification action buttons (`actions`), so tapping the notification opens the Answer Screen in Sticknotes.
- **Android Chrome & Desktop Chrome/Edge:** `Notification.maxActions` is **2**, so Sticknotes shows `Yes, done` (1-tap background completion) and `Not yet / Skip` (opens the Answer Screen for snooze time or skip reason).
- **Cron Timing:** `pg_cron` runs every 1 minute (`* * * * *`), so reminders fire within 0–59 seconds of the scheduled IST minute.

---

## Milestone A: Deploy Minimal Login + "Send Test Notification" First

Do this first to prove push notifications work on your phone and desktop **with the app closed**.

### 1. Generate VAPID Keys & Cron Secret (in project folder)
```bash
npx web-push generate-vapid-keys
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```
Save:
- Public Key (`VITE_VAPID_PUBLIC_KEY` / `VAPID_PUBLIC_KEY`)
- Private Key (`VAPID_PRIVATE_KEY` — secret!)
- Random hex string (`CRON_SECRET` — secret!)

### 2. Create Supabase Project & Run Database SQL
1. Create a free Supabase project (choose **Mumbai `ap-south-1`**).
2. In **Project Settings → API**, copy your **Project URL** and **`anon` public key**.
3. Open **SQL Editor → New Query**, paste `supabase/migrations/001_phase1_init.sql`, and click **Run**.

### 3. Deploy Edge Functions & Set Secrets
Run these commands in the project folder:
```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF

npx supabase secrets set VAPID_PUBLIC_KEY="YOUR_PUBLIC_KEY"
npx supabase secrets set VAPID_PRIVATE_KEY="YOUR_PRIVATE_KEY"
npx supabase secrets set VAPID_SUBJECT="mailto:your-email@example.com"
npx supabase secrets set CRON_SECRET="YOUR_CRON_SECRET"

# Deploy test push first (you can deploy all 3 now too)
npx supabase functions deploy send-test-push
npx supabase functions deploy checkin-respond
npx supabase functions deploy process-reminders
```

### 4. Configure `pg_cron` URL & Secret in Supabase SQL Editor
Run once in **SQL Editor**:
```sql
SELECT private.set_cron_config(
  'https://YOUR_PROJECT_REF.supabase.co',
  'YOUR_CRON_SECRET'
);
```

### 5. Deploy Frontend to Cloudflare Pages
1. Push your code (without `.env`) to a **private GitHub repo**:
   ```bash
   git init
   git add .
   git commit -m "Sticknotes Phase 1"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/sticknotes.git
   git push -u origin main
   ```
2. In Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git**:
   - **Framework preset:** `Vite`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Environment variables (Production):**
     - `VITE_SUPABASE_URL` = `https://YOUR_PROJECT_REF.supabase.co`
     - `VITE_SUPABASE_ANON_KEY` = your Supabase `anon` key
     - `VITE_VAPID_PUBLIC_KEY` = your VAPID Public Key
3. Deploy and open your `https://*.pages.dev` URL.

### 6. Create Your Single Account & Lock Signups
1. Open the deployed URL → **First-Time Setup** → create your account.
2. In **Supabase Dashboard → Authentication → Sign In / Up** (or Email provider settings), turn **OFF** *"Allow new users to sign up"*.

### 7. Test Push Right Away (App Closed!)
- **Desktop (Chrome/Edge):** Sign in → **Push** tab → **Enable Notifications** → close the tab/minimise browser → or keep Push tab open to click **Send Test Notification** (or trigger a 2-min reminder and close the browser completely).
- **Android (Chrome):** Open URL → menu `⋮` → **Install app** → open Sticknotes app → sign in → **Push** tab → **Enable Notifications** → **Send Test Notification** → close the app and test a 2-minute reminder.
- **iPhone / iPad (iOS 16.4+ Safari):**
  1. Open the URL in **Safari**.
  2. Tap **Share** → **Add to Home Screen** → **Add**.
  3. Open **Sticknotes** from the Home Screen icon, sign in, go to **Push** tab → **Enable Notifications** → **Send Test Notification**.

Once you confirm push works on your devices, run through `docs/TEST_CHECKLIST.md` to verify reminders, check-ins, nudges, repeats, and history!
