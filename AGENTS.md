# AGENTS.md — Athang Dairy Farm Platform

## 1. Project Purpose
Mobile-first A2 dairy subscription, customer database, and morning delivery platform for **Athang Dairy Farm** (Thane & nearby areas: Pure A2 Milk, A2 Desi Ghee, A2 White Butter).
- **Current Stage:** Early-stage MVP for a small initial customer base. Priority is clean customer data collection, frictionless milk subscription management, and a unified Owner/Delivery Ops tool.
- **Payments Status:** Online payment gateway (Razorpay) is **ON HOLD** pending owner approval. Build the database ledger and UI for manual cash/UPI tracking first, keeping the schema 100% ready for Razorpay later.

## 2. Locked Tech Stack (Do Not Swap Without Approval)
- **Monorepo:** Turborepo + `pnpm` workspaces
- **Customer App (`apps/customer`):** React Native (Expo, Expo Router, TypeScript, NativeWind)
- **Owner & Ops App (`apps/ops`):** Next.js (App Router, TypeScript, Tailwind CSS, `shadcn/ui`) — serves as the Mobile-First Owner/Delivery PWA, Admin Dashboard, and shared REST API
- **Database & Auth (`packages/db`):** Supabase (PostgreSQL Free Tier, Storage, Auth) + Drizzle ORM
- **Shared Logic (`packages/shared`):** Zod validation schemas, TypeScript types, IST (`Asia/Kolkata`) cutoff utilities
- **Testing:** Vitest (unit/integration for critical logic) + Playwright (Owner/Ops E2E)

## 3. Standard Commands
- Install: `pnpm install`
- Dev (all): `pnpm dev`
- Dev (ops/API only): `pnpm --filter ops dev`
- Dev (customer app): `pnpm --filter customer start`
- Typecheck: `pnpm typecheck`
- Lint: `pnpm lint`
- Test: `pnpm test`
- DB Generate & Push: `pnpm --filter @athang/db generate && pnpm --filter @athang/db push`

## 4. Core Engineering & Workflow Rules
1. **Plan Before Coding:** For any non-trivial task, outline the goal, list the exact files you will create/modify, and wait for approval. If a change touches more than 5 files, propose splitting it into smaller steps.
2. **Strict Scope:** Only modify files required for the current task. Never refactor, rename, or "tidy" unrelated working code. Never install new npm packages without asking first.
3. **The 3-Strike Rule:** If 3 consecutive attempts to fix an error fail, **STOP**. Summarize what is known vs. unknown, revert broken edits, and propose a different root-cause approach. No band-aid workarounds.
4. **IST Timezone Discipline:** All daily cutoffs (10:00 PM) and delivery dates MUST be calculated in `Asia/Kolkata` (IST), never server UTC.
5. **UI & API Completeness:** Never ship a bare happy path. Every form and action must include Zod validation, loading states/skeletons, clear error messages, empty states, and double-tap/double-submit prevention.
6. **Tests on Critical Logic:** Automated Vitest tests are mandatory for:
   - 10:00 PM cutoff & vacation-pause date calculations
   - Atomic ledger/wallet debits & credits (idempotency + no double charges)
   - Role-Based Access Control (RBAC) guards
7. **Expo Web / PWA Compatibility (`apps/customer`):** All customer screens and utilities must build cleanly via `expo export -p web` without native-only crashes. Use web-safe storage (e.g. `Platform.OS === 'web'` fallback to `localStorage` instead of `SecureStore`-only) and web-compatible date/time pickers.

## 5. Security & Data Guardrails (Default-Deny)
- **No Hardcoded Secrets:** All Supabase keys, DB URLs, and cron secrets live strictly in `.env.local` (never committed).
- **Strict RBAC:** Every API route under `/api/ops/*` or `/api/admin/*` must verify `role === 'admin'` server-side. Customers can only read/write their own rows.
- **Database & RLS:** Every column referenced in a Supabase RLS policy or foreign key MUST have a database index.
- **Atomic Ledger:** Any balance change in `wallet_transactions` MUST run inside a PostgreSQL transaction with an `idempotency_key`.

## 6. Reference Docs & Context Hygiene
- Read `DESIGN.md` before writing any UI component or screen.
- Read `ARCHITECTURE.md` before changing database tables, auth, or API routes.
- Read `ROADMAP.md` to pick the next task.
- **Before finishing any feature:**
  1. Run a self-review: *"What breaks if 50 Thane households use this at 9:55 PM tomorrow?"*
  2. Ensure zero TypeScript and linter errors.
  3. Update `STATUS.md` with what was completed and any open issues.
  4. Provide a concise 3-step manual test checklist.