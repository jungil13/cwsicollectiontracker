import { computed, reactive } from 'vue'
import type {
  AuditLog,
  BankDeposit,
  CashBorrowing,
  CashLedgerEntry,
  CashReconciliation,
  CashRepayment,
  CustomerCollection,
  PaymentMethod,
  PaymentType,
  ReviewStatus,
  SystemSettings,
  UserProfile,
} from '@/types/financial'
import {
  calculateBorrowingRemaining,
  calculateDiscrepancy,
  calculateExpectedCash,
  calculateLedgerRunningBalances,
  computeBorrowingStatus,
  getCurrentPhysicalCash,
  validateBankDeposit,
  validateBorrowingRelease,
  validateReconciliation,
  validateRepayment,
} from './financialEngine'
import { createDemoDataset } from './demoSeed'
import { isSupabaseConfigured, supabase } from './supabaseClient'
import { generateReferenceNumber, roundCurrency } from '@/utils/formatters'

const DEMO_STORAGE_KEY = 'cwsi_demo_dataset_v1'

export interface ToastItem {
  id: string
  type: 'success' | 'error' | 'info' | 'warning'
  message: string
}

interface AppState {
  mode: 'unauthenticated' | 'production' | 'demo'
  initializing: boolean
  loading: boolean
  user: UserProfile | null
  settings: SystemSettings
  collections: CustomerCollection[]
  borrowings: CashBorrowing[]
  repayments: CashRepayment[]
  deposits: BankDeposit[]
  reconciliations: CashReconciliation[]
  ledger: CashLedgerEntry[]
  auditLogs: AuditLog[]
  toasts: ToastItem[]
}

const defaultSettings: SystemSettings = {
  company_name: 'CWSI Water Services Inc.',
  company_address: '123 Waterworks Avenue, Metro Manila',
  company_phone: '+63 (02) 8123-4567',
  company_tin: '000-123-456-000',
  receipt_prefix: 'OR',
  borrowing_prefix: 'BRW',
  repayment_prefix: 'REP',
  deposit_prefix: 'DEP',
  reconciliation_prefix: 'REC',
  opening_cash_balance: 0,
  opening_cash_date: new Date().toISOString().slice(0, 10),
}

export const store = reactive<AppState>({
  mode: 'unauthenticated',
  initializing: isSupabaseConfigured,
  loading: false,
  user: null,
  settings: { ...defaultSettings },
  collections: [],
  borrowings: [],
  repayments: [],
  deposits: [],
  reconciliations: [],
  ledger: [],
  auditLogs: [],
  toasts: [],
})

export function pushToast(type: ToastItem['type'], message: string) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  store.toasts.push({ id, type, message })
  setTimeout(() => {
    const idx = store.toasts.findIndex((t) => t.id === id)
    if (idx !== -1) store.toasts.splice(idx, 1)
  }, 4500)
}

export const currentPhysicalCash = computed(() =>
  getCurrentPhysicalCash(store.settings.opening_cash_balance, store.ledger)
)

export const borrowingsWithStatus = computed(() =>
  store.borrowings.map((b) => ({
    ...b,
    status: computeBorrowingStatus(b),
    remaining_balance: calculateBorrowingRemaining(b),
  }))
)

function saveDemoToStorage() {
  if (store.mode !== 'demo') return
  localStorage.setItem(
    DEMO_STORAGE_KEY,
    JSON.stringify({
      settings: store.settings,
      collections: store.collections,
      borrowings: store.borrowings,
      repayments: store.repayments,
      deposits: store.deposits,
      reconciliations: store.reconciliations,
      ledger: store.ledger,
      auditLogs: store.auditLogs,
    })
  )
}

function appendAudit(action: string, entityTable: string, entityId: string | undefined, referenceNumber: string | undefined, details: Record<string, unknown>) {
  store.auditLogs.unshift({
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    action,
    entity_table: entityTable,
    entity_id: entityId,
    reference_number: referenceNumber,
    actor_name: store.user?.full_name ?? 'Cashier',
    details,
    created_at: new Date().toISOString(),
  })
}

function rebuildDemoLedgerBalances() {
  store.ledger = calculateLedgerRunningBalances(store.settings.opening_cash_balance, store.ledger)
}

export async function initializeSession() {
  if (isSupabaseConfigured && supabase) {
    store.initializing = true
    store.loading = true
    try {
      const { data } = await supabase.auth.getSession()
      if (data.session?.user) {
        await loadProductionUserAndData(data.session.user.id, data.session.user.email ?? '')
      }
    } finally {
      store.loading = false
      store.initializing = false
    }
  } else {
    store.initializing = false
  }
}

export async function signInWithSupabase(email: string, password: string): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured. Check .env environment variables.')
  store.loading = true
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    if (!data.user) throw new Error('Login succeeded but no user returned.')
    await loadProductionUserAndData(data.user.id, data.user.email ?? email)
    pushToast('success', 'Signed in to CWSI Production Ledger.')
  } finally {
    store.loading = false
  }
}

async function loadProductionUserAndData(userId: string, email: string) {
  if (!supabase) return
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  store.user = profile ?? {
    id: userId,
    email,
    full_name: email.split('@')[0] || 'Authorized Cashier',
    role: 'cashier',
    is_active: true,
  }
  store.mode = 'production'
  await refreshProductionData()
}

export async function refreshProductionData() {
  if (!supabase || store.mode !== 'production') return
  store.loading = true
  try {
    const [
      { data: settingsData },
      { data: collectionsData },
      { data: borrowingsData },
      { data: repaymentsData },
      { data: depositsData },
      { data: reconciliationsData },
      { data: ledgerData },
      { data: auditData },
    ] = await Promise.all([
      supabase.from('system_settings').select('*').eq('id', 1).maybeSingle(),
      supabase.from('collections').select('*').order('payment_datetime', { ascending: false }),
      supabase.from('cash_borrowings').select('*').order('borrowed_datetime', { ascending: false }),
      supabase.from('cash_repayments').select('*, cash_borrowings(borrowing_number)').order('repayment_datetime', { ascending: false }),
      supabase.from('bank_deposits').select('*').order('deposit_date', { ascending: false }),
      supabase.from('cash_reconciliations').select('*').order('reconciliation_date', { ascending: false }),
      supabase.from('cash_ledger').select('*').order('transaction_datetime', { ascending: true }),
      supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200),
    ])

    if (settingsData) {
      store.settings = {
        company_name: settingsData.company_name,
        company_address: settingsData.company_address,
        company_phone: settingsData.company_phone,
        company_tin: settingsData.company_tin,
        receipt_prefix: settingsData.receipt_prefix,
        borrowing_prefix: settingsData.borrowing_prefix,
        repayment_prefix: settingsData.repayment_prefix,
        deposit_prefix: settingsData.deposit_prefix,
        reconciliation_prefix: settingsData.reconciliation_prefix,
        opening_cash_balance: Number(settingsData.opening_cash_balance),
        opening_cash_date: settingsData.opening_cash_date,
      }
    }

    store.collections = (collectionsData ?? []).map((c) => ({ ...c, amount: Number(c.amount) }))
    store.borrowings = (borrowingsData ?? []).map((b) => ({
      ...b,
      original_amount: Number(b.original_amount),
      amount_repaid: Number(b.amount_repaid),
    }))
    store.repayments = (repaymentsData ?? []).map((r) => ({
      ...r,
      borrowing_number: r.cash_borrowings?.borrowing_number ?? r.borrowing_id,
      amount: Number(r.amount),
      overpayment_amount: Number(r.overpayment_amount ?? 0),
    }))
    store.deposits = (depositsData ?? []).map((d) => ({ ...d, amount: Number(d.amount) }))
    store.reconciliations = (reconciliationsData ?? []).map((rec) => ({
      ...rec,
      opening_cash: Number(rec.opening_cash),
      total_cash_collections: Number(rec.total_cash_collections),
      total_cash_repayments: Number(rec.total_cash_repayments),
      total_cash_releases: Number(rec.total_cash_releases),
      total_bank_deposits: Number(rec.total_bank_deposits),
      other_cash_inflows: Number(rec.other_cash_inflows),
      other_cash_outflows: Number(rec.other_cash_outflows),
      expected_cash: Number(rec.expected_cash),
      actual_cash_counted: Number(rec.actual_cash_counted),
      discrepancy: Number(rec.discrepancy),
    }))
    store.ledger = calculateLedgerRunningBalances(
      store.settings.opening_cash_balance,
      (ledgerData ?? []).map((l) => ({
        ...l,
        cash_in: Number(l.cash_in),
        cash_out: Number(l.cash_out),
        running_balance: Number(l.running_balance),
      }))
    )
    store.auditLogs = auditData ?? []
  } finally {
    store.loading = false
  }
}

export function enterDemoMode() {
  const saved = localStorage.getItem(DEMO_STORAGE_KEY)
  const dataset = saved ? JSON.parse(saved) : createDemoDataset()
  store.mode = 'demo'
  store.user = {
    id: 'demo-cashier',
    email: 'elena.reyes@cwsi-demo.local',
    full_name: 'Elena Reyes (Demo Cashier)',
    role: 'cashier',
    is_active: true,
  }
  store.settings = dataset.settings
  store.collections = dataset.collections
  store.borrowings = dataset.borrowings
  store.repayments = dataset.repayments
  store.deposits = dataset.deposits
  store.reconciliations = dataset.reconciliations
  store.ledger = calculateLedgerRunningBalances(dataset.settings.opening_cash_balance, dataset.ledger)
  store.auditLogs = dataset.auditLogs
  saveDemoToStorage()
  pushToast('info', 'Demo Mode active — using isolated sample data.')
}

export function resetDemoData() {
  if (store.mode !== 'demo') return
  localStorage.removeItem(DEMO_STORAGE_KEY)
  enterDemoMode()
  pushToast('success', 'Demo dataset reset to initial state.')
}

export async function signOut() {
  if (store.mode === 'production' && supabase) {
    await supabase.auth.signOut()
  }
  store.mode = 'unauthenticated'
  store.user = null
  store.collections = []
  store.borrowings = []
  store.repayments = []
  store.deposits = []
  store.reconciliations = []
  store.ledger = []
  store.auditLogs = []
}

// =======================================================
// FINANCIAL TRANSACTION ACTIONS
// =======================================================

export async function postCollection(input: {
  receipt_number?: string
  customer_account_number: string
  customer_name: string
  payment_datetime: string
  billing_period: string
  payment_type: PaymentType
  payment_method: PaymentMethod
  amount: number
  cashier_name: string
  remarks?: string
}): Promise<CustomerCollection> {
  const amount = roundCurrency(input.amount)
  if (amount <= 0) throw new Error('Amount received must be greater than zero.')

  const receiptNumber =
    input.receipt_number?.trim() ||
    generateReferenceNumber(
      store.settings.receipt_prefix,
      store.collections.map((c) => c.receipt_number)
    )

  if (store.collections.some((c) => c.receipt_number.toLowerCase() === receiptNumber.toLowerCase())) {
    throw new Error(`Duplicate receipt number "${receiptNumber}" is not allowed.`)
  }

  if (store.mode === 'production' && supabase) {
    const { error } = await supabase.rpc('rpc_post_collection', {
      p_receipt_number: receiptNumber,
      p_customer_account_number: input.customer_account_number.trim(),
      p_customer_name: input.customer_name.trim(),
      p_payment_datetime: new Date(input.payment_datetime).toISOString(),
      p_billing_period: input.billing_period.trim(),
      p_payment_type: input.payment_type,
      p_payment_method: input.payment_method,
      p_amount: amount,
      p_cashier_name: input.cashier_name.trim(),
      p_remarks: input.remarks?.trim() || null,
    })
    if (error) throw new Error(error.message)
    await refreshProductionData()
    const created = store.collections.find((c) => c.receipt_number === receiptNumber)!
    pushToast('success', `Receipt ${receiptNumber} posted.`)
    return created
  }

  const col: CustomerCollection = {
    id: `col-${Date.now()}`,
    receipt_number: receiptNumber,
    customer_account_number: input.customer_account_number.trim(),
    customer_name: input.customer_name.trim(),
    payment_datetime: input.payment_datetime,
    billing_period: input.billing_period.trim(),
    payment_type: input.payment_type,
    payment_method: input.payment_method,
    amount,
    cashier_name: input.cashier_name.trim(),
    remarks: input.remarks?.trim() || undefined,
    status: 'posted',
    created_at: new Date().toISOString(),
  }

  store.collections.unshift(col)

  if (col.payment_method === 'Cash') {
    store.ledger.push({
      id: `led-${Date.now()}`,
      entry_number: generateReferenceNumber('LED', store.ledger.map((l) => l.entry_number)),
      transaction_datetime: col.payment_datetime,
      reference_number: col.receipt_number,
      transaction_type: 'customer_collection',
      source_table: 'collections',
      source_id: col.id,
      description: `Customer ${col.payment_type} (${col.billing_period})`,
      cash_in: col.amount,
      cash_out: 0,
      running_balance: 0,
      related_party: `${col.customer_name} (${col.customer_account_number})`,
      recorded_by: col.cashier_name,
      is_reversal: false,
      created_at: new Date().toISOString(),
    })
    rebuildDemoLedgerBalances()
  }

  appendAudit('POST_COLLECTION', 'collections', col.id, col.receipt_number, {
    amount: col.amount,
    method: col.payment_method,
  })
  saveDemoToStorage()
  pushToast('success', `Receipt ${receiptNumber} posted.`)
  return col
}

export async function reverseCollection(collectionId: string, reason: string): Promise<void> {
  if (!reason.trim()) throw new Error('Reversal reason is required.')

  if (store.mode === 'production' && supabase) {
    const { error } = await supabase.rpc('rpc_reverse_collection', {
      p_collection_id: collectionId,
      p_reason: reason.trim(),
      p_actor_name: store.user?.full_name ?? 'Cashier',
    })
    if (error) throw new Error(error.message)
    await refreshProductionData()
    pushToast('warning', 'Collection reversed with compensating ledger entry.')
    return
  }

  const col = store.collections.find((c) => c.id === collectionId)
  if (!col) throw new Error('Collection not found.')
  if (col.status === 'reversed') throw new Error('Collection is already reversed.')

  col.status = 'reversed'
  col.reversal_reason = reason.trim()
  col.reversed_at = new Date().toISOString()

  if (col.payment_method === 'Cash') {
    const origEntry = store.ledger.find((l) => l.source_table === 'collections' && l.source_id === col.id)
    store.ledger.push({
      id: `led-${Date.now()}`,
      entry_number: generateReferenceNumber('REV', store.ledger.map((l) => l.entry_number)),
      transaction_datetime: new Date().toISOString(),
      reference_number: `${col.receipt_number}-REV`,
      transaction_type: 'reversal',
      source_table: 'collections',
      source_id: col.id,
      description: `Reversal of ${col.receipt_number}: ${reason.trim()}`,
      cash_in: 0,
      cash_out: col.amount,
      running_balance: 0,
      related_party: col.customer_name,
      recorded_by: store.user?.full_name ?? 'Cashier',
      is_reversal: true,
      reversed_entry_id: origEntry?.id,
      created_at: new Date().toISOString(),
    })
    rebuildDemoLedgerBalances()
  }

  appendAudit('REVERSE_COLLECTION', 'collections', col.id, col.receipt_number, { reason })
  saveDemoToStorage()
  pushToast('warning', `Receipt ${col.receipt_number} reversed.`)
}

export async function postBorrowing(input: {
  borrower_name: string
  borrowed_datetime: string
  original_amount: number
  purpose: string
  expected_repayment_date: string
  released_by: string
  approved_by: string
  approval_notes: string
  acknowledgement_ref: string
  acknowledgement_attachment_name?: string
  acknowledgement_attachment_data?: string
  remarks?: string
}): Promise<CashBorrowing> {
  const amount = roundCurrency(input.original_amount)
  const validationError = validateBorrowingRelease({
    amount,
    availablePhysicalCash: currentPhysicalCash.value,
    approvedBy: input.approved_by,
    acknowledgementRef: input.acknowledgement_ref,
  })
  if (validationError) throw new Error(validationError)

  const borrowingNumber = generateReferenceNumber(
    store.settings.borrowing_prefix,
    store.borrowings.map((b) => b.borrowing_number)
  )

  if (store.mode === 'production' && supabase) {
    const { error } = await supabase.rpc('rpc_release_borrowing', {
      p_borrowing_number: borrowingNumber,
      p_borrower_name: input.borrower_name.trim(),
      p_borrowed_datetime: new Date(input.borrowed_datetime).toISOString(),
      p_original_amount: amount,
      p_purpose: input.purpose.trim(),
      p_expected_repayment_date: input.expected_repayment_date,
      p_released_by: input.released_by.trim(),
      p_approved_by: input.approved_by.trim(),
      p_approval_notes: input.approval_notes.trim(),
      p_acknowledgement_ref: input.acknowledgement_ref.trim(),
      p_remarks: input.remarks?.trim() || null,
    })
    if (error) throw new Error(error.message)
    await refreshProductionData()
    const created = store.borrowings.find((b) => b.borrowing_number === borrowingNumber)!
    pushToast('success', `Cash borrowing ${borrowingNumber} released.`)
    return created
  }

  const brw: CashBorrowing = {
    id: `brw-${Date.now()}`,
    borrowing_number: borrowingNumber,
    borrower_name: input.borrower_name.trim(),
    borrowed_datetime: input.borrowed_datetime,
    original_amount: amount,
    amount_repaid: 0,
    purpose: input.purpose.trim(),
    expected_repayment_date: input.expected_repayment_date,
    released_by: input.released_by.trim(),
    approval_status: 'approved',
    approved_by: input.approved_by.trim(),
    approved_at: new Date().toISOString(),
    approval_notes: input.approval_notes.trim(),
    acknowledgement_ref: input.acknowledgement_ref.trim(),
    acknowledgement_attachment_name: input.acknowledgement_attachment_name,
    acknowledgement_attachment_data: input.acknowledgement_attachment_data,
    status: 'outstanding',
    remarks: input.remarks?.trim() || undefined,
    created_at: new Date().toISOString(),
  }

  store.borrowings.unshift(brw)
  store.ledger.push({
    id: `led-${Date.now()}`,
    entry_number: generateReferenceNumber('LED', store.ledger.map((l) => l.entry_number)),
    transaction_datetime: brw.borrowed_datetime,
    reference_number: brw.borrowing_number,
    transaction_type: 'cash_borrowing',
    source_table: 'cash_borrowings',
    source_id: brw.id,
    description: `Cash Borrowing Released: ${brw.purpose}`,
    cash_in: 0,
    cash_out: brw.original_amount,
    running_balance: 0,
    related_party: brw.borrower_name,
    recorded_by: brw.released_by,
    is_reversal: false,
    created_at: new Date().toISOString(),
  })
  rebuildDemoLedgerBalances()
  appendAudit('RELEASE_BORROWING', 'cash_borrowings', brw.id, brw.borrowing_number, {
    amount: brw.original_amount,
    borrower: brw.borrower_name,
  })
  saveDemoToStorage()
  pushToast('success', `Cash borrowing ${borrowingNumber} released.`)
  return brw
}

export async function postRepayment(input: {
  borrowing_id: string
  repayment_datetime: string
  amount: number
  payment_method: PaymentMethod
  received_by: string
  overpayment_notes?: string
  remarks?: string
}): Promise<CashRepayment> {
  const borrowing = store.borrowings.find((b) => b.id === input.borrowing_id)
  if (!borrowing) throw new Error('Related borrowing transaction not found.')

  const remaining = calculateBorrowingRemaining(borrowing)
  const amount = roundCurrency(input.amount)
  const validationError = validateRepayment({
    amount,
    remainingBalance: remaining,
    overpaymentNotes: input.overpayment_notes,
  })
  if (validationError) throw new Error(validationError)

  const repaymentNumber = generateReferenceNumber(
    store.settings.repayment_prefix,
    store.repayments.map((r) => r.repayment_number)
  )

  if (store.mode === 'production' && supabase) {
    const { error } = await supabase.rpc('rpc_post_repayment', {
      p_repayment_number: repaymentNumber,
      p_borrowing_id: input.borrowing_id,
      p_repayment_datetime: new Date(input.repayment_datetime).toISOString(),
      p_amount: amount,
      p_payment_method: input.payment_method,
      p_received_by: input.received_by.trim(),
      p_overpayment_notes: input.overpayment_notes?.trim() || null,
      p_remarks: input.remarks?.trim() || null,
    })
    if (error) throw new Error(error.message)
    await refreshProductionData()
    const created = store.repayments.find((r) => r.repayment_number === repaymentNumber)!
    pushToast('success', `Repayment ${repaymentNumber} recorded.`)
    return created
  }

  const overpayment = amount > remaining ? roundCurrency(amount - remaining) : 0
  const applied = amount > remaining ? remaining : amount

  const rep: CashRepayment = {
    id: `rep-${Date.now()}`,
    repayment_number: repaymentNumber,
    borrowing_id: borrowing.id,
    borrowing_number: borrowing.borrowing_number,
    borrower_name: borrowing.borrower_name,
    repayment_datetime: input.repayment_datetime,
    amount,
    overpayment_amount: overpayment,
    overpayment_notes: input.overpayment_notes?.trim() || undefined,
    payment_method: input.payment_method,
    received_by: input.received_by.trim(),
    remarks: input.remarks?.trim() || undefined,
    status: 'posted',
    created_at: new Date().toISOString(),
  }

  borrowing.amount_repaid = roundCurrency(borrowing.amount_repaid + applied)
  borrowing.status = computeBorrowingStatus(borrowing)
  store.repayments.unshift(rep)

  if (rep.payment_method === 'Cash') {
    store.ledger.push({
      id: `led-${Date.now()}`,
      entry_number: generateReferenceNumber('LED', store.ledger.map((l) => l.entry_number)),
      transaction_datetime: rep.repayment_datetime,
      reference_number: rep.repayment_number,
      transaction_type: 'borrowing_repayment',
      source_table: 'cash_repayments',
      source_id: rep.id,
      description: `Borrowing Repayment for ${borrowing.borrowing_number}`,
      cash_in: rep.amount,
      cash_out: 0,
      running_balance: 0,
      related_party: borrowing.borrower_name,
      recorded_by: rep.received_by,
      is_reversal: false,
      created_at: new Date().toISOString(),
    })
    rebuildDemoLedgerBalances()
  }

  appendAudit('POST_REPAYMENT', 'cash_repayments', rep.id, rep.repayment_number, {
    borrowing_number: borrowing.borrowing_number,
    amount: rep.amount,
  })
  saveDemoToStorage()
  pushToast('success', `Repayment ${repaymentNumber} recorded.`)
  return rep
}

export async function postBankDeposit(input: {
  deposit_date: string
  collection_period: string
  bank_name: string
  amount: number
  deposit_slip_number: string
  deposited_by: string
  slip_attachment_name?: string
  slip_attachment_data?: string
  remarks?: string
}): Promise<BankDeposit> {
  const amount = roundCurrency(input.amount)
  const validationError = validateBankDeposit({
    amount,
    availablePhysicalCash: currentPhysicalCash.value,
  })
  if (validationError) throw new Error(validationError)

  const depositNumber = generateReferenceNumber(
    store.settings.deposit_prefix,
    store.deposits.map((d) => d.deposit_number)
  )

  if (store.mode === 'production' && supabase) {
    const { error } = await supabase.rpc('rpc_post_bank_deposit', {
      p_deposit_number: depositNumber,
      p_deposit_date: input.deposit_date,
      p_collection_period: input.collection_period.trim(),
      p_bank_name: input.bank_name.trim(),
      p_amount: amount,
      p_deposit_slip_number: input.deposit_slip_number.trim(),
      p_deposited_by: input.deposited_by.trim(),
      p_remarks: input.remarks?.trim() || null,
    })
    if (error) throw new Error(error.message)
    await refreshProductionData()
    const created = store.deposits.find((d) => d.deposit_number === depositNumber)!
    pushToast('success', `Bank deposit ${depositNumber} recorded.`)
    return created
  }

  const dep: BankDeposit = {
    id: `dep-${Date.now()}`,
    deposit_number: depositNumber,
    deposit_date: input.deposit_date,
    collection_period: input.collection_period.trim(),
    bank_name: input.bank_name.trim(),
    amount,
    deposit_slip_number: input.deposit_slip_number.trim(),
    deposited_by: input.deposited_by.trim(),
    slip_attachment_name: input.slip_attachment_name,
    slip_attachment_data: input.slip_attachment_data,
    remarks: input.remarks?.trim() || undefined,
    status: 'posted',
    created_at: new Date().toISOString(),
  }

  store.deposits.unshift(dep)
  store.ledger.push({
    id: `led-${Date.now()}`,
    entry_number: generateReferenceNumber('LED', store.ledger.map((l) => l.entry_number)),
    transaction_datetime: `${dep.deposit_date}T12:00:00`,
    reference_number: dep.deposit_number,
    transaction_type: 'bank_deposit',
    source_table: 'bank_deposits',
    source_id: dep.id,
    description: `Bank Deposit (${dep.bank_name} - Slip #${dep.deposit_slip_number})`,
    cash_in: 0,
    cash_out: dep.amount,
    running_balance: 0,
    related_party: dep.bank_name,
    recorded_by: dep.deposited_by,
    is_reversal: false,
    created_at: new Date().toISOString(),
  })
  rebuildDemoLedgerBalances()
  appendAudit('POST_BANK_DEPOSIT', 'bank_deposits', dep.id, dep.deposit_number, {
    amount: dep.amount,
    bank_name: dep.bank_name,
  })
  saveDemoToStorage()
  pushToast('success', `Bank deposit ${depositNumber} recorded.`)
  return dep
}

export async function postReconciliation(input: {
  reconciliation_date: string
  opening_cash: number
  total_cash_collections: number
  total_cash_repayments: number
  total_cash_releases: number
  total_bank_deposits: number
  other_cash_inflows: number
  other_cash_outflows: number
  actual_cash_counted: number
  discrepancy_explanation?: string
  attachment_name?: string
  reconciled_by: string
}): Promise<CashReconciliation> {
  const expected = calculateExpectedCash({
    openingCash: input.opening_cash,
    cashCollections: input.total_cash_collections,
    cashRepayments: input.total_cash_repayments,
    cashBorrowingsReleased: input.total_cash_releases,
    bankDeposits: input.total_bank_deposits,
    otherDocumentedInflows: input.other_cash_inflows,
    otherApprovedOutflows: input.other_cash_outflows,
  })

  const validationError = validateReconciliation({
    actualCashCounted: input.actual_cash_counted,
    expectedCash: expected,
    discrepancyExplanation: input.discrepancy_explanation,
  })
  if (validationError) throw new Error(validationError)

  const recNumber = generateReferenceNumber(
    store.settings.reconciliation_prefix,
    store.reconciliations.map((r) => r.reconciliation_number)
  )
  const discrepancy = calculateDiscrepancy(input.actual_cash_counted, expected)

  if (store.mode === 'production' && supabase) {
    const { error } = await supabase.rpc('rpc_post_reconciliation', {
      p_reconciliation_number: recNumber,
      p_reconciliation_date: input.reconciliation_date,
      p_opening_cash: roundCurrency(input.opening_cash),
      p_total_cash_collections: roundCurrency(input.total_cash_collections),
      p_total_cash_repayments: roundCurrency(input.total_cash_repayments),
      p_total_cash_releases: roundCurrency(input.total_cash_releases),
      p_total_bank_deposits: roundCurrency(input.total_bank_deposits),
      p_other_cash_inflows: roundCurrency(input.other_cash_inflows),
      p_other_cash_outflows: roundCurrency(input.other_cash_outflows),
      p_actual_cash_counted: roundCurrency(input.actual_cash_counted),
      p_discrepancy_explanation: input.discrepancy_explanation?.trim() || null,
      p_reconciled_by: input.reconciled_by.trim(),
    })
    if (error) throw new Error(error.message)
    await refreshProductionData()
    const created = store.reconciliations.find((r) => r.reconciliation_number === recNumber)!
    pushToast(discrepancy === 0 ? 'success' : 'warning', `Reconciliation ${recNumber} posted.`)
    return created
  }

  const rec: CashReconciliation = {
    id: `rec-${Date.now()}`,
    reconciliation_number: recNumber,
    reconciliation_date: input.reconciliation_date,
    opening_cash: roundCurrency(input.opening_cash),
    total_cash_collections: roundCurrency(input.total_cash_collections),
    total_cash_repayments: roundCurrency(input.total_cash_repayments),
    total_cash_releases: roundCurrency(input.total_cash_releases),
    total_bank_deposits: roundCurrency(input.total_bank_deposits),
    other_cash_inflows: roundCurrency(input.other_cash_inflows),
    other_cash_outflows: roundCurrency(input.other_cash_outflows),
    expected_cash: expected,
    actual_cash_counted: roundCurrency(input.actual_cash_counted),
    discrepancy,
    discrepancy_explanation: input.discrepancy_explanation?.trim() || undefined,
    attachment_name: input.attachment_name,
    reconciled_by: input.reconciled_by.trim(),
    review_status: discrepancy === 0 ? 'resolved' : 'pending_review',
    created_at: new Date().toISOString(),
  }

  store.reconciliations.unshift(rec)
  appendAudit('POST_RECONCILIATION', 'cash_reconciliations', rec.id, rec.reconciliation_number, {
    expected_cash: expected,
    actual_cash_counted: rec.actual_cash_counted,
    discrepancy,
  })
  saveDemoToStorage()
  pushToast(discrepancy === 0 ? 'success' : 'warning', `Reconciliation ${recNumber} posted.`)
  return rec
}

export async function updateReconciliationReview(
  reconciliationId: string,
  reviewStatus: ReviewStatus,
  reviewNotes: string
): Promise<void> {
  if (store.mode === 'production' && supabase) {
    const { error } = await supabase
      .from('cash_reconciliations')
      .update({
        review_status: reviewStatus,
        review_notes: reviewNotes.trim(),
        reviewed_by: store.user?.full_name ?? 'Cashier',
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', reconciliationId)
    if (error) throw new Error(error.message)
    await refreshProductionData()
    pushToast('success', 'Reconciliation review updated.')
    return
  }

  const rec = store.reconciliations.find((r) => r.id === reconciliationId)
  if (!rec) throw new Error('Reconciliation record not found.')
  rec.review_status = reviewStatus
  rec.review_notes = reviewNotes.trim()
  rec.reviewed_by = store.user?.full_name ?? 'Cashier'
  rec.reviewed_at = new Date().toISOString()
  appendAudit('REVIEW_RECONCILIATION', 'cash_reconciliations', rec.id, rec.reconciliation_number, {
    reviewStatus,
    reviewNotes,
  })
  saveDemoToStorage()
  pushToast('success', 'Reconciliation review updated.')
}

export async function updateSystemSettings(next: SystemSettings): Promise<void> {
  if (store.mode === 'production' && supabase) {
    const { error } = await supabase
      .from('system_settings')
      .update({
        ...next,
        opening_cash_balance: roundCurrency(next.opening_cash_balance),
        updated_by: store.user?.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1)
    if (error) throw new Error(error.message)
    await refreshProductionData()
    pushToast('success', 'System settings saved.')
    return
  }

  store.settings = { ...next, opening_cash_balance: roundCurrency(next.opening_cash_balance) }
  rebuildDemoLedgerBalances()
  appendAudit('UPDATE_SETTINGS', 'system_settings', undefined, undefined, { ...store.settings })
  saveDemoToStorage()
  pushToast('success', 'System settings saved.')
}
