# STATUS.md — Live Project Handoff

**Last Updated:** 2026-12-29
**Current Phase:** Phase 1 Complete — Ready for Staging/Vercel Deploy & Owner UAT

## Completed
- [x] Finalized SRS, free-tier architecture, brand design tokens, and monorepo blueprint.
- [x] Created instruction files (`AGENTS.md`, `DESIGN.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `STATUS.md`).
- [x] Initialized Turborepo + `pnpm` monorepo (`apps/customer`, `apps/ops`, `packages/db` as `@athang/db`, `packages/shared` as `@athang/shared`), `.npmrc` (`node-linker=hoisted`), `.env.example`, and verified `pnpm typecheck` & `pnpm lint`.
- [x] Configured Drizzle ORM schema + indexes in `@athang/db` (9 tables, `users.phone` nullable+unique, explicit `users.id` UUID) and applied migration `init_athang_schema` to Supabase (`mcwmumgookyyzfnulvpy`).
- [x] Enabled default-deny RLS on all 9 public tables (`enable_rls_and_seed_unique_indexes`), created idempotent `packages/db/src/seed.ts`, and seeded 3 Thane delivery zones + 7 A2 dairy SKUs.
- [x] Phase 0 Step 4: Configured `DESIGN.md` Tailwind/NativeWind theme tokens, `Inter` / `Playfair Display` / `Great Vibes` fonts, and `lucide-react` / `lucide-react-native` in `apps/ops` and `apps/customer` (verified `pnpm typecheck` & `pnpm lint`).
- [x] Added Expo Web / PWA compatibility rules to `AGENTS.md` (Section 4 Rule 7) and `ARCHITECTURE.md` (`ADR-05`).
- [x] Phase 1 Step 1: Added `@athang/shared` Zod schemas (`pincodeSchema`, `addressInputSchema`, `updateMeSchema`), per-request cookie + Bearer `requireAuth()` / `requireAdmin()` guards, `GET/PATCH /api/me`, `GET /api/serviceability`, `GET /api/products`, `ALLOWED_ORIGINS` CORS helper, and 6 Vitest auth/RBAC tests (verified `typecheck`, `lint`, and `vitest run`).
- [x] Phase 1 Step 2: Configured root `.env.local` loading (`apps/ops/next.config.ts` via `loadEnvConfig`, `apps/customer/app.config.ts` exposing only `EXPO_PUBLIC_*`), installed `@supabase/supabase-js`, `@react-native-async-storage/async-storage`, `expo-secure-store`, `expo-constants`, `react-native-web@~0.19.13`, `react-dom@18.3.1`, `query-string@^7.1.3` in `apps/customer`, and implemented web-safe `storage.ts`, `supabase.ts`, `api.ts`, `auth-context.tsx`, `login.tsx`, `onboarding.tsx`, and route-guarded `index.tsx` (verified `expo export -p web`, `pnpm -r typecheck`, `pnpm -r lint`, and `pnpm --filter ops test`).
- [x] Phase 1 Step 3: Implemented pure IST (`+05:30`) cutoff & schedule engine in `@athang/shared` (`packages/shared/src/ist.ts`), subscription/override Zod schemas, `GET/POST /api/subscriptions`, `PATCH/DELETE /api/subscriptions/[id]`, `PUT /api/subscriptions/[id]/override`, and 14 deterministic Vitest cutoff/schedule tests (20/20 total tests passing; verified `pnpm -r typecheck` & `pnpm -r lint`).
- [x] Phase 1 Step 4: Implemented Customer App navigation shell & core screens (`(tabs)/_layout.tsx`, Home `(tabs)/index.tsx` with 7-day strip + IST greeting + override stepper, My Milk Plan `(tabs)/plan.tsx` with expandable `S M T W T F S` custom days + `WebSafeDatePickerModal`, Shop `(tabs)/shop.tsx`, Product Detail `product/[category].tsx`, Account `(tabs)/account.tsx`, Passbook `passbook.tsx`), removed duplicate root `app/index.tsx`, and refined mid-vacation `pauseTo` extension / locked-date pause guards in `PATCH /api/subscriptions/[id]` (verified `expo export -p web`, `pnpm -r typecheck`, `pnpm -r lint`, and `pnpm --filter ops test`).
- [x] Phase 1 Step 5: Implemented idempotent order generation (`apps/ops/src/lib/order-generator.ts` with integer paise arithmetic), `orderIssueReasonSchema` / `generateOrdersSchema` / `updateOrderStatusSchema` in `@athang/shared`, `POST /api/cron/generate-orders` (SHA-256 + `timingSafeEqual` `CRON_SECRET`), `POST /api/admin/orders/generate`, `GET /api/admin/orders` (natural-sorted route stops + `loadSummary` + status counts), `PATCH /api/admin/orders/[id]/status` (row lock + atomic single-charge `wallet_transactions` debit), and 8 Vitest order/ledger tests (28/28 total tests passing; verified `pnpm -r typecheck` & `pnpm -r lint`).
- [x] Phase 1 Step 6: Implemented `apps/ops` Owner Morning Route PWA (`src/lib/supabase/browser.ts`, `src/middleware.ts`, `src/app/login/page.tsx`, `src/app/auth/callback/route.ts`, `src/app/page.tsx` server guard, `MorningRouteShell.tsx`, `IssueBottomSheet.tsx`, `manifest.ts` with `192×192` / `512×512` / maskable PNG icons, `POST /api/admin/orders/upload-proof` returning signed URLs from private `delivery-proofs` Supabase bucket, isolated pnpm `node_modules` in `.npmrc` + single `@athang/db` `drizzle-orm` re-exports). Verified `pnpm --filter ops build`, `pnpm --filter customer exec expo export -p web`, `pnpm -r typecheck`, `pnpm -r lint`, and 34/34 Vitest tests.
- [x] Phase 1 Step 7 (Deploy Prep): Created private `delivery-proofs` Supabase Storage bucket (`public: false`, 4 MB limit, JPEG/PNG/WebP, default-deny RLS) and documented the `16:35 UTC` (`22:05 IST`) `pg_cron` + `pg_net` Vault SQL in `docs/vercel-deploy.md` (deferred live scheduling until Vercel deploy).
- [x] Phase 1 Step 8 (Production, Customers, Live Passbook & Google Sign-In): Implemented `GET /api/admin/customers`, `POST /api/admin/ledger/credit` (idempotent paise-validated manual Cash/UPI credits), `GET /api/me/transactions` (strictly `dbUser.id`-scoped), `ProductionTab.tsx` (milk-only liters + zone breakdown), `CustomersTab.tsx` (modal-scoped `idempotencyKey`), live `apps/customer/app/passbook.tsx`, Google Sign-In (`ADR-02`) on both `apps/ops` (`/auth/callback` with safe `?next=` + `x-forwarded-host`) and `apps/customer` (`expo-web-browser` + `expo-linking` + web `redirectTo`), and 5 Vitest ledger/scoping tests (39/39 total tests, `next build`, `expo export -p web`, `typecheck`, and `lint` all passing).

## In Progress
- [ ] Phase 1: Core Auth, Shared Schemas & UI Screens (applying the 4 Stitch adjustments: remove duplicate `6:00 AM` on Customer Home card, expand M–S day chips on Custom Days tap, wrap Onboarding in `KeyboardAvoidingView`, and wire Owner Route Issue button to a 3-reason bottom sheet).

## Open Decisions / Waiting on Owner
- [ ] Final billing model preference (Prepaid Wallet vs. Monthly Postpaid) before enabling Phase 2 Razorpay.
- [ ] Exact list of serviceable Thane societies & pincodes for initial DB seed.
- [ ] Exact INR pricing for A2 Milk (500ml/1L), A2 Desi Ghee, and A2 White Butter.

## Known Bugs / Tech Debt
- None. (Run `docs/vercel-deploy.md` `pg_cron` SQL after deploying `apps/ops` to Vercel.)

## Next Session Starter Prompt
> "Read AGENTS.md, DESIGN.md, and STATUS.md. Let's execute Phase 0 Step 4: propose the Tailwind/NativeWind design tokens and font setup in apps/ops and apps/customer for approval."