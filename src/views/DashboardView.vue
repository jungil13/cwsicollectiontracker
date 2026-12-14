<script setup lang="ts">
import { computed, ref } from 'vue'
import { Bar } from 'vue-chartjs'
import {
  Chart as ChartJS,
  Title,
  Tooltip,
  Legend,
  BarElement,
  CategoryScale,
  LinearScale,
} from 'chart.js'
import {
  ArrowDownLeft,
  ArrowUpRight,
  AlertTriangle,
  Landmark,
  Wallet,
  Scale,
  RotateCcw,
} from 'lucide-vue-next'
import StatCard from '@/components/ui/StatCard.vue'
import BaseBadge from '@/components/ui/BaseBadge.vue'
import { borrowingsWithStatus, store } from '@/services/dataStore'
import { calculateDashboardSummary } from '@/services/financialEngine'
import { formatCurrency, formatDate, formatDateTime, todayIsoDate } from '@/utils/formatters'

ChartJS.register(Title, Tooltip, Legend, BarElement, CategoryScale, LinearScale)

const dateFrom = ref('')
const dateTo = ref('')
const billingPeriod = ref('')

const availableBillingPeriods = computed(() => {
  const periods = new Set<string>()
  store.collections.forEach((c) => periods.add(c.billing_period))
  store.deposits.forEach((d) => periods.add(d.collection_period))
  return Array.from(periods).sort().reverse()
})

const summary = computed(() =>
  calculateDashboardSummary({
    openingCash: store.settings.opening_cash_balance,
    collections: store.collections,
    borrowings: store.borrowings,
    repayments: store.repayments,
    deposits: store.deposits,
    reconciliations: store.reconciliations,
    ledger: store.ledger,
    dateFrom: dateFrom.value || undefined,
    dateTo: dateTo.value || undefined,
    billingPeriod: billingPeriod.value || undefined,
  })
)

const recentCollections = computed(() => store.collections.slice(0, 5))
const recentBorrowings = computed(() => borrowingsWithStatus.value.slice(0, 5))
const recentRepayments = computed(() => store.repayments.slice(0, 5))
const recentDeposits = computed(() => store.deposits.slice(0, 5))

const upcomingAndOverdue = computed(() => {
  const today = todayIsoDate()
  return borrowingsWithStatus.value
    .filter((b) => b.remaining_balance > 0 && b.approval_status === 'approved' && b.status !== 'reversed')
    .sort((a, b) => a.expected_repayment_date.localeCompare(b.expected_repayment_date))
    .map((b) => ({
      ...b,
      isOverdue: b.expected_repayment_date < today,
    }))
    .slice(0, 6)
})

const chartData = computed(() => {
  const dateMap = new Map<string, { collections: number; deposits: number; borrowings: number }>()

  const ensureDate = (d: string) => {
    if (!dateMap.has(d)) dateMap.set(d, { collections: 0, deposits: 0, borrowings: 0 })
    return dateMap.get(d)!
  }

  for (const c of store.collections) {
    if (c.status !== 'posted') continue
    const d = c.payment_datetime.slice(0, 10)
    if (dateFrom.value && d < dateFrom.value) continue
    if (dateTo.value && d > dateTo.value) continue
    ensureDate(d).collections += c.amount
  }

  for (const dep of store.deposits) {
    if (dep.status !== 'posted') continue
    const d = dep.deposit_date.slice(0, 10)
    if (dateFrom.value && d < dateFrom.value) continue
    if (dateTo.value && d > dateTo.value) continue
    ensureDate(d).deposits += dep.amount
  }

  for (const brw of store.borrowings) {
    if (brw.approval_status !== 'approved' || brw.status === 'reversed') continue
    const d = brw.borrowed_datetime.slice(0, 10)
    if (dateFrom.value && d < dateFrom.value) continue
    if (dateTo.value && d > dateTo.value) continue
    ensureDate(d).borrowings += brw.original_amount
  }

  const labels = Array.from(dateMap.keys()).sort()
  return {
    labels,
    datasets: [
      {
        label: 'Customer Collections',
        backgroundColor: '#059669',
        borderRadius: 4,
        data: labels.map((l) => dateMap.get(l)!.collections),
      },
      {
        label: 'Bank Deposits',
        backgroundColor: '#0F2744',
        borderRadius: 4,
        data: labels.map((l) => dateMap.get(l)!.deposits),
      },
      {
        label: 'Cash Borrowings',
        backgroundColor: '#D97706',
        borderRadius: 4,
        data: labels.map((l) => dateMap.get(l)!.borrowings),
      },
    ],
  }
})

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { position: 'bottom' as const },
  },
  scales: {
    y: {
      beginAtZero: true,
      ticks: {
        callback: (val: string | number) => `₱${Number(val).toLocaleString()}`,
      },
    },
  },
}

function clearFilters() {
  dateFrom.value = ''
  dateTo.value = ''
  billingPeriod.value = ''
}
</script>

<template>
  <div class="space-y-6">
    <!-- Filter Bar -->
    <div class="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div>
        <label class="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">From Date</label>
        <input
          v-model="dateFrom"
          type="date"
          class="mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#0F2744] focus:outline-none"
        />
      </div>
      <div>
        <label class="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">To Date</label>
        <input
          v-model="dateTo"
          type="date"
          class="mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#0F2744] focus:outline-none"
        />
      </div>
      <div>
        <label class="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Collection Period</label>
        <select
          v-model="billingPeriod"
          class="mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#0F2744] focus:outline-none"
        >
          <option value="">All Periods</option>
          <option v-for="p in availableBillingPeriods" :key="p" :value="p">{{ p }}</option>
        </select>
      </div>
      <button
        v-if="dateFrom || dateTo || billingPeriod"
        type="button"
        class="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
        @click="clearFilters"
      >
        Reset Filters
      </button>
    </div>

    <!-- Primary KPI Grid -->
    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Total Customer Collections"
        :value="formatCurrency(summary.totalCollections)"
        :subtitle="`Cash: ${formatCurrency(summary.cashCollections)} | Non-Cash: ${formatCurrency(summary.nonCashCollections)}`"
        tone="green"
      >
        <template #icon><ArrowDownLeft class="h-4 w-4 text-emerald-600" /></template>
      </StatCard>

      <StatCard
        label="Total Borrower Repayments"
        :value="formatCurrency(summary.totalRepayments)"
        :subtitle="`Cash Repaid: ${formatCurrency(summary.cashRepayments)}`"
        tone="green"
      >
        <template #icon><RotateCcw class="h-4 w-4 text-emerald-600" /></template>
      </StatCard>

      <StatCard
        label="Total Cash Borrowed"
        :value="formatCurrency(summary.totalBorrowed)"
        subtitle="Released from physical cash"
        tone="orange"
      >
        <template #icon><ArrowUpRight class="h-4 w-4 text-amber-600" /></template>
      </StatCard>

      <StatCard
        label="Outstanding Borrowing Balance"
        :value="formatCurrency(summary.outstandingBorrowingBalance)"
        :subtitle="
          summary.overdueBorrowingsCount > 0
            ? `${summary.overdueBorrowingsCount} overdue (${formatCurrency(summary.overdueBorrowingBalance)})`
            : 'No overdue borrowings'
        "
        :tone="summary.overdueBorrowingsCount > 0 ? 'red' : 'orange'"
      >
        <template #icon><AlertTriangle class="h-4 w-4 text-amber-600" /></template>
      </StatCard>

      <StatCard
        label="Total Bank Deposits"
        :value="formatCurrency(summary.totalBankDeposits)"
        subtitle="Posted bank deposits"
        tone="navy"
      >
        <template #icon><Landmark class="h-4 w-4 text-[#0F2744]" /></template>
      </StatCard>

      <StatCard
        label="Expected Cash on Hand"
        :value="formatCurrency(summary.expectedCashOnHand)"
        subtitle="Calculated from posted cash ledger"
        tone="navy"
      >
        <template #icon><Wallet class="h-4 w-4 text-[#0F2744]" /></template>
      </StatCard>

      <StatCard
        label="Actual Cash (Latest Count)"
        :value="summary.actualCashOnHand !== null ? formatCurrency(summary.actualCashOnHand) : 'Not Reconciled'"
        :subtitle="summary.latestReconciliationDate ? `As of ${formatDate(summary.latestReconciliationDate)}` : 'No reconciliation yet'"
        tone="neutral"
      >
        <template #icon><Scale class="h-4 w-4 text-slate-500" /></template>
      </StatCard>

      <StatCard
        label="Cash Shortage / Excess"
        :value="summary.latestDiscrepancy !== null ? formatCurrency(summary.latestDiscrepancy) : '—'"
        :subtitle="
          summary.latestDiscrepancy === null
            ? 'Pending reconciliation'
            : summary.latestDiscrepancy < 0
              ? 'Cash Shortage Detected'
              : summary.latestDiscrepancy > 0
                ? 'Cash Excess Detected'
                : 'Balanced'
        "
        :tone="
          summary.latestDiscrepancy === null
            ? 'neutral'
            : summary.latestDiscrepancy < 0
              ? 'red'
              : 'green'
        "
      />
    </div>

    <!-- Chart + Upcoming/Overdue Repayments -->
    <div class="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
        <div class="mb-4 flex items-center justify-between">
          <div>
            <h2 class="text-sm font-semibold text-slate-900">Collections, Deposits &amp; Borrowings</h2>
            <p class="text-xs text-slate-500">Daily cash movement comparison from posted records</p>
          </div>
        </div>
        <div class="h-72">
          <Bar v-if="chartData.labels.length > 0" :data="chartData" :options="chartOptions" />
          <div v-else class="flex h-full items-center justify-center text-sm text-slate-400">
            No transactions in selected period.
          </div>
        </div>
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 class="text-sm font-semibold text-slate-900">Upcoming &amp; Overdue Repayments</h2>
        <p class="mb-3 text-xs text-slate-500">Active borrowings requiring liquidation</p>
        <div v-if="upcomingAndOverdue.length === 0" class="py-8 text-center text-xs text-slate-400">
          No outstanding borrowings.
        </div>
        <div v-else class="space-y-2.5">
          <div
            v-for="item in upcomingAndOverdue"
            :key="item.id"
            class="rounded-lg border p-3"
            :class="item.isOverdue ? 'border-red-200 bg-red-50/70' : 'border-slate-200 bg-slate-50'"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold text-slate-900">{{ item.borrower_name }}</span>
              <BaseBadge :variant="item.isOverdue ? 'red' : 'orange'">
                {{ item.isOverdue ? 'OVERDUE' : 'Due ' + formatDate(item.expected_repayment_date) }}
              </BaseBadge>
            </div>
            <div class="mt-1 flex items-center justify-between text-xs text-slate-600">
              <span>{{ item.borrowing_number }}</span>
              <span class="font-mono-num font-semibold text-slate-900">
                {{ formatCurrency(item.remaining_balance) }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Recent Activity Tables -->
    <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <!-- Recent Customer Payments -->
      <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 class="mb-3 text-sm font-semibold text-slate-900">Recent Customer Payments</h2>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-slate-200 text-slate-500">
              <tr>
                <th class="pb-2 font-semibold">Receipt #</th>
                <th class="pb-2 font-semibold">Customer</th>
                <th class="pb-2 font-semibold">Method</th>
                <th class="pb-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-if="recentCollections.length === 0">
                <td colspan="4" class="py-6 text-center text-slate-400">No payments recorded yet.</td>
              </tr>
              <tr v-for="c in recentCollections" :key="c.id">
                <td class="py-2 font-mono-num font-medium text-slate-800">{{ c.receipt_number }}</td>
                <td class="py-2 text-slate-700">{{ c.customer_name }}</td>
                <td class="py-2">
                  <BaseBadge :variant="c.payment_method === 'Cash' ? 'green' : 'blue'">{{ c.payment_method }}</BaseBadge>
                </td>
                <td class="py-2 text-right font-mono-num font-semibold text-emerald-700">
                  {{ formatCurrency(c.amount) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Recent Bank Deposits -->
      <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 class="mb-3 text-sm font-semibold text-slate-900">Recent Bank Deposits</h2>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-slate-200 text-slate-500">
              <tr>
                <th class="pb-2 font-semibold">Deposit #</th>
                <th class="pb-2 font-semibold">Bank &amp; Slip</th>
                <th class="pb-2 font-semibold">Date</th>
                <th class="pb-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-if="recentDeposits.length === 0">
                <td colspan="4" class="py-6 text-center text-slate-400">No bank deposits recorded yet.</td>
              </tr>
              <tr v-for="d in recentDeposits" :key="d.id">
                <td class="py-2 font-mono-num font-medium text-slate-800">{{ d.deposit_number }}</td>
                <td class="py-2 text-slate-700">{{ d.bank_name }} ({{ d.deposit_slip_number }})</td>
                <td class="py-2 text-slate-500">{{ formatDate(d.deposit_date) }}</td>
                <td class="py-2 text-right font-mono-num font-semibold text-slate-900">
                  {{ formatCurrency(d.amount) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Recent Borrowings -->
      <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 class="mb-3 text-sm font-semibold text-slate-900">Recent Cash Borrowings</h2>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-slate-200 text-slate-500">
              <tr>
                <th class="pb-2 font-semibold">Ref #</th>
                <th class="pb-2 font-semibold">Borrower</th>
                <th class="pb-2 font-semibold">Status</th>
                <th class="pb-2 text-right font-semibold">Remaining</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-if="recentBorrowings.length === 0">
                <td colspan="4" class="py-6 text-center text-slate-400">No borrowings recorded yet.</td>
              </tr>
              <tr v-for="b in recentBorrowings" :key="b.id">
                <td class="py-2 font-mono-num font-medium text-slate-800">{{ b.borrowing_number }}</td>
                <td class="py-2 text-slate-700">{{ b.borrower_name }}</td>
                <td class="py-2">
                  <BaseBadge :variant="b.status === 'overdue' ? 'red' : b.status === 'fully_paid' ? 'green' : 'orange'">
                    {{ b.status.replace('_', ' ').toUpperCase() }}
                  </BaseBadge>
                </td>
                <td class="py-2 text-right font-mono-num font-semibold text-amber-700">
                  {{ formatCurrency(b.remaining_balance) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Recent Repayments -->
      <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 class="mb-3 text-sm font-semibold text-slate-900">Recent Repayments</h2>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-slate-200 text-slate-500">
              <tr>
                <th class="pb-2 font-semibold">Repayment #</th>
                <th class="pb-2 font-semibold">Borrower</th>
                <th class="pb-2 font-semibold">Date</th>
                <th class="pb-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-if="recentRepayments.length === 0">
                <td colspan="4" class="py-6 text-center text-slate-400">No repayments recorded yet.</td>
              </tr>
              <tr v-for="r in recentRepayments" :key="r.id">
                <td class="py-2 font-mono-num font-medium text-slate-800">{{ r.repayment_number }}</td>
                <td class="py-2 text-slate-700">{{ r.borrower_name }}</td>
                <td class="py-2 text-slate-500">{{ formatDateTime(r.repayment_datetime) }}</td>
                <td class="py-2 text-right font-mono-num font-semibold text-emerald-700">
                  {{ formatCurrency(r.amount) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>
