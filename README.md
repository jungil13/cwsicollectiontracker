# CWSI Collection & Cash Accountability Tracker

A production-ready financial management and cash accountability web application built for a water services company. It tracks every peso collected, borrowed, repaid, deposited, and remaining on hand, ensuring full auditability and daily cash reconciliation.

## Tech Stack

- **Frontend:** Vue 3 (Composition API + `<script setup>`), TypeScript, Vite, Tailwind CSS
- **Database & Auth:** Supabase PostgreSQL, Row Level Security (RLS), Atomic RPC Functions, Supabase Auth, Supabase Edge Functions
- **Charts & Exports:** Chart.js (`vue-chartjs`), ExcelJS, jsPDF (`jspdf-autotable`), Lucide Icons
- **Testing:** Vitest

## Project Structure

```text
├── supabase/
│   ├── migrations/
│   │   ├── 001_initial_schema.sql           # Normalized tables, constraints, indexes
│   │   ├── 002_rls_and_rpcs.sql             # RLS policies, immutability triggers, atomic RPCs
│   │   └── 003_reconciliation_and_reversals.sql
│   └── functions/
│       └── financial-integrity-check/       # Edge Function for server-side verification
├── src/
│   ├── components/
│   │   ├── auth/LoginView.vue               # Supabase Auth + isolated Demo Mode entry
│   │   ├── layout/AppLayout.vue             # Dark navy sidebar & responsive shell
│   │   └── ui/                              # Reusable modals, badges, stat cards, toasts
│   ├── router/index.ts                      # Routes for all 9 modules
│   ├── services/
│   │   ├── financialEngine.ts               # Pure accounting formulas & validations
│   │   ├── dataStore.ts                     # Unified Production (Supabase) & Demo store
│   │   ├── demoSeed.ts                      # Isolated Demo Mode sample dataset
│   │   ├── exportService.ts                 # ExcelJS & jsPDF report/receipt generators
│   │   └── supabaseClient.ts
│   ├── types/financial.ts
│   ├── utils/formatters.ts
│   └── views/                               # All 9 application modules
└── .env.example
```

## Setup Instructions

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your Supabase project credentials:

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
VITE_APP_MODE=production
```

> **Security:** Never place `SUPABASE_SERVICE_ROLE_KEY` in frontend `.env` files. Only `VITE_SUPABASE_PUBLISHABLE_KEY` is used by the client.

### 3. Supabase Database Migrations

Run the SQL migrations in your Supabase SQL Editor (or via Supabase CLI `supabase db push`) in order:
1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_rls_and_rpcs.sql`
3. `supabase/migrations/003_reconciliation_and_reversals.sql`
4. `supabase/migrations/004_grants_and_profile_trigger.sql`

### 4. Create Authorized Cashier Account

1. In Supabase Dashboard → **Authentication → Users**, create the authorized cashier user.
2. Insert a matching row in `public.profiles`:

```sql
INSERT INTO public.profiles (id, email, full_name, role, is_active)
VALUES ('<auth-user-uuid>', 'cashier@cwsi.ph', 'Elena Reyes', 'cashier', true);
```

### 5. Deploy Edge Function (Optional)

```bash
supabase functions deploy financial-integrity-check
```

### 6. Run Locally

```bash
npm run dev
```

If `.env` is not configured, you can click **Launch Isolated Demo Mode** on the login screen to explore all 9 modules with sample data stored locally in your browser.

### 7. Run Tests & Production Build

```bash
npm test
npm run build
```

## Deployment

Build the static bundle with `npm run build` (`dist/`) and deploy to Vercel, Netlify, Cloudflare Pages, or any static web host with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` configured in the hosting provider's environment variables.
