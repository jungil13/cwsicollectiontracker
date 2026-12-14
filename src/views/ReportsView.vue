<script setup lang="ts">
import { computed, ref } from 'vue'
import { FileSpreadsheet, FileText } from 'lucide-vue-next'
import { borrowingsWithStatus, store } from '@/services/dataStore'
import { exportToExcel, exportToPdf, type ExportColumn } from '@/services/exportService'
import { formatCurrency, formatDate, formatDateTime, roundCurrency } from '@/utils/formatters'

type ReportId =
  | 'daily_collection'
  | 'weekly_collection'
  | 'monthly_collection'
  | 'borrowed_money'
  | 'outstanding_borrowings'
  | 'overdue_borrowings'
  | 'repayment_history'
  | 'bank_deposit'
  | 'cash_reconciliation'
  | 'shortage_excess'
  | 'complete_ledger'

const reportList: { id: ReportId; label: string }[] = [
  { id: 'daily_collection', label: '1. Daily Collection Report' },
  { id: 'weekly_collection', label: '2. Weekly Collection Summary' },
  { id: 'monthly_collection', label: '3. Monthly Collection Report' },
  { id: 'borrowed_money', label: '4. Borrowed Money Report' },
  { id: 'outstanding_borrowings', label: '5. Outstanding Borrowings Report' },
  { id: 'overdue_borrowings', label: '6. Overdue Borrowings Report' },
  { id: 'repayment_history', label: '7. Repayment History Report' },
  { id: 'bank_deposit', label: '8. Bank Deposit Report' },
  { id: 'cash_reconciliation', label: '9. Cash Reconciliation Report' },
  { id: 'shortage_excess', label: '10. Cash Shortage and Excess Report' },
  { id: 'complete_ledger', label: '11. Complete Cash Ledger Report' },
]

const selectedReport = ref<ReportId>('daily_collection')
const dateFrom = ref('')
const dateTo = ref('')

const inRange = (isoOrDate: string) => {
  const d = isoOrDate.slice(0, 10)
  if (dateFrom.value && d < dateFrom.value) return false
  if (dateTo.value && d > dateTo.value) return false
  return true
}

const reportingPeriodLabel = computed(() =>
  dateFrom.value || dateTo.value ? `${dateFrom.value || 'Start'} to ${dateTo.value || 'Present'}` : 'All Dates'
)

const currentReportTitle = computed(
  () => reportList.find((r) => r.id === selectedReport.value)?.label.replace(/^\d+\.\s*/, '') ?? 'Report'
)

interface ReportPayload {
  columns: ExportColumn[]
  rows: Record<string, string | number>[]
  totalsRow?: Record<string, string | number>
}

const reportPayload = computed((): ReportPayload => {
  switch (selectedReport.value) {
    case 'daily_collection': {
      const items = store.collections.filter((c) => c.status === 'posted' && inRange(c.payment_datetime))
      const total = roundCurrency(items.reduce((s, c) => s + c.amount, 0))
      return {
        columns: [
          { header: 'Receipt #', key: 'ref', width: 20 },
          { header: 'Date/Time', key: 'dt', width: 22 },
          { header: 'Account #', key: 'acct', width: 16 },
          { header: 'Customer', key: 'cust', width: 26 },
          { header: 'Type', key: 'type', width: 18 },
          { header: 'Method', key: 'method', width: 16 },
          { header: 'Amount', key: 'amt', width: 16, align: 'right' },
        ],
        rows: items.map((c) => ({
          ref: c.receipt_number,
          dt: formatDateTime(c.payment_datetime),
          acct: c.customer_account_number,
          cust: c.customer_name,
          type: c.payment_type,
          method: c.payment_method,
          amt: formatCurrency(c.amount),
        })),
        totalsRow: { ref: 'TOTAL', dt: `${items.length} receipts`, acct: '', cust: '', type: '', method: '', amt: formatCurrency(total) },
      }
    }

    case 'weekly_collection':
    case 'monthly_collection': {
      const isMonthly = selectedReport.value === 'monthly_collection'
      const map = new Map<string, { cash: number; nonCash: number; count: number }>()
      for (const c of store.collections) {
        if (c.status !== 'posted' || !inRange(c.payment_datetime)) continue
        const key = isMonthly ? c.payment_datetime.slice(0, 7) : getWeekKey(c.payment_datetime.slice(0, 10))
        if (!map.has(key)) map.set(key, { cash: 0, nonCash: 0, count: 0 })
        const bucket = map.get(key)!
        bucket.count += 1
        if (c.payment_method === 'Cash') bucket.cash += c.amount
        else bucket.nonCash += c.amount
      }
      const keys = Array.from(map.keys()).sort()
      let grandCash = 0
      let grandNonCash = 0
      const rows = keys.map((k) => {
        const b = map.get(k)!
        grandCash += b.cash
        grandNonCash += b.nonCash
        return {
          period: k,
          count: b.count,
          cash: formatCurrency(b.cash),
          nonCash: formatCurrency(b.nonCash),
          total: formatCurrency(b.cash + b.nonCash),
        }
      })
      return {
        columns: [
          { header: isMonthly ? 'Month' : 'Week', key: 'period', width: 22 },
          { header: 'Receipts', key: 'count', width: 14, align: 'right' },
          { header: 'Cash Collections', key: 'cash', width: 20, align: 'right' },
          { header: 'Non-Cash Collections', key: 'nonCash', width: 20, align: 'right' },
          { header: 'Total Collections', key: 'total', width: 20, align: 'right' },
        ],
        rows,
        totalsRow: {
          period: 'TOTAL',
          count: rows.reduce((s, r) => s + Number(r.count), 0),
          cash: formatCurrency(grandCash),
          nonCash: formatCurrency(grandNonCash),
          total: formatCurrency(grandCash + grandNonCash),
        },
      }
    }

    case 'borrowed_money':
    case 'outstanding_borrowings':
    case 'overdue_borrowings': {
      const items = borrowingsWithStatus.value.filter((b) => {
        if (!inRange(b.borrowed_datetime)) return false
        if (selectedReport.value === 'outstanding_borrowings') return b.remaining_balance > 0 && b.status !== 'reversed'
        if (selectedReport.value === 'overdue_borrowings') return b.status === 'overdue'
        return b.status !== 'reversed'
      })
      const totalOrig = items.reduce((s, b) => s + b.original_amount, 0)
      const totalRem = items.reduce((s, b) => s + b.remaining_balance, 0)
      return {
        columns: [
          { header: 'Borrowing #', key: 'ref', width: 20 },
          { header: 'Borrower', key: 'borrower', width: 26 },
          { header: 'Borrowed Date', key: 'dt', width: 20 },
          { header: 'Due Date', key: 'due', width: 16 },
          { header: 'Original', key: 'orig', width: 16, align: 'right' },
          { header: 'Remaining', key: 'rem', width: 16, align: 'right' },
          { header: 'Status', key: 'status', width: 16 },
        ],
        rows: items.map((b) => ({
          ref: b.borrowing_number,
          borrower: b.borrower_name,
          dt: formatDateTime(b.borrowed_datetime),
          due: formatDate(b.expected_repayment_date),
          orig: formatCurrency(b.original_amount),
          rem: formatCurrency(b.remaining_balance),
          status: b.status.toUpperCase(),
        })),
        totalsRow: {
          ref: 'TOTAL',
          borrower: `${items.length} records`,
          dt: '',
          due: '',
          orig: formatCurrency(totalOrig),
          rem: formatCurrency(totalRem),
          status: '',
        },
      }
    }

    case 'repayment_history': {
      const items = store.repayments.filter((r) => r.status === 'posted' && inRange(r.repayment_datetime))
      const total = items.reduce((s, r) => s + r.amount, 0)
      return {
        columns: [
          { header: 'Repayment #', key: 'ref', width: 20 },
          { header: 'Borrowing #', key: 'brw', width: 20 },
          { header: 'Borrower', key: 'borrower', width: 26 },
          { header: 'Date/Time', key: 'dt', width: 22 },
          { header: 'Method', key: 'method', width: 14 },
          { header: 'Amount', key: 'amt', width: 16, align: 'right' },
        ],
        rows: items.map((r) => ({
          ref: r.repayment_number,
          brw: r.borrowing_number,
          borrower: r.borrower_name,
          dt: formatDateTime(r.repayment_datetime),
          method: r.payment_method,
          amt: formatCurrency(r.amount),
        })),
        totalsRow: { ref: 'TOTAL', brw: '', borrower: '', dt: '', method: '', amt: formatCurrency(total) },
      }
    }

    case 'bank_deposit': {
      const items = store.deposits.filter((d) => d.status === 'posted' && inRange(d.deposit_date))
      const total = items.reduce((s, d) => s + d.amount, 0)
      return {
        columns: [
          { header: 'Deposit #', key: 'ref', width: 20 },
          { header: 'Date', key: 'dt', width: 16 },
          { header: 'Period', key: 'period', width: 24 },
          { header: 'Bank Name', key: 'bank', width: 26 },
          { header: 'Slip #', key: 'slip', width: 18 },
          { header: 'Amount', key: 'amt', width: 16, align: 'right' },
        ],
        rows: items.map((d) => ({
          ref: d.deposit_number,
          dt: formatDate(d.deposit_date),
          period: d.collection_period,
          bank: d.bank_name,
          slip: d.deposit_slip_number,
          amt: formatCurrency(d.amount),
        })),
        totalsRow: { ref: 'TOTAL', dt: '', period: '', bank: '', slip: '', amt: formatCurrency(total) },
      }
    }

    case 'cash_reconciliation':
    case 'shortage_excess': {
      const items = store.reconciliations.filter((r) => {
        if (!inRange(r.reconciliation_date)) return false
        if (selectedReport.value === 'shortage_excess') return r.discrepancy !== 0
        return true
      })
      const totalDisc = items.reduce((s, r) => s + r.discrepancy, 0)
      return {
        columns: [
          { header: 'Rec #', key: 'ref', width: 20 },
          { header: 'Date', key: 'dt', width: 16 },
          { header: 'Expected Cash', key: 'exp', width: 18, align: 'right' },
          { header: 'Actual Counted', key: 'act', width: 18, align: 'right' },
          { header: 'Shortage/Excess', key: 'disc', width: 18, align: 'right' },
          { header: 'Explanation', key: 'expNote', width: 32 },
          { header: 'Status', key: 'status', width: 16 },
        ],
        rows: items.map((r) => ({
          ref: r.reconciliation_number,
          dt: formatDate(r.reconciliation_date),
          exp: formatCurrency(r.expected_cash),
          act: formatCurrency(r.actual_cash_counted),
          disc: formatCurrency(r.discrepancy),
          expNote: r.discrepancy_explanation || 'Balanced',
          status: r.review_status.toUpperCase(),
        })),
        totalsRow: { ref: 'NET DISCREPANCY', dt: '', exp: '', act: '', disc: formatCurrency(totalDisc), expNote: '', status: '' },
      }
    }

    case 'complete_ledger': {
      const items = store.ledger.filter((l) => inRange(l.transaction_datetime))
      const totalIn = items.reduce((s, l) => s + l.cash_in, 0)
      const totalOut = items.reduce((s, l) => s + l.cash_out, 0)
      return {
        columns: [
          { header: 'Date/Time', key: 'dt', width: 22 },
          { header: 'Reference #', key: 'ref', width: 20 },
          { header: 'Type', key: 'type', width: 20 },
          { header: 'Description', key: 'desc', width: 34 },
          { header: 'Cash In', key: 'in', width: 15, align: 'right' },
          { header: 'Cash Out', key: 'out', width: 15, align: 'right' },
          { header: 'Balance', key: 'bal', width: 16, align: 'right' },
        ],
        rows: items.map((l) => ({
          dt: formatDateTime(l.transaction_datetime),
          ref: l.reference_number,
          type: l.transaction_type.replace(/_/g, ' ').toUpperCase(),
          desc: l.description,
          in: l.cash_in > 0 ? formatCurrency(l.cash_in) : '—',
          out: l.cash_out > 0 ? formatCurrency(l.cash_out) : '—',
          bal: formatCurrency(l.running_balance),
        })),
        totalsRow: {
          dt: 'TOTALS',
          ref: '',
          type: '',
          desc: '',
          in: formatCurrency(totalIn),
          out: formatCurrency(totalOut),
          bal: items.length ? formatCurrency(items[items.length - 1].running_balance) : formatCurrency(0),
        },
      }
    }
  }
})

function getWeekKey(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`)
  const start = new Date(d)
  start.setDate(d.getDate() - d.getDay())
  return `Week of ${start.toISOString().slice(0, 10)}`
}

async function handleExcel() {
  await exportToExcel({
    fileName: `CWSI-${selectedReport.value}-${new Date().toISOString().slice(0, 10)}`,
    companyName: store.settings.company_name,
    reportTitle: currentReportTitle.value,
    reportingPeriod: reportingPeriodLabel.value,
    ...reportPayload.value,
  })
}

function handlePdf() {
  exportToPdf({
    fileName: `CWSI-${selectedReport.value}-${new Date().toISOString().slice(0, 10)}`,
    companyName: store.settings.company_name,
    reportTitle: currentReportTitle.value,
    reportingPeriod: reportingPeriodLabel.value,
    ...reportPayload.value,
  })
}
</script>

<template>
  <div class="grid grid-cols-1 gap-6 lg:grid-cols-4">
    <!-- Report Selector Sidebar -->
    <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-1">
      <h2 class="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Financial Reports</h2>
      <div class="space-y-1">
        <button
          v-for="r in reportList"
          :key="r.id"
          type="button"
          class="w-full rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors"
          :class="
            selectedReport === r.id
              ? 'bg-[#0F2744] text-white'
              : 'text-slate-700 hover:bg-slate-100'
          "
          @click="selectedReport = r.id"
        >
          {{ r.label }}
        </button>
      </div>
    </div>

    <!-- Report Preview & Export -->
    <div class="space-y-4 lg:col-span-3">
      <div class="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div class="flex flex-wrap items-end gap-3">
          <div>
            <label class="block text-[11px] font-semibold uppercase text-slate-500">From Date</label>
            <input
              v-model="dateFrom"
              type="date"
              class="mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#0F2744] focus:outline-none"
            />
          </div>
          <div>
            <label class="block text-[11px] font-semibold uppercase text-slate-500">To Date</label>
            <input
              v-model="dateTo"
              type="date"
              class="mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#0F2744] focus:outline-none"
            />
          </div>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            @click="handleExcel"
          >
            <FileSpreadsheet class="h-4 w-4 text-emerald-700" />
            Export Excel
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2744] px-3 py-2 text-xs font-semibold text-white hover:bg-[#16365E]"
            @click="handlePdf"
          >
            <FileText class="h-4 w-4" />
            Export PDF
          </button>
        </div>
      </div>

      <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div class="border-b border-slate-200 bg-slate-50 px-5 py-3">
          <div class="text-sm font-bold text-slate-900">{{ store.settings.company_name }}</div>
          <div class="text-xs font-semibold text-slate-700">{{ currentReportTitle }}</div>
          <div class="text-[11px] text-slate-500">Period: {{ reportingPeriodLabel }}</div>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th
                  v-for="col in reportPayload.columns"
                  :key="col.key"
                  class="px-4 py-3 font-semibold"
                  :class="col.align === 'right' ? 'text-right' : ''"
                >
                  {{ col.header }}
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-if="reportPayload.rows.length === 0">
                <td :colspan="reportPayload.columns.length" class="px-4 py-10 text-center text-sm text-slate-400">
                  No records found for this report and date range.
                </td>
              </tr>
              <tr v-for="(row, idx) in reportPayload.rows" :key="idx" class="hover:bg-slate-50/80">
                <td
                  v-for="col in reportPayload.columns"
                  :key="col.key"
                  class="px-4 py-2.5"
                  :class="col.align === 'right' ? 'text-right font-mono-num' : ''"
                >
                  {{ row[col.key] }}
                </td>
              </tr>
              <tr v-if="reportPayload.totalsRow" class="border-t-2 border-slate-300 bg-slate-100 font-bold text-slate-900">
                <td
                  v-for="col in reportPayload.columns"
                  :key="col.key"
                  class="px-4 py-3"
                  :class="col.align === 'right' ? 'text-right font-mono-num' : ''"
                >
                  {{ reportPayload.totalsRow[col.key] }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>
