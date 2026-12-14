-- CWSI Collection & Cash Accountability Tracker
-- Migration 002: Row Level Security, Immutability Triggers, and Atomic Financial RPCs

-- ==========================================
-- 1. ENABLE ROW LEVEL SECURITY ON ALL TABLES
-- ==========================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.borrowers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_borrowings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_repayments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper function to check active authenticated user
CREATE OR REPLACE FUNCTION public.is_authorized_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_active = true
  );
$$;

-- Profiles policies
CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_authorized_user());
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id);

-- Operational tables: authorized active users can read; writes go through controlled RPCs or authenticated inserts
CREATE POLICY "Authorized read system_settings" ON public.system_settings
  FOR SELECT USING (public.is_authorized_user());
CREATE POLICY "Authorized update system_settings" ON public.system_settings
  FOR UPDATE USING (public.is_authorized_user());

CREATE POLICY "Authorized read customers" ON public.customers
  FOR SELECT USING (public.is_authorized_user());
CREATE POLICY "Authorized insert customers" ON public.customers
  FOR INSERT WITH CHECK (public.is_authorized_user());
CREATE POLICY "Authorized update customers" ON public.customers
  FOR UPDATE USING (public.is_authorized_user());

CREATE POLICY "Authorized read borrowers" ON public.borrowers
  FOR SELECT USING (public.is_authorized_user());
CREATE POLICY "Authorized insert borrowers" ON public.borrowers
  FOR INSERT WITH CHECK (public.is_authorized_user());
CREATE POLICY "Authorized update borrowers" ON public.borrowers
  FOR UPDATE USING (public.is_authorized_user());

CREATE POLICY "Authorized read attachments" ON public.attachments
  FOR SELECT USING (public.is_authorized_user());
CREATE POLICY "Authorized insert attachments" ON public.attachments
  FOR INSERT WITH CHECK (public.is_authorized_user());

CREATE POLICY "Authorized read collections" ON public.collections
  FOR SELECT USING (public.is_authorized_user());
CREATE POLICY "Authorized read borrowings" ON public.cash_borrowings
  FOR SELECT USING (public.is_authorized_user());
CREATE POLICY "Authorized read repayments" ON public.cash_repayments
  FOR SELECT USING (public.is_authorized_user());
CREATE POLICY "Authorized read deposits" ON public.bank_deposits
  FOR SELECT USING (public.is_authorized_user());
CREATE POLICY "Authorized read sessions" ON public.cash_sessions
  FOR SELECT USING (public.is_authorized_user());
CREATE POLICY "Authorized read reconciliations" ON public.cash_reconciliations
  FOR SELECT USING (public.is_authorized_user());
CREATE POLICY "Authorized read ledger" ON public.cash_ledger
  FOR SELECT USING (public.is_authorized_user());
CREATE POLICY "Authorized read audit_logs" ON public.audit_logs
  FOR SELECT USING (public.is_authorized_user());

-- ==========================================
-- 2. IMMUTABILITY & ACCOUNTABILITY TRIGGERS
-- ==========================================
CREATE OR REPLACE FUNCTION public.prevent_financial_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Permanent deletion of posted financial records (%) is prohibited. Use a reversal transaction instead.', TG_TABLE_NAME;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Cash ledger entries are immutable and cannot be edited or deleted.';
END;
$$;

CREATE TRIGGER trg_no_delete_collections BEFORE DELETE ON public.collections FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_delete();
CREATE TRIGGER trg_no_delete_borrowings BEFORE DELETE ON public.cash_borrowings FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_delete();
CREATE TRIGGER trg_no_delete_repayments BEFORE DELETE ON public.cash_repayments FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_delete();
CREATE TRIGGER trg_no_delete_deposits BEFORE DELETE ON public.bank_deposits FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_delete();
CREATE TRIGGER trg_no_delete_reconciliations BEFORE DELETE ON public.cash_reconciliations FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_delete();
CREATE TRIGGER trg_immutable_ledger BEFORE UPDATE OR DELETE ON public.cash_ledger FOR EACH ROW EXECUTE FUNCTION public.prevent_ledger_mutation();
CREATE TRIGGER trg_immutable_audit BEFORE UPDATE OR DELETE ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.prevent_ledger_mutation();

-- ==========================================
-- 3. HELPER: CURRENT PHYSICAL CASH BALANCE
-- ==========================================
CREATE OR REPLACE FUNCTION public.get_current_cash_balance()
RETURNS NUMERIC(12, 2)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
AS $$
DECLARE
  v_opening NUMERIC(12, 2);
  v_net_ledger NUMERIC(12, 2);
BEGIN
  SELECT COALESCE(opening_cash_balance, 0) INTO v_opening FROM public.system_settings WHERE id = 1;
  SELECT COALESCE(SUM(cash_in - cash_out), 0) INTO v_net_ledger FROM public.cash_ledger;
  RETURN ROUND(v_opening + v_net_ledger, 2);
END;
$$;

-- ==========================================
-- 4. ATOMIC FINANCIAL POSTING RPCS
-- ==========================================

-- 4A. Post Customer Collection
CREATE OR REPLACE FUNCTION public.rpc_post_collection(
  p_receipt_number TEXT,
  p_customer_account_number TEXT,
  p_customer_name TEXT,
  p_payment_datetime TIMESTAMPTZ,
  p_billing_period TEXT,
  p_payment_type TEXT,
  p_payment_method TEXT,
  p_amount NUMERIC(12, 2),
  p_cashier_name TEXT,
  p_remarks TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_col_id UUID;
  v_customer_id UUID;
  v_new_balance NUMERIC(12, 2);
  v_entry_num TEXT;
BEGIN
  IF NOT public.is_authorized_user() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Collection amount must be greater than zero.';
  END IF;

  -- Upsert customer by account_number
  INSERT INTO public.customers (account_number, full_name)
  VALUES (p_customer_account_number, p_customer_name)
  ON CONFLICT (account_number) DO UPDATE SET full_name = EXCLUDED.full_name, updated_at = now()
  RETURNING id INTO v_customer_id;

  INSERT INTO public.collections (
    receipt_number, customer_id, customer_account_number, customer_name,
    payment_datetime, billing_period, payment_type, payment_method,
    amount, cashier_name, remarks, status, created_by
  ) VALUES (
    p_receipt_number, v_customer_id, p_customer_account_number, p_customer_name,
    p_payment_datetime, p_billing_period, p_payment_type, p_payment_method,
    p_amount, p_cashier_name, p_remarks, 'posted', auth.uid()
  )
  RETURNING id INTO v_col_id;

  -- Only Cash payments affect physical cash on hand
  IF p_payment_method = 'Cash' THEN
    v_new_balance := public.get_current_cash_balance() + p_amount;
    v_entry_num := 'LED-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(v_col_id::text, 1, 4);

    INSERT INTO public.cash_ledger (
      entry_number, transaction_datetime, reference_number, transaction_type,
      source_table, source_id, description, cash_in, cash_out, running_balance,
      related_party, recorded_by, created_by
    ) VALUES (
      v_entry_num, p_payment_datetime, p_receipt_number, 'customer_collection',
      'collections', v_col_id,
      'Customer ' || p_payment_type || ' (' || p_billing_period || ')',
      p_amount, 0.00, v_new_balance,
      p_customer_name || ' (' || p_customer_account_number || ')',
      p_cashier_name, auth.uid()
    );
  END IF;

  INSERT INTO public.audit_logs (action, entity_table, entity_id, reference_number, actor_id, actor_name, details)
  VALUES (
    'POST_COLLECTION', 'collections', v_col_id, p_receipt_number, auth.uid(), p_cashier_name,
    jsonb_build_object('amount', p_amount, 'method', p_payment_method, 'type', p_payment_type)
  );

  RETURN jsonb_build_object('id', v_col_id, 'receipt_number', p_receipt_number);
END;
$$;

-- 4B. Release Approved Cash Borrowing
CREATE OR REPLACE FUNCTION public.rpc_release_borrowing(
  p_borrowing_number TEXT,
  p_borrower_name TEXT,
  p_borrowed_datetime TIMESTAMPTZ,
  p_original_amount NUMERIC(12, 2),
  p_purpose TEXT,
  p_expected_repayment_date DATE,
  p_released_by TEXT,
  p_approved_by TEXT,
  p_approval_notes TEXT,
  p_acknowledgement_ref TEXT,
  p_remarks TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_brw_id UUID;
  v_borrower_id UUID;
  v_current_cash NUMERIC(12, 2);
  v_new_balance NUMERIC(12, 2);
  v_entry_num TEXT;
BEGIN
  IF NOT public.is_authorized_user() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_original_amount <= 0 THEN
    RAISE EXCEPTION 'Borrowing amount must be greater than zero.';
  END IF;

  IF COALESCE(trim(p_approved_by), '') = '' OR COALESCE(trim(p_acknowledgement_ref), '') = '' THEN
    RAISE EXCEPTION 'Documented approval and borrower acknowledgement are required before releasing cash.';
  END IF;

  v_current_cash := public.get_current_cash_balance();
  IF p_original_amount > v_current_cash THEN
    RAISE EXCEPTION 'Insufficient physical cash on hand (Available: %, Requested: %).', v_current_cash, p_original_amount;
  END IF;

  INSERT INTO public.borrowers (full_name)
  VALUES (p_borrower_name)
  ON CONFLICT (full_name) DO UPDATE SET updated_at = now()
  RETURNING id INTO v_borrower_id;

  INSERT INTO public.cash_borrowings (
    borrowing_number, borrower_id, borrower_name, borrowed_datetime,
    original_amount, amount_repaid, purpose, expected_repayment_date,
    released_by, approval_status, approved_by, approved_at, approval_notes,
    acknowledgement_ref, status, remarks, created_by
  ) VALUES (
    p_borrowing_number, v_borrower_id, p_borrower_name, p_borrowed_datetime,
    p_original_amount, 0.00, p_purpose, p_expected_repayment_date,
    p_released_by, 'approved', p_approved_by, now(), p_approval_notes,
    p_acknowledgement_ref, 'outstanding', p_remarks, auth.uid()
  )
  RETURNING id INTO v_brw_id;

  v_new_balance := v_current_cash - p_original_amount;
  v_entry_num := 'LED-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(v_brw_id::text, 1, 4);

  INSERT INTO public.cash_ledger (
    entry_number, transaction_datetime, reference_number, transaction_type,
    source_table, source_id, description, cash_in, cash_out, running_balance,
    related_party, recorded_by, created_by
  ) VALUES (
    v_entry_num, p_borrowed_datetime, p_borrowing_number, 'cash_borrowing',
    'cash_borrowings', v_brw_id,
    'Cash Borrowing Released: ' || p_purpose,
    0.00, p_original_amount, v_new_balance,
    p_borrower_name, p_released_by, auth.uid()
  );

  INSERT INTO public.audit_logs (action, entity_table, entity_id, reference_number, actor_id, actor_name, details)
  VALUES (
    'RELEASE_BORROWING', 'cash_borrowings', v_brw_id, p_borrowing_number, auth.uid(), p_released_by,
    jsonb_build_object('amount', p_original_amount, 'borrower', p_borrower_name, 'approved_by', p_approved_by)
  );

  RETURN jsonb_build_object('id', v_brw_id, 'borrowing_number', p_borrowing_number);
END;
$$;

-- 4C. Post Borrowing Repayment
CREATE OR REPLACE FUNCTION public.rpc_post_repayment(
  p_repayment_number TEXT,
  p_borrowing_id UUID,
  p_repayment_datetime TIMESTAMPTZ,
  p_amount NUMERIC(12, 2),
  p_payment_method TEXT,
  p_received_by TEXT,
  p_overpayment_notes TEXT DEFAULT NULL,
  p_remarks TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_rep_id UUID;
  v_brw RECORD;
  v_remaining NUMERIC(12, 2);
  v_overpay NUMERIC(12, 2) := 0.00;
  v_applied NUMERIC(12, 2);
  v_new_repaid NUMERIC(12, 2);
  v_new_status TEXT;
  v_new_balance NUMERIC(12, 2);
  v_entry_num TEXT;
BEGIN
  IF NOT public.is_authorized_user() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_brw FROM public.cash_borrowings WHERE id = p_borrowing_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Borrowing record not found.';
  END IF;

  IF v_brw.status IN ('fully_paid', 'rejected', 'reversed', 'pending_approval') THEN
    RAISE EXCEPTION 'Cannot post repayment for borrowing in status: %', v_brw.status;
  END IF;

  v_remaining := v_brw.original_amount - v_brw.amount_repaid;
  IF p_amount > v_remaining THEN
    IF COALESCE(trim(p_overpayment_notes), '') = '' THEN
      RAISE EXCEPTION 'Repayment amount (%) exceeds remaining balance (%). Documented overpayment reason is required.', p_amount, v_remaining;
    END IF;
    v_overpay := p_amount - v_remaining;
    v_applied := v_remaining;
  ELSE
    v_applied := p_amount;
  END IF;

  v_new_repaid := v_brw.amount_repaid + v_applied;
  IF v_new_repaid >= v_brw.original_amount THEN
    v_new_status := 'fully_paid';
  ELSE
    v_new_status := 'partially_paid';
  END IF;

  INSERT INTO public.cash_repayments (
    repayment_number, borrowing_id, borrower_id, borrower_name,
    repayment_datetime, amount, overpayment_amount, overpayment_notes,
    payment_method, received_by, remarks, status, created_by
  ) VALUES (
    p_repayment_number, p_borrowing_id, v_brw.borrower_id, v_brw.borrower_name,
    p_repayment_datetime, p_amount, v_overpay, p_overpayment_notes,
    p_payment_method, p_received_by, p_remarks, 'posted', auth.uid()
  )
  RETURNING id INTO v_rep_id;

  UPDATE public.cash_borrowings
  SET amount_repaid = v_new_repaid, status = v_new_status
  WHERE id = p_borrowing_id;

  IF p_payment_method = 'Cash' THEN
    v_new_balance := public.get_current_cash_balance() + p_amount;
    v_entry_num := 'LED-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(v_rep_id::text, 1, 4);

    INSERT INTO public.cash_ledger (
      entry_number, transaction_datetime, reference_number, transaction_type,
      source_table, source_id, description, cash_in, cash_out, running_balance,
      related_party, recorded_by, created_by
    ) VALUES (
      v_entry_num, p_repayment_datetime, p_repayment_number, 'borrowing_repayment',
      'cash_repayments', v_rep_id,
      'Borrowing Repayment for ' || v_brw.borrowing_number,
      p_amount, 0.00, v_new_balance,
      v_brw.borrower_name, p_received_by, auth.uid()
    );
  END IF;

  INSERT INTO public.audit_logs (action, entity_table, entity_id, reference_number, actor_id, actor_name, details)
  VALUES (
    'POST_REPAYMENT', 'cash_repayments', v_rep_id, p_repayment_number, auth.uid(), p_received_by,
    jsonb_build_object('borrowing_number', v_brw.borrowing_number, 'amount', p_amount, 'overpayment', v_overpay)
  );

  RETURN jsonb_build_object('id', v_rep_id, 'repayment_number', p_repayment_number, 'new_borrowing_status', v_new_status);
END;
$$;

-- 4D. Post Bank Deposit
CREATE OR REPLACE FUNCTION public.rpc_post_bank_deposit(
  p_deposit_number TEXT,
  p_deposit_date DATE,
  p_collection_period TEXT,
  p_bank_name TEXT,
  p_amount NUMERIC(12, 2),
  p_deposit_slip_number TEXT,
  p_deposited_by TEXT,
  p_remarks TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_dep_id UUID;
  v_current_cash NUMERIC(12, 2);
  v_new_balance NUMERIC(12, 2);
  v_entry_num TEXT;
BEGIN
  IF NOT public.is_authorized_user() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Deposit amount must be greater than zero.';
  END IF;

  v_current_cash := public.get_current_cash_balance();
  IF p_amount > v_current_cash THEN
    RAISE EXCEPTION 'Bank deposit amount (%) exceeds available physical cash (%).', p_amount, v_current_cash;
  END IF;

  INSERT INTO public.bank_deposits (
    deposit_number, deposit_date, collection_period, bank_name,
    amount, deposit_slip_number, deposited_by, remarks, status, created_by
  ) VALUES (
    p_deposit_number, p_deposit_date, p_collection_period, p_bank_name,
    p_amount, p_deposit_slip_number, p_deposited_by, p_remarks, 'posted', auth.uid()
  )
  RETURNING id INTO v_dep_id;

  v_new_balance := v_current_cash - p_amount;
  v_entry_num := 'LED-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(v_dep_id::text, 1, 4);

  INSERT INTO public.cash_ledger (
    entry_number, transaction_datetime, reference_number, transaction_type,
    source_table, source_id, description, cash_in, cash_out, running_balance,
    related_party, recorded_by, created_by
  ) VALUES (
    v_entry_num, (p_deposit_date::text || ' 12:00:00')::timestamptz, p_deposit_number, 'bank_deposit',
    'bank_deposits', v_dep_id,
    'Bank Deposit (' || p_bank_name || ' - Slip #' || p_deposit_slip_number || ')',
    0.00, p_amount, v_new_balance,
    p_bank_name, p_deposited_by, auth.uid()
  );

  INSERT INTO public.audit_logs (action, entity_table, entity_id, reference_number, actor_id, actor_name, details)
  VALUES (
    'POST_BANK_DEPOSIT', 'bank_deposits', v_dep_id, p_deposit_number, auth.uid(), p_deposited_by,
    jsonb_build_object('amount', p_amount, 'bank_name', p_bank_name, 'slip', p_deposit_slip_number)
  );

  RETURN jsonb_build_object('id', v_dep_id, 'deposit_number', p_deposit_number);
END;
$$;
