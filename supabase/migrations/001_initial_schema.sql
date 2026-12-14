-- CWSI Collection & Cash Accountability Tracker
-- Migration 001: Core Financial Schema, Constraints, and Indexes

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. PROFILES
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'cashier' CHECK (role IN ('cashier', 'admin', 'auditor')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. SYSTEM SETTINGS (Single row configuration)
CREATE TABLE IF NOT EXISTS public.system_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  company_name TEXT NOT NULL DEFAULT 'CWSI Water Services Inc.',
  company_address TEXT NOT NULL DEFAULT '123 Waterworks Avenue, Metro Manila',
  company_phone TEXT NOT NULL DEFAULT '+63 (02) 8123-4567',
  company_tin TEXT NOT NULL DEFAULT '000-123-456-000',
  receipt_prefix TEXT NOT NULL DEFAULT 'OR',
  borrowing_prefix TEXT NOT NULL DEFAULT 'BRW',
  repayment_prefix TEXT NOT NULL DEFAULT 'REP',
  deposit_prefix TEXT NOT NULL DEFAULT 'DEP',
  reconciliation_prefix TEXT NOT NULL DEFAULT 'REC',
  opening_cash_balance NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (opening_cash_balance >= 0),
  opening_cash_date DATE NOT NULL DEFAULT CURRENT_DATE,
  updated_by UUID REFERENCES public.profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. CUSTOMERS
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_number TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  address TEXT,
  meter_number TEXT,
  contact_number TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. BORROWERS
CREATE TABLE IF NOT EXISTS public.borrowers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL UNIQUE,
  position_or_department TEXT,
  contact_number TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. ATTACHMENTS
CREATE TABLE IF NOT EXISTS public.attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size >= 0),
  storage_path TEXT NOT NULL,
  public_url TEXT,
  entity_table TEXT NOT NULL,
  entity_id UUID,
  uploaded_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. COLLECTIONS
CREATE TABLE IF NOT EXISTS public.collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number TEXT NOT NULL UNIQUE,
  customer_id UUID REFERENCES public.customers(id),
  customer_account_number TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  payment_datetime TIMESTAMPTZ NOT NULL DEFAULT now(),
  billing_period TEXT NOT NULL,
  payment_type TEXT NOT NULL CHECK (payment_type IN ('Water Bill', 'Reconnection Fee', 'Installation Fee', 'Other')),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'Bank Transfer', 'Other')),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  cashier_name TEXT NOT NULL,
  remarks TEXT,
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  reversal_reason TEXT,
  reversed_at TIMESTAMPTZ,
  reversed_by UUID REFERENCES public.profiles(id),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. CASH BORROWINGS
CREATE TABLE IF NOT EXISTS public.cash_borrowings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  borrowing_number TEXT NOT NULL UNIQUE,
  borrower_id UUID REFERENCES public.borrowers(id),
  borrower_name TEXT NOT NULL,
  borrowed_datetime TIMESTAMPTZ NOT NULL DEFAULT now(),
  original_amount NUMERIC(12, 2) NOT NULL CHECK (original_amount > 0),
  amount_repaid NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (amount_repaid >= 0),
  purpose TEXT NOT NULL,
  expected_repayment_date DATE NOT NULL,
  released_by TEXT NOT NULL,
  approval_status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (approval_status IN ('pending_approval', 'approved', 'rejected')),
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  approval_notes TEXT,
  acknowledgement_ref TEXT,
  acknowledgement_attachment_id UUID REFERENCES public.attachments(id),
  status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('pending_approval', 'outstanding', 'partially_paid', 'fully_paid', 'overdue', 'rejected', 'reversed')),
  remarks TEXT,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. CASH REPAYMENTS
CREATE TABLE IF NOT EXISTS public.cash_repayments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repayment_number TEXT NOT NULL UNIQUE,
  borrowing_id UUID NOT NULL REFERENCES public.cash_borrowings(id),
  borrower_id UUID REFERENCES public.borrowers(id),
  borrower_name TEXT NOT NULL,
  repayment_datetime TIMESTAMPTZ NOT NULL DEFAULT now(),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  overpayment_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (overpayment_amount >= 0),
  overpayment_notes TEXT,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'Bank Transfer', 'Other')),
  received_by TEXT NOT NULL,
  remarks TEXT,
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. BANK DEPOSITS
CREATE TABLE IF NOT EXISTS public.bank_deposits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deposit_number TEXT NOT NULL UNIQUE,
  deposit_date DATE NOT NULL,
  collection_period TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  deposit_slip_number TEXT NOT NULL,
  deposited_by TEXT NOT NULL,
  slip_attachment_id UUID REFERENCES public.attachments(id),
  remarks TEXT,
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. CASH SESSIONS
CREATE TABLE IF NOT EXISTS public.cash_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_date DATE NOT NULL UNIQUE,
  opening_cash NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  opened_by UUID REFERENCES public.profiles(id),
  closed_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ
);

-- 11. CASH RECONCILIATIONS
CREATE TABLE IF NOT EXISTS public.cash_reconciliations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reconciliation_number TEXT NOT NULL UNIQUE,
  reconciliation_date DATE NOT NULL,
  opening_cash NUMERIC(12, 2) NOT NULL,
  total_cash_collections NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  total_cash_repayments NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  total_cash_releases NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  total_bank_deposits NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  other_cash_inflows NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  other_cash_outflows NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  expected_cash NUMERIC(12, 2) NOT NULL,
  actual_cash_counted NUMERIC(12, 2) NOT NULL CHECK (actual_cash_counted >= 0),
  discrepancy NUMERIC(12, 2) NOT NULL,
  discrepancy_explanation TEXT,
  attachment_id UUID REFERENCES public.attachments(id),
  reconciled_by TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'pending_review' CHECK (review_status IN ('pending_review', 'reviewed', 'resolved')),
  review_notes TEXT,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 12. CASH LEDGER (Append-only physical cash accountability ledger)
CREATE TABLE IF NOT EXISTS public.cash_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_number TEXT NOT NULL UNIQUE,
  transaction_datetime TIMESTAMPTZ NOT NULL DEFAULT now(),
  reference_number TEXT NOT NULL,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN (
    'opening_balance',
    'customer_collection',
    'cash_borrowing',
    'borrowing_repayment',
    'bank_deposit',
    'other_cash_inflow',
    'other_cash_outflow',
    'reversal'
  )),
  source_table TEXT NOT NULL,
  source_id UUID,
  description TEXT NOT NULL,
  cash_in NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (cash_in >= 0),
  cash_out NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (cash_out >= 0),
  running_balance NUMERIC(12, 2) NOT NULL,
  related_party TEXT,
  recorded_by TEXT NOT NULL,
  is_reversal BOOLEAN NOT NULL DEFAULT false,
  reversed_entry_id UUID REFERENCES public.cash_ledger(id),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 13. AUDIT LOGS (Append-only)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action TEXT NOT NULL,
  entity_table TEXT NOT NULL,
  entity_id UUID,
  reference_number TEXT,
  actor_id UUID REFERENCES public.profiles(id),
  actor_name TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- INDEXES
CREATE INDEX IF NOT EXISTS idx_collections_datetime ON public.collections(payment_datetime DESC);
CREATE INDEX IF NOT EXISTS idx_collections_account ON public.collections(customer_account_number);
CREATE INDEX IF NOT EXISTS idx_collections_status ON public.collections(status);
CREATE INDEX IF NOT EXISTS idx_borrowings_status ON public.cash_borrowings(status);
CREATE INDEX IF NOT EXISTS idx_borrowings_due_date ON public.cash_borrowings(expected_repayment_date);
CREATE INDEX IF NOT EXISTS idx_repayments_borrowing ON public.cash_repayments(borrowing_id);
CREATE INDEX IF NOT EXISTS idx_deposits_date ON public.bank_deposits(deposit_date DESC);
CREATE INDEX IF NOT EXISTS idx_reconciliations_date ON public.cash_reconciliations(reconciliation_date DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_datetime ON public.cash_ledger(transaction_datetime ASC, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_ledger_ref ON public.cash_ledger(reference_number);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON public.audit_logs(entity_table, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON public.audit_logs(created_at DESC);

-- Seed default settings row
INSERT INTO public.system_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
