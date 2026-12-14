<script setup lang="ts">
import { computed, ref } from 'vue'
import { Search, FileSpreadsheet, FileText, Lock } from 'lucide-vue-next'
import BaseBadge from '@/components/ui/BaseBadge.vue'
import { currentPhysicalCash, store } from '@/services/dataStore'
import { exportToExcel, exportToPdf } from '@/services/exportService'
import { formatCurrency, formatDateTime } from '@/utils/formatters'

const searchRef = ref('')
const filterType = ref('')
const dateFrom = ref('')
const dateTo = ref('')

const filteredLedger = computed(() => {
  const q = searchRef.value.trim().toLowerCase()
  return store.ledger.filter((entry) => {
    if (q) {
      const match =
        entry.reference_number.toLowerCase().includes(q) ||
        entry.entry_number.toLowerCase().includes(q) ||
        entry.related_party.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q)
      if (!match) return false
    }
    if (filterType.value && entry.transaction_type !== filterType.value) return false
    const d = entry.transaction_datetime.slice(0, 10)
    if (dateFrom.value && d < dateFrom.value) return false
    if (dateTo.value && d > dateTo.value) return false
    return true
  })
})

const totalCashIn = computed(() => filteredLedger.value.reduce((s, e) => s + e.cash_in, 0))
const totalCashOut = computed(() => filteredLedger.value.reduce((s, e) => s + e.cash_out, 0))

function typeLabel(t: string): string {
  return t.replace(/_/g, ' ').toUpperCase()
}

function buildExportPayload() {
  const columns = [
    { header: 'Date & Time', key: 'dt', width: 22 },
    { header: 'Reference #', key: 'ref', width: 20 },
    { header: 'Type', key: 'type', width: 20 },
    { header: 'Description', key: 'desc', width: 36 },
    { header: 'Related Party', key: 'party', width: 26 },
    { header: 'Cash In', key: 'in', width: 15, align: 'right' as const },
    { header: 'Cash Out', key: 'out', width: 15, align: 'right' as const },
    { header: 'Running Balance', key: 'bal', width: 18, align: 'right' as const },
    { header: 'Recorded By', key: 'by', width: 18 },
  ]
  const rows = filteredLedger.value.map((e) => ({
    dt: formatDateTime(e.transaction_datetime),
    ref: e.reference_number,
    type: typeLabel(e.transaction_type),
    desc: e.description,
    party: e.related_party,
    in: e.cash_in > 0 ? formatCurrency(e.cash_in) : '—',
    out: e.cash_out > 0 ? formatCurrency(e.cash_out) : '—',
    bal: formatCurrency(e.running_balance),
    by: e.recorded_by,
  }))
  const totalsRow = {
    dt: 'TOTALS',
    ref: '',
    type: '',
    desc: `Opening Cash: ${formatCurrency(store.settings.opening_cash_balance)}`,
    party: '',
    in: formatCurrency(totalCashIn.value),
    out: formatCurrency(totalCashOut.value),
    bal: formatCurrency(currentPhysicalCash.value),
    by: '',
  }
  return { columns, rows, totalsRow }
}

async function handleExcel() {
  const { columns, rows, totalsRow } = buildExportPayload()
  await exportToExcel({
    fileName: `CWSI-Cash-Ledger-${new Date().toISOString().slice(0, 10)}`,
    companyName: store.settings.company_name,
    reportTitle: 'Physical Cash Accountability Ledger',
    reportingPeriod: dateFrom.value || dateTo.value ? `${dateFrom.value || 'Start'} to ${dateTo.value || 'Present'}` : 'All Posted Dates',
    columns,
    rows,
    totalsRow,
  })
}

function handlePdf() {
  const { columns, rows, totalsRow } = buildExportPayload()
  exportToPdf({
    fileName: `CWSI-Cash-Ledger-${new Date().toISOString().slice(0, 10)}`,
    companyName: store.settings.company_name,
    reportTitle: 'Physical Cash Accountability Ledger',
    reportingPeriod: dateFrom.value || dateTo.value ? `${dateFrom.value || 'Start'} to ${dateTo.value || 'Present'}` : 'All Posted Dates',
    columns,
    rows,
    totalsRow,
  })
}
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div class="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-600">
        <Lock class="h-3.5 w-3.5 text-slate-500" />
        <span>
          Immutable physical cash ledger • Opening Balance:
          <strong class="font-mono-num text-slate-900">{{ formatCurrency(store.settings.opening_cash_balance) }}</strong>
        </span>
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

    <!-- Filters -->
    <div class="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-4">
      <div class="relative">
        <Search class="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
        <input
          v-model="searchRef"
          type="text"
          placeholder="Search ref #, party, or description..."
          class="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-[#0F2744] focus:outline-none"
        />
      </div>
      <select
        v-model="filterType"
        class="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
      >
        <option value="">All Transaction Types</option>
        <option value="customer_collection">Customer Collection</option>
        <option value="cash_borrowing">Cash Borrowing</option>
        <option value="borrowing_repayment">Borrowing Repayment</option>
        <option value="bank_deposit">Bank Deposit</option>
        <option value="reversal">Reversal</option>
      </select>
      <input
        v-model="dateFrom"
        type="date"
        class="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
      />
      <input
        v-model="dateTo"
        type="date"
        class="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
      />
    </div>

    <!-- Ledger Table -->
    <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th class="px-4 py-3 font-semibold">Date &amp; Time</th>
              <th class="px-4 py-3 font-semibold">Reference #</th>
              <th class="px-4 py-3 font-semibold">Type</th>
              <th class="px-4 py-3 font-semibold">Description</th>
              <th class="px-4 py-3 font-semibold">Related Party</th>
              <th class="px-4 py-3 text-right font-semibold">Cash In</th>
              <th class="px-4 py-3 text-right font-semibold">Cash Out</th>
              <th class="px-4 py-3 text-right font-semibold">Running Balance</th>
              <th class="px-4 py-3 font-semibold">Recorded By</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-if="filteredLedger.length === 0">
              <td colspan="9" class="px-4 py-10 text-center text-sm text-slate-400">
                No cash ledger entries found. Non-cash transactions do not appear in the physical cash ledger.
              </td>
            </tr>
            <tr
              v-for="entry in filteredLedger"
              :key="entry.id"
              class="hover:bg-slate-50/80"
              :class="entry.is_reversal ? 'bg-red-50/40' : ''"
            >
              <td class="px-4 py-3 whitespace-nowrap text-slate-600">{{ formatDateTime(entry.transaction_datetime) }}</td>
              <td class="px-4 py-3 font-mono-num font-semibold text-slate-900">{{ entry.reference_number }}</td>
              <td class="px-4 py-3">
                <BaseBadge
                  :variant="
                    entry.is_reversal
                      ? 'red'
                      : entry.cash_in > 0
                        ? 'green'
                        : entry.transaction_type === 'cash_borrowing'
                          ? 'orange'
                          : 'slate'
                  "
                >
                  {{ typeLabel(entry.transaction_type) }}
                </BaseBadge>
              </td>
              <td class="px-4 py-3 text-slate-700">{{ entry.description }}</td>
              <td class="px-4 py-3 text-slate-700">{{ entry.related_party }}</td>
              <td class="px-4 py-3 text-right font-mono-num font-semibold text-emerald-700">
                {{ entry.cash_in > 0 ? formatCurrency(entry.cash_in) : '—' }}
              </td>
              <td class="px-4 py-3 text-right font-mono-num font-semibold text-red-700">
                {{ entry.cash_out > 0 ? formatCurrency(entry.cash_out) : '—' }}
              </td>
              <td class="px-4 py-3 text-right font-mono-num font-bold text-[#0F2744]">
                {{ formatCurrency(entry.running_balance) }}
              </td>
              <td class="px-4 py-3 text-slate-600">{{ entry.recorded_by }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
