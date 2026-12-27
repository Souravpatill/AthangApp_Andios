# ROADMAP.md — Athang Dairy Farm

## Phase 0: Foundation & Setup
- [ ] Initialize Turborepo (`pnpm`) with `apps/customer`, `apps/ops`, `packages/db`, `packages/shared`.
- [ ] Connect Supabase project, configure Drizzle ORM, push initial schema + indexes.
- [ ] Seed Thane delivery zones/pincodes and initial A2 products (Milk 500ml/1L, Ghee 500g/1kg, White Butter 250g/500g/1kg).
- [ ] Set up `DESIGN.md` Tailwind/NativeWind tokens and fonts in both apps.

## Phase 1: MVP Launch (First 10–100 Thane Households)
### Customer Mobile App (`apps/customer`)
- [ ] **US-C1:** Free Auth (Supabase Email OTP + Google Sign-In) + mandatory 10-digit WhatsApp/mobile capture.
- [ ] **US-C2:** Thane pincode/society serviceability check + full address & delivery note (*"Hang on door hook, don't ring bell"*).
- [ ] **US-C3:** Product catalog (Pure A2 Milk, Ghee, Butter with Kankrej cow details & nutrition).
- [ ] **US-C4 & US-C5:** Start recurring A2 Milk subscription (Daily, Alternate, Weekdays/Weekends, Custom Days).
- [ ] **US-C6 & US-C7:** Modify/skip tomorrow before 10:00 PM IST + one-tap Vacation Pause date range.
- [ ] **US-C10 (Ledger View):** View current balance/monthly dues and transaction passbook.
- [ ] **US-C12:** Report delivery/quality issue from order detail screen.

### Owner / Ops PWA (`apps/ops`)
- [ ] **US-A2:** Nightly 10:05 PM IST `pg_cron` job + Daily Production & Loading Summary (total liters/kg).
- [ ] **US-D1 to US-D4:** Mobile-first Morning Route Checklist sorted by `Zone -> Society -> Wing -> Flat`, visible delivery notes, one-tap "Delivered" (optional doorstep photo) or "Not Delivered" (mandatory reason).
- [ ] **US-A1:** Searchable Customer Database (filter by name, phone, society, active/paused, balance).
- [ ] **US-A3 & US-A5:** Manage delivery zones/societies and product prices/stock.
- [ ] **US-A4:** Manual wallet/ledger credit (record cash/UPI received) and refunds with audit notes.
- [ ] Basic Owner Analytics: Daily liters delivered, active vs. paused subscribers, total pending dues.

### Critical Automated Tests (Phase 1 Gate)
- [ ] Vitest suite: 10:00 PM IST cutoff edge cases, vacation pause overlap, alternate-day math.
- [ ] Vitest suite: Idempotent nightly order generation & atomic delivery debit (no double charge).
- [ ] Vitest suite: RBAC rejection when a customer token hits `/api/ops/*`.

## Phase 2: Payments & Growth (After Owner Payment Sign-Off)
- [ ] **US-C8 & US-C9:** Razorpay UPI/Card wallet recharge + verified idempotent webhooks.
- [ ] **US-C11:** Automated Push (FCM) / WhatsApp alerts ("Out for Delivery", "Delivered", Low Balance).
- [ ] One-time Ghee & Butter ordering flow + referral/trial offers.
- [ ] Optional upgrade to SMS/WhatsApp OTP (MSG91).

## Phase 3: Scale
- [ ] Dedicated Delivery Partner Expo app with offline-first route caching (for hired riders).
- [ ] UPI AutoPay, GPS route optimization, reusable glass bottle return tracking.