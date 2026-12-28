# Athang Dairy Farm — Vercel, Supabase & `pg_cron` Deployment Guide

## 1. Vercel Project 1: Owner Ops PWA & Shared API (`apps/ops`)
- **Root Directory:** `.` (monorepo root) or `apps/ops` (with `pnpm install` from root)
- **Build Command:** `pnpm --filter ops build`
- **Required Environment Variables:**
  - `DATABASE_URL` (Supabase PgBouncer transaction pooler URI, port `6543`)
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `CRON_SECRET` (high-entropy random string)
  - `ALLOWED_ORIGINS` (set after Customer Web PWA is deployed, e.g. `https://<customer-domain>,http://localhost:8081`)

---

## 2. Vercel Project 2: Customer Web PWA (`apps/customer`)
- **Root Directory:** `apps/customer` (using `apps/customer/vercel.json`)
- **Build Command:** `pnpm --filter customer exec expo export -p web`
- **Output Directory:** `dist`
- **Required Environment Variables:**
  - `EXPO_PUBLIC_SUPABASE_URL`
  - `EXPO_PUBLIC_SUPABASE_ANON_KEY`
  - `EXPO_PUBLIC_API_URL` (`https://<ops-domain>`)

---

## 3. Supabase Auth Production URLs & Google OAuth
In **Supabase Dashboard → Authentication → URL Configuration**:
- **Site URL:** `https://<customer-domain>` (or `https://<ops-domain>`)
- **Additional Redirect URLs:**
  - `https://<ops-domain>/auth/callback`
  - `https://<customer-domain>`
  - `https://<customer-domain>/**`
  - `athang://**` (for standalone Android `.apk` / iOS builds)
  - `http://localhost:3000/auth/callback` (local dev)
  - `http://localhost:8081` (local Expo Web)

In **Supabase Dashboard → Authentication → Sign In / Providers → Google**:
- Enable **Google** and add your Google Cloud OAuth Client ID & Secret with authorized redirect URI:
  `https://mcwmumgookyyzfnulvpy.supabase.co/auth/v1/callback`

---

## 4. Nightly 10:05 PM IST (`16:35 UTC`) `pg_cron` Setup
Run the following SQL in the Supabase SQL Editor **after** `apps/ops` is deployed to Vercel and `CRON_SECRET` is stored in Supabase Vault:

```sql
-- 1. Enable required extensions
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 2. Store your Vercel CRON_SECRET in Supabase Vault (replace placeholder)
select vault.create_secret('REPLACE_WITH_YOUR_CRON_SECRET', 'athang_cron_secret');

-- 3. Schedule nightly order generation at 16:35 UTC (22:05 IST)
select cron.schedule(
  'athang-nightly-generate-orders',
  '35 16 * * *',
  $$
  select net.http_post(
    url := 'https://REPLACE_WITH_YOUR_OPS_VERCEL_DOMAIN/api/cron/generate-orders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'athang_cron_secret'
        limit 1
      )
    ),
    body := '{}'::jsonb
  );
  $$
);
```

To verify or unschedule later:
```sql
select * from cron.job;
-- select cron.unschedule('athang-nightly-generate-orders');
```
