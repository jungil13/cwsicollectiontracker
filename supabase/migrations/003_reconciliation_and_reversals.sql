-- CWSI Collection & Cash Accountability Tracker
-- Migration 003: Cash Reconciliation & Reversal RPCs

-- Post Daily Cash Reconciliation
CREATE OR REPLACE FUNCTION public.rpc_post_reconciliation(
  p_reconciliation_number TEXT,
  p_reconciliation_date DATE,
  p_opening_cash NUMERIC(12, 2),
  p_total_cash_collections NUMERIC(12, 2),
  p_total_cash_repayments NUMERIC(12, 2),
  p_total_cash_releases NUMERIC(12, 2),
  p_total_bank_deposits NUMERIC(12, 2),
  p_other_cash_inflows NUMERIC(12, 2),
  p_other_cash_outflows NUMERIC(12, 2),
  p_actual_cash_counted NUMERIC(12, 2),
  p_discrepancy_explanation TEXT,
  p_reconciled_by TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_rec_id UUID;
  v_expected NUMERIC(12, 2);
  v_discrepancy NUMERIC(12, 2);
  v_review_status TEXT;
BEGIN
  IF NOT public.is_authorized_user() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  v_expected := ROUND(
    p_opening_cash
    + p_total_cash_collections
    + p_total_cash_repayments
    - p_total_cash_releases
    - p_total_bank_deposits
    + p_other_cash_inflows
    - p_other_cash_outflows,
    2
  );
  v_discrepancy := ROUND(p_actual_cash_counted - v_expected, 2);

  IF v_discrepancy <> 0 AND COALESCE(trim(p_discrepancy_explanation), '') = '' THEN
    RAISE EXCEPTION 'An explanation is required whenever a cash shortage or excess (%) is detected.', v_discrepancy;
  END IF;

  IF v_discrepancy = 0 THEN
    v_review_status := 'resolved';
  ELSE
    v_review_status := 'pending_review';
  END IF;

  INSERT INTO public.cash_reconciliations (
    reconciliation_number, reconciliation_date, opening_cash,
    total_cash_collections, total_cash_repayments, total_cash_releases,
    total_bank_deposits, other_cash_inflows, other_cash_outflows,
    expected_cash, actual_cash_counted, discrepancy,
    discrepancy_explanation, reconciled_by, review_status, created_by
  ) VALUES (
    p_reconciliation_number, p_reconciliation_date, p_opening_cash,
    p_total_cash_collections, p_total_cash_repayments, p_total_cash_releases,
    p_total_bank_deposits, p_other_cash_inflows, p_other_cash_outflows,
    v_expected, p_actual_cash_counted, v_discrepancy,
    p_discrepancy_explanation, p_reconciled_by, v_review_status, auth.uid()
  )
  RETURNING id INTO v_rec_id;

  INSERT INTO public.audit_logs (action, entity_table, entity_id, reference_number, actor_id, actor_name, details)
  VALUES (
    'POST_RECONCILIATION', 'cash_reconciliations', v_rec_id, p_reconciliation_number, auth.uid(), p_reconciled_by,
    jsonb_build_object('expected', v_expected, 'actual', p_actual_cash_counted, 'discrepancy', v_discrepancy)
  );

  RETURN jsonb_build_object(
    'id', v_rec_id,
    'reconciliation_number', p_reconciliation_number,
    'expected_cash', v_expected,
    'discrepancy', v_discrepancy
  );
END;
$$;

-- Reverse a Posted Collection (Preserves original record, creates compensating ledger entry)
CREATE OR REPLACE FUNCTION public.rpc_reverse_collection(
  p_collection_id UUID,
  p_reason TEXT,
  p_actor_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_col RECORD;
  v_orig_ledger RECORD;
  v_new_balance NUMERIC(12, 2);
  v_entry_num TEXT;
BEGIN
  IF NOT public.is_authorized_user() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF COALESCE(trim(p_reason), '') = '' THEN
    RAISE EXCEPTION 'Reversal reason is required.';
  END IF;

  SELECT * INTO v_col FROM public.collections WHERE id = p_collection_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Collection record not found.';
  END IF;

  IF v_col.status = 'reversed' THEN
    RAISE EXCEPTION 'Collection is already reversed.';
  END IF;

  UPDATE public.collections
  SET status = 'reversed',
      reversal_reason = p_reason,
      reversed_at = now(),
      reversed_by = auth.uid()
  WHERE id = p_collection_id;

  IF v_col.payment_method = 'Cash' THEN
    SELECT * INTO v_orig_ledger
    FROM public.cash_ledger
    WHERE source_table = 'collections' AND source_id = p_collection_id
    LIMIT 1;

    v_new_balance := public.get_current_cash_balance() - v_col.amount;
    v_entry_num := 'REV-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(p_collection_id::text, 1, 4);

    INSERT INTO public.cash_ledger (
      entry_number, transaction_datetime, reference_number, transaction_type,
      source_table, source_id, description, cash_in, cash_out, running_balance,
      related_party, recorded_by, is_reversal, reversed_entry_id, created_by
    ) VALUES (
      v_entry_num, now(), v_col.receipt_number || '-REV', 'reversal',
      'collections', p_collection_id,
      'Reversal of Receipt ' || v_col.receipt_number || ': ' || p_reason,
      0.00, v_col.amount, v_new_balance,
      v_col.customer_name, p_actor_name, true, v_orig_ledger.id, auth.uid()
    );
  END IF;

  INSERT INTO public.audit_logs (action, entity_table, entity_id, reference_number, actor_id, actor_name, details)
  VALUES (
    'REVERSE_COLLECTION', 'collections', p_collection_id, v_col.receipt_number, auth.uid(), p_actor_name,
    jsonb_build_object('reason', p_reason, 'amount', v_col.amount)
  );

  RETURN jsonb_build_object('id', p_collection_id, 'status', 'reversed');
END;
$$;
