# ARCHITECTURE.md — Athang Dairy Farm

## 1. System Overview
A 2-app monorepo backed by one shared PostgreSQL database and REST API:
1. **Customer App (`apps/customer`):** Expo (iOS/Android) for household subscribers in Thane.
2. **Owner / Ops PWA (`apps/ops`):** Next.js (App Router) serving both:
   - The **Morning Delivery View** (mobile-optimized route list for the owner/rider).
   - The **Admin Dashboard** (customer database, 10:00 PM production totals, manual ledger adjustments, analytics).
   - The **Shared REST API** (`/api/*`) consumed by both apps.

## 2. Architectural Decision Records (ADRs)
- **ADR-01 — 2 Apps Instead of 3:** Because the farm owner currently handles deliveries and operations directly for a small client base, combining Delivery Route + Admin into one mobile-first Next.js PWA (`apps/ops`) cuts build/maintenance time in half and avoids App Store review delays for internal tools. A dedicated Rider Expo app is deferred to Phase 3.
- **ADR-02 — Free Auth (Email OTP / Google Sign-In + Phone Capture):** SMS OTP in India is no longer free on Firebase/Twilio. For MVP, we use Supabase Auth (6-digit Email OTP + Google Sign-In, free up to 50k MAU) and require a 10-digit Indian mobile/WhatsApp number during onboarding. Auth is abstracted so MSG91/WhatsApp OTP can be added later without migrating user rows.
- **ADR-03 — Payments on Hold (Manual Ledger Mode):** Razorpay integration is deferred until the owner finalizes billing preferences (prepaid vs. monthly postpaid). We still build `wallet_transactions` with atomic transactions and `idempotency_key` so the owner can log cash/UPI payments now and plug in Razorpay webhooks later with zero schema rewrite.
- **ADR-04 — Supabase `pg_cron` for 10:05 PM Cutoff:** Running the nightly batch job inside Supabase (`pg_cron` calling an Edge Function or protected API) costs ₹0, runs reliably every night, and keeps the Supabase Free Tier project active (preventing the 7-day inactivity pause).
- **ADR-05 — Expo Web / PWA Support (`apps/customer`):** `apps/customer` targets iOS, Android, and Web (`expo export -p web`) from a single codebase so Thane households can also test or subscribe via mobile browser without waiting on App Store/Play Store installs. Native-only APIs (storage, date pickers, haptics) must include web-safe fallbacks.

## 3. Database Schema (PostgreSQL + Drizzle in `packages/db`)
Core tables (all primary keys are `uuid`, all timestamps are `timestamptz`):
- `users`: `id`, `email` (unique), `phone` (unique, 10-digit Indian), `name`, `role` (`'customer' | 'admin'`), `wallet_balance` (`numeric(10,2)` default `0`), `is_active`, `created_at`
- `delivery_zones`: `id`, `name` (e.g., *"Ghodbunder Road"*), `pincode`, `is_serviceable`
- `addresses`: `id`, `user_id` (FK), `zone_id` (FK), `society_name`, `wing`, `flat_no`, `landmark`, `delivery_note`, `lat`, `lng`, `is_default`
- `products`: `id`, `name`, `category` (`'milk' | 'ghee' | 'butter'`), `unit_label` (`'500ml' | '1L' | '500g'`), `price` (`numeric(10,2)`), `is_subscription_eligible`, `in_stock`
- `subscriptions`: `id`, `user_id` (FK), `product_id` (FK), `address_id` (FK), `quantity` (`int`), `frequency` (`'daily' | 'alternate' | 'weekdays' | 'weekends' | 'custom'`), `custom_days` (`jsonb`), `status` (`'active' | 'paused' | 'cancelled'`), `pause_from` (`date`), `pause_to` (`date`), `start_date` (`date`)
- `subscription_overrides`: `id`, `subscription_id` (FK), `delivery_date` (`date`), `override_quantity` (`int`, `0` = skipped for that day) — *enables US-C6 one-day edits cleanly*
- `orders`: `id`, `user_id` (FK), `subscription_id` (FK nullable), `address_id` (FK), `delivery_date` (`date`), `status` (`'scheduled' | 'out_for_delivery' | 'delivered' | 'not_delivered'`), `total_amount` (`numeric(10,2)`), `proof_image_url`, `failure_reason`, `delivered_at`
- `order_items`: `id`, `order_id` (FK), `product_id` (FK), `quantity` (`int`), `unit_price` (`numeric(10,2)`)
- `wallet_transactions`: `id`, `user_id` (FK), `order_id` (FK nullable), `type` (`'credit_manual' | 'debit_delivery' | 'refund' | 'credit_razorpay'`), `amount` (`numeric(10,2)`), `idempotency_key` (unique), `payment_ref`, `note`, `created_at`

**Indexing Rule:** Add B-tree indexes on `user_id`, `delivery_date`, `status`, `zone_id`, and `pincode` across all child tables. Add a unique constraint on `(subscription_id, delivery_date)` in `orders` to prevent duplicate nightly generation.

## 4. Nightly 10:00 PM IST Cutoff & Morning Delivery Flow
```mermaid
sequenceDiagram
    participant Cron as 10:05 PM IST Scheduler (pg_cron)
    participant DB as PostgreSQL (Supabase)
    participant Ops as Owner / Delivery PWA
    participant App as Customer App

    Note over App: Customer can edit/pause tomorrow until 10:00 PM IST
    Cron->>DB: Query active subscriptions for tomorrow (exclude paused & 0-qty overrides)
    Cron->>DB: Upsert ORDERS (status='scheduled') with unique(subscription_id, delivery_date)
    Ops->>DB: Fetch 5:30 AM Loading Summary + Route List (Zone -> Society -> Wing -> Flat)
    Ops->>DB: Mark order "delivered" (+ optional doorstep photo to Supabase Storage)
    DB->>DB: Atomic TX: debit wallet_balance + insert wallet_transactions (idempotent)
    Ops-->>App: Status updates in Customer Order History & Passbook