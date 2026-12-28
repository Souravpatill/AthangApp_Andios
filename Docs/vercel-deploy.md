# Athang Ops — Vercel & `pg_cron` Deployment Guide

## 1. Vercel Deployment (`apps/ops`)
- **Root Directory:** `.` (monorepo root) or `apps/ops` with pnpm workspace install (`pnpm install`).
- **Build Command:** `pnpm --filter ops build`
- **Required Environment Variables:**
  - `DATABASE_URL` (Supabase PgBouncer transaction pooler URI, port `6543` with `?pgbouncer=true` or session pooler)
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `CRON_SECRET` (high-entropy random string)
  - `ALLOWED_ORIGINS` (comma-separated Customer Web/PWA origins, e.g. `https://app.athangdairy.in`)

---

## 2. Nightly 10:05 PM IST (`16:35 UTC`) `pg_cron` Setup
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
