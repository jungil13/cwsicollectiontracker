import type {
  BankDeposit,
  BorrowingStatus,
  CashBorrowing,
  CashLedgerEntry,
  CashReconciliation,
  CashRepayment,
  CustomerCollection,
  DashboardSummary,
} from '@/types/financial'
import { roundCurrency, todayIsoDate } from '@/utils/formatters'

export interface ExpectedCashInput {
  openingCash: number
  cashCollections: number
  cashRepayments: number
  cashBorrowingsReleased: number
  bankDeposits: number
  otherApprovedOutflows?: number
  otherDocumentedInflows?: number
}

/**
 * Expected Cash = Opening Cash
 *   + Cash Customer Collections
 *   + Cash Borrower Repayments
 *   - Cash Borrowings Released
 *   - Bank Deposits
 *   - Other Approved Cash Outflows
 *   + Other Documented Cash Inflows
 */
export function calculateExpectedCash(input: ExpectedCashInput): number {
  return roundCurrency(
    input.openingCash +
      input.cashCollections +
      input.cashRepayments -
      input.cashBorrowingsReleased -
      input.bankDeposits -
      (input.otherApprovedOutflows ?? 0) +
      (input.otherDocumentedInflows ?? 0)
  )
}

export function calculateDiscrepancy(actualCashCounted: number, expectedCash: number): number {
  return roundCurrency(actualCashCounted - expectedCash)
}

export function calculateBorrowingRemaining(borrowing: Pick<CashBorrowing, 'original_amount' | 'amount_repaid'>): number {
  return Math.max(0, roundCurrency(borrowing.original_amount - borrowing.amount_repaid))
}

export function computeBorrowingStatus(
  borrowing: Pick<CashBorrowing, 'approval_status' | 'original_amount' | 'amount_repaid' | 'expected_repayment_date' | 'status'>,
  referenceDate: string = todayIsoDate()
): BorrowingStatus {
  if (borrowing.status === 'reversed') return 'reversed'
  if (borrowing.approval_status === 'rejected' || borrowing.status === 'rejected') return 'rejected'
  if (borrowing.approval_status === 'pending_approval') return 'pending_approval'

  const remaining = calculateBorrowingRemaining(borrowing)
  if (remaining <= 0) return 'fully_paid'
  if (borrowing.expected_repayment_date < referenceDate) return 'overdue'
  if (borrowing.amount_repaid > 0) return 'partially_paid'
  return 'outstanding'
}

export function calculateLedgerRunningBalances(
  openingCash: number,
  entries: CashLedgerEntry[]
): CashLedgerEntry[] {
  const sorted = [...entries].sort((a, b) => {
    const dtDiff = new Date(a.transaction_datetime).getTime() - new Date(b.transaction_datetime).getTime()
    if (dtDiff !== 0) return dtDiff
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  })

  let running = roundCurrency(openingCash)
  return sorted.map((entry) => {
    running = roundCurrency(running + entry.cash_in - entry.cash_out)
    return {
      ...entry,
      running_balance: running,
    }
  })
}

export function getCurrentPhysicalCash(openingCash: number, ledger: CashLedgerEntry[]): number {
  const net = ledger.reduce((sum, item) => sum + item.cash_in - item.cash_out, 0)
  return roundCurrency(openingCash + net)
}

export function validateBorrowingRelease(params: {
  amount: number
  availablePhysicalCash: number
  approvedBy: string
  acknowledgementRef: string
  allowNegativeCashException?: boolean
  negativeCashExceptionReason?: string
}): string | null {
  if (params.amount <= 0) return 'Borrowing amount must be greater than zero.'
  if (!params.approvedBy.trim()) return 'Documented approval (Approver name) is required before releasing cash.'
  if (!params.acknowledgementRef.trim()) {
    return 'Borrower acknowledgement reference or signed attachment is required before releasing cash.'
  }
  if (params.amount > params.availablePhysicalCash) {
    if (params.allowNegativeCashException && params.negativeCashExceptionReason?.trim()) {
      return null
    }
    return `Borrowing amount (${params.amount.toFixed(2)}) exceeds available physical cash balance (${params.availablePhysicalCash.toFixed(2)}).`
  }
  return null
}

export function validateRepayment(params: {
  amount: number
  remainingBalance: number
  overpaymentNotes?: string
}): string | null {
  if (params.amount <= 0) return 'Repayment amount must be greater than zero.'
  if (params.amount > params.remainingBalance && !params.overpaymentNotes?.trim()) {
    return `Repayment exceeds remaining balance (${params.remainingBalance.toFixed(2)}). Provide documented overpayment notes to proceed.`
  }
  return null
}

export function validateBankDeposit(params: {
  amount: number
  availablePhysicalCash: number
}): string | null {
  if (params.amount <= 0) return 'Deposit amount must be greater than zero.'
  if (params.amount > params.availablePhysicalCash) {
    return `Deposit amount (${params.amount.toFixed(2)}) exceeds available physical cash (${params.availablePhysicalCash.toFixed(2)}).`
  }
  return null
}

export function validateReconciliation(params: {
  actualCashCounted: number
  expectedCash: number
  discrepancyExplanation?: string
}): string | null {
  if (params.actualCashCounted < 0) return 'Actual physical cash counted cannot be negative.'
  const discrepancy = calculateDiscrepancy(params.actualCashCounted, params.expectedCash)
  if (discrepancy !== 0 && !params.discrepancyExplanation?.trim()) {
    return 'An explanation is required whenever a cash shortage or excess is detected.'
  }
  return null
}

export function calculateDashboardSummary(params: {
  openingCash: number
  collections: CustomerCollection[]
  borrowings: CashBorrowing[]
  repayments: CashRepayment[]
  deposits: BankDeposit[]
  reconciliations: CashReconciliation[]
  ledger: CashLedgerEntry[]
  dateFrom?: string
  dateTo?: string
  billingPeriod?: string
  referenceDate?: string
}): DashboardSummary {
  const refDate = params.referenceDate ?? todayIsoDate()
  const inDateRange = (isoOrDate: string) => {
    const d = isoOrDate.slice(0, 10)
    if (params.dateFrom && d < params.dateFrom) return false
    if (params.dateTo && d > params.dateTo) return false
    return true
  }

  const activeCollections = params.collections.filter(
    (c) =>
      c.status === 'posted' &&
      inDateRange(c.payment_datetime) &&
      (!params.billingPeriod || c.billing_period === params.billingPeriod)
  )

  const totalCollections = roundCurrency(activeCollections.reduce((s, c) => s + c.amount, 0))
  const cashCollections = roundCurrency(
    activeCollections.filter((c) => c.payment_method === 'Cash').reduce((s, c) => s + c.amount, 0)
  )
  const nonCashCollections = roundCurrency(totalCollections - cashCollections)

  const activeRepayments = params.repayments.filter(
    (r) => r.status === 'posted' && inDateRange(r.repayment_datetime)
  )
  const totalRepayments = roundCurrency(activeRepayments.reduce((s, r) => s + r.amount, 0))
  const cashRepayments = roundCurrency(
    activeRepayments.filter((r) => r.payment_method === 'Cash').reduce((s, r) => s + r.amount, 0)
  )

  const releasedBorrowings = params.borrowings.filter(
    (b) =>
      b.approval_status === 'approved' &&
      b.status !== 'reversed' &&
      b.status !== 'rejected' &&
      inDateRange(b.borrowed_datetime)
  )
  const totalBorrowed = roundCurrency(releasedBorrowings.reduce((s, b) => s + b.original_amount, 0))

  // Outstanding borrowing balance is a point-in-time accountability figure across all active borrowings
  const allActiveBorrowings = params.borrowings.filter(
    (b) => b.approval_status === 'approved' && b.status !== 'reversed' && b.status !== 'rejected'
  )
  const outstandingBorrowingBalance = roundCurrency(
    allActiveBorrowings.reduce((s, b) => s + calculateBorrowingRemaining(b), 0)
  )

  const overdueList = allActiveBorrowings.filter(
    (b) => computeBorrowingStatus(b, refDate) === 'overdue'
  )
  const overdueBorrowingsCount = overdueList.length
  const overdueBorrowingBalance = roundCurrency(
    overdueList.reduce((s, b) => s + calculateBorrowingRemaining(b), 0)
  )

  const activeDeposits = params.deposits.filter(
    (d) =>
      d.status === 'posted' &&
      inDateRange(d.deposit_date) &&
      (!params.billingPeriod || d.collection_period === params.billingPeriod)
  )
  const totalBankDeposits = roundCurrency(activeDeposits.reduce((s, d) => s + d.amount, 0))

  // Expected cash on hand is always calculated from the full posted cash ledger + opening cash
  const expectedCashOnHand = getCurrentPhysicalCash(params.openingCash, params.ledger)

  const sortedRecs = [...params.reconciliations].sort((a, b) =>
    b.reconciliation_date.localeCompare(a.reconciliation_date) || b.created_at.localeCompare(a.created_at)
  )
  const latestRec = sortedRecs[0] ?? null

  return {
    totalCollections,
    cashCollections,
    nonCashCollections,
    totalRepayments,
    cashRepayments,
    totalBorrowed,
    outstandingBorrowingBalance,
    overdueBorrowingsCount,
    overdueBorrowingBalance,
    totalBankDeposits,
    expectedCashOnHand,
    actualCashOnHand: latestRec ? latestRec.actual_cash_counted : null,
    latestDiscrepancy: latestRec ? latestRec.discrepancy : null,
    latestReconciliationDate: latestRec ? latestRec.reconciliation_date : null,
  }
}
