export type PaymentType = 'Water Bill' | 'Reconnection Fee' | 'Installation Fee' | 'Other'
export type PaymentMethod = 'Cash' | 'Bank Transfer' | 'Other'
export type TransactionStatus = 'posted' | 'reversed'

export type BorrowingApprovalStatus = 'pending_approval' | 'approved' | 'rejected'
export type BorrowingStatus =
  | 'pending_approval'
  | 'outstanding'
  | 'partially_paid'
  | 'fully_paid'
  | 'overdue'
  | 'rejected'
  | 'reversed'

export type ReviewStatus = 'pending_review' | 'reviewed' | 'resolved'

export type LedgerTransactionType =
  | 'opening_balance'
  | 'customer_collection'
  | 'cash_borrowing'
  | 'borrowing_repayment'
  | 'bank_deposit'
  | 'other_cash_inflow'
  | 'other_cash_outflow'
  | 'reversal'

export interface UserProfile {
  id: string
  email: string
  full_name: string
  role: 'cashier' | 'admin' | 'auditor'
  is_active: boolean
}

export interface SystemSettings {
  company_name: string
  company_address: string
  company_phone: string
  company_tin: string
  receipt_prefix: string
  borrowing_prefix: string
  repayment_prefix: string
  deposit_prefix: string
  reconciliation_prefix: string
  opening_cash_balance: number
  opening_cash_date: string
}

export interface CustomerCollection {
  id: string
  receipt_number: string
  customer_account_number: string
  customer_name: string
  payment_datetime: string
  billing_period: string
  payment_type: PaymentType
  payment_method: PaymentMethod
  amount: number
  cashier_name: string
  remarks?: string
  status: TransactionStatus
  reversal_reason?: string
  reversed_at?: string
  created_at: string
}

export interface CashBorrowing {
  id: string
  borrowing_number: string
  borrower_name: string
  borrowed_datetime: string
  original_amount: number
  amount_repaid: number
  purpose: string
  expected_repayment_date: string
  released_by: string
  approval_status: BorrowingApprovalStatus
  approved_by?: string
  approved_at?: string
  approval_notes?: string
  acknowledgement_ref?: string
  acknowledgement_attachment_name?: string
  acknowledgement_attachment_data?: string
  status: BorrowingStatus
  remarks?: string
  created_at: string
}

export interface CashRepayment {
  id: string
  repayment_number: string
  borrowing_id: string
  borrowing_number: string
  borrower_name: string
  repayment_datetime: string
  amount: number
  overpayment_amount: number
  overpayment_notes?: string
  payment_method: PaymentMethod
  received_by: string
  remarks?: string
  status: TransactionStatus
  created_at: string
}

export interface BankDeposit {
  id: string
  deposit_number: string
  deposit_date: string
  collection_period: string
  bank_name: string
  amount: number
  deposit_slip_number: string
  deposited_by: string
  slip_attachment_name?: string
  slip_attachment_data?: string
  remarks?: string
  status: TransactionStatus
  created_at: string
}

export interface CashReconciliation {
  id: string
  reconciliation_number: string
  reconciliation_date: string
  opening_cash: number
  total_cash_collections: number
  total_cash_repayments: number
  total_cash_releases: number
  total_bank_deposits: number
  other_cash_inflows: number
  other_cash_outflows: number
  expected_cash: number
  actual_cash_counted: number
  discrepancy: number
  discrepancy_explanation?: string
  attachment_name?: string
  reconciled_by: string
  review_status: ReviewStatus
  review_notes?: string
  reviewed_by?: string
  reviewed_at?: string
  created_at: string
}

export interface CashLedgerEntry {
  id: string
  entry_number: string
  transaction_datetime: string
  reference_number: string
  transaction_type: LedgerTransactionType
  source_table: string
  source_id: string
  description: string
  cash_in: number
  cash_out: number
  running_balance: number
  related_party: string
  recorded_by: string
  is_reversal: boolean
  reversed_entry_id?: string
  created_at: string
}

export interface AuditLog {
  id: string
  action: string
  entity_table: string
  entity_id?: string
  reference_number?: string
  actor_name: string
  details: Record<string, unknown>
  created_at: string
}

export interface DashboardSummary {
  totalCollections: number
  cashCollections: number
  nonCashCollections: number
  totalRepayments: number
  cashRepayments: number
  totalBorrowed: number
  outstandingBorrowingBalance: number
  overdueBorrowingsCount: number
  overdueBorrowingBalance: number
  totalBankDeposits: number
  expectedCashOnHand: number
  actualCashOnHand: number | null
  latestDiscrepancy: number | null
  latestReconciliationDate: string | null
}
