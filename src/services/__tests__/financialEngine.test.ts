import { describe, expect, it } from 'vitest'
import {
  calculateBorrowingRemaining,
  calculateDashboardSummary,
  calculateDiscrepancy,
  calculateExpectedCash,
  calculateLedgerRunningBalances,
  computeBorrowingStatus,
  validateBankDeposit,
  validateBorrowingRelease,
  validateReconciliation,
  validateRepayment,
} from '../financialEngine'
import type { CashBorrowing, CashLedgerEntry, CustomerCollection } from '@/types/financial'

describe('Financial Engine - Core Accountability Rules', () => {
  it('calculates expected cash accurately using the reconciliation formula', () => {
    const expected = calculateExpectedCash({
      openingCash: 5000,
      cashCollections: 23730,
      cashRepayments: 1500,
      cashBorrowingsReleased: 5500,
      bankDeposits: 12000,
      otherDocumentedInflows: 200,
      otherApprovedOutflows: 100,
    })
    // 5000 + 23730 + 1500 - 5500 - 12000 + 200 - 100 = 12830
    expect(expected).toBe(12830)
  })

  it('detects cash shortage and excess accurately', () => {
    expect(calculateDiscrepancy(12680, 12730)).toBe(-50)
    expect(calculateDiscrepancy(12800, 12730)).toBe(70)
    expect(calculateDiscrepancy(12730, 12730)).toBe(0)
  })

  it('requires discrepancy explanation whenever shortage or excess exists', () => {
    expect(
      validateReconciliation({ actualCashCounted: 12680, expectedCash: 12730, discrepancyExplanation: '' })
    ).toContain('explanation is required')

    expect(
      validateReconciliation({
        actualCashCounted: 12680,
        expectedCash: 12730,
        discrepancyExplanation: 'Change error verified',
      })
    ).toBeNull()

    expect(
      validateReconciliation({ actualCashCounted: 12730, expectedCash: 12730 })
    ).toBeNull()
  })

  it('prevents borrowing more than available physical cash and requires approval + acknowledgement', () => {
    expect(
      validateBorrowingRelease({
        amount: 6000,
        availablePhysicalCash: 5000,
        approvedBy: 'Manager',
        acknowledgementRef: 'ACK-01',
      })
    ).toContain('exceeds available physical cash')

    expect(
      validateBorrowingRelease({
        amount: 1000,
        availablePhysicalCash: 5000,
        approvedBy: '',
        acknowledgementRef: 'ACK-01',
      })
    ).toContain('Documented approval')

    expect(
      validateBorrowingRelease({
        amount: 1000,
        availablePhysicalCash: 5000,
        approvedBy: 'Manager',
        acknowledgementRef: '',
      })
    ).toContain('acknowledgement')

    expect(
      validateBorrowingRelease({
        amount: 1000,
        availablePhysicalCash: 5000,
        approvedBy: 'Manager',
        acknowledgementRef: 'ACK-01',
      })
    ).toBeNull()
  })

  it('validates repayments and prevents undocumented overpayments', () => {
    expect(
      validateRepayment({ amount: 2500, remainingBalance: 2000 })
    ).toContain('exceeds remaining balance')

    expect(
      validateRepayment({ amount: 2500, remainingBalance: 2000, overpaymentNotes: 'Borrower rounded up' })
    ).toBeNull()

    expect(validateRepayment({ amount: 1500, remainingBalance: 2000 })).toBeNull()
  })

  it('prevents bank deposits greater than available physical cash', () => {
    expect(validateBankDeposit({ amount: 15000, availablePhysicalCash: 12000 })).toContain('exceeds available physical cash')
    expect(validateBankDeposit({ amount: 10000, availablePhysicalCash: 12000 })).toBeNull()
  })

  it('computes borrowing status including overdue, partially paid, and fully paid', () => {
    const base: CashBorrowing = {
      id: 'b1',
      borrowing_number: 'BRW-1',
      borrower_name: 'Test',
      borrowed_datetime: '2026-12-01T10:00:00',
      original_amount: 3000,
      amount_repaid: 0,
      purpose: 'Repair',
      expected_repayment_date: '2026-12-10',
      released_by: 'Cashier',
      approval_status: 'approved',
      status: 'outstanding',
      created_at: '2026-12-01T10:00:00',
    }

    expect(computeBorrowingStatus(base, '2026-12-09')).toBe('outstanding')
    expect(computeBorrowingStatus(base, '2026-12-11')).toBe('overdue')
    expect(computeBorrowingStatus({ ...base, amount_repaid: 1000 }, '2026-12-09')).toBe('partially_paid')
    expect(computeBorrowingStatus({ ...base, amount_repaid: 3000 }, '2026-12-15')).toBe('fully_paid')
    expect(calculateBorrowingRemaining({ original_amount: 3000, amount_repaid: 1250 })).toBe(1750)
  })

  it('calculates chronological running balances on the cash ledger', () => {
    const entries: CashLedgerEntry[] = [
      {
        id: '2',
        entry_number: 'LED-2',
        transaction_datetime: '2026-12-10T11:00:00',
        reference_number: 'BRW-1',
        transaction_type: 'cash_borrowing',
        source_table: 'cash_borrowings',
        source_id: 'b1',
        description: 'Borrowing',
        cash_in: 0,
        cash_out: 400,
        running_balance: 0,
        related_party: 'Staff',
        recorded_by: 'Cashier',
        is_reversal: false,
        created_at: '2026-12-10T11:00:00',
      },
      {
        id: '1',
        entry_number: 'LED-1',
        transaction_datetime: '2026-12-10T09:00:00',
        reference_number: 'OR-1',
        transaction_type: 'customer_collection',
        source_table: 'collections',
        source_id: 'c1',
        description: 'Water Bill',
        cash_in: 1200,
        cash_out: 0,
        running_balance: 0,
        related_party: 'Customer',
        recorded_by: 'Cashier',
        is_reversal: false,
        created_at: '2026-12-10T09:00:00',
      },
    ]

    const result = calculateLedgerRunningBalances(1000, entries)
    expect(result[0].reference_number).toBe('OR-1')
    expect(result[0].running_balance).toBe(2200)
    expect(result[1].reference_number).toBe('BRW-1')
    expect(result[1].running_balance).toBe(1800)
  })

  it('excludes non-cash collections from physical cash on hand in dashboard summary', () => {
    const collections: CustomerCollection[] = [
      {
        id: 'c1',
        receipt_number: 'OR-1',
        customer_account_number: 'A1',
        customer_name: 'Cash Customer',
        payment_datetime: '2026-12-10T09:00:00',
        billing_period: '2026-12',
        payment_type: 'Water Bill',
        payment_method: 'Cash',
        amount: 1000,
        cashier_name: 'Elena',
        status: 'posted',
        created_at: '2026-12-10T09:00:00',
      },
      {
        id: 'c2',
        receipt_number: 'OR-2',
        customer_account_number: 'A2',
        customer_name: 'Bank Customer',
        payment_datetime: '2026-12-10T10:00:00',
        billing_period: '2026-12',
        payment_type: 'Water Bill',
        payment_method: 'Bank Transfer',
        amount: 5000,
        cashier_name: 'Elena',
        status: 'posted',
        created_at: '2026-12-10T10:00:00',
      },
    ]

    const ledger: CashLedgerEntry[] = [
      {
        id: 'l1',
        entry_number: 'LED-1',
        transaction_datetime: '2026-12-10T09:00:00',
        reference_number: 'OR-1',
        transaction_type: 'customer_collection',
        source_table: 'collections',
        source_id: 'c1',
        description: 'Water Bill',
        cash_in: 1000,
        cash_out: 0,
        running_balance: 1000,
        related_party: 'Cash Customer',
        recorded_by: 'Elena',
        is_reversal: false,
        created_at: '2026-12-10T09:00:00',
      },
    ]

    const summary = calculateDashboardSummary({
      openingCash: 500,
      collections,
      borrowings: [],
      repayments: [],
      deposits: [],
      reconciliations: [],
      ledger,
    })

    expect(summary.totalCollections).toBe(6000)
    expect(summary.cashCollections).toBe(1000)
    expect(summary.nonCashCollections).toBe(5000)
    expect(summary.expectedCashOnHand).toBe(1500)
  })
})
