<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { Scale, Plus, AlertTriangle, CheckCircle2, Eye } from 'lucide-vue-next'
import BaseBadge from '@/components/ui/BaseBadge.vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import { postReconciliation, store, updateReconciliationReview } from '@/services/dataStore'
import { calculateDiscrepancy, calculateExpectedCash } from '@/services/financialEngine'
import type { CashReconciliation, ReviewStatus } from '@/types/financial'
import { formatCurrency, formatDate, roundCurrency, todayIsoDate } from '@/utils/formatters'

const showAddModal = ref(false)
const selectedRec = ref<CashReconciliation | null>(null)
const reviewStatusInput = ref<ReviewStatus>('reviewed')
const reviewNotesInput = ref('')
const submitting = ref(false)
const formError = ref('')

// Auto-computed totals from posted ledger entries up to selected reconciliation date
const form = reactive({
  reconciliation_date: todayIsoDate(),
  opening_cash: store.settings.opening_cash_balance,
  other_cash_inflows: 0,
  other_cash_outflows: 0,
  actual_cash_counted: '',
  discrepancy_explanation: '',
  attachment_name: '',
  reconciled_by: store.user?.full_name ?? '',
})

const computedCashStats = computed(() => {
  const cutoff = form.reconciliation_date
  const postedEntries = store.ledger.filter((l) => l.transaction_datetime.slice(0, 10) <= cutoff)

  const cashCollections = roundCurrency(
    postedEntries
      .filter((l) => l.transaction_type === 'customer_collection')
      .reduce((s, l) => s + l.cash_in, 0) -
      postedEntries
        .filter((l) => l.transaction_type === 'reversal' && l.source_table === 'collections')
        .reduce((s, l) => s + l.cash_out, 0)
  )
  const cashRepayments = roundCurrency(
    postedEntries
      .filter((l) => l.transaction_type === 'borrowing_repayment')
      .reduce((s, l) => s + l.cash_in, 0)
  )
  const cashReleases = roundCurrency(
    postedEntries
      .filter((l) => l.transaction_type === 'cash_borrowing')
      .reduce((s, l) => s + l.cash_out, 0)
  )
  const bankDeposits = roundCurrency(
    postedEntries
      .filter((l) => l.transaction_type === 'bank_deposit')
      .reduce((s, l) => s + l.cash_out, 0)
  )

  return { cashCollections, cashRepayments, cashReleases, bankDeposits }
})

const expectedCash = computed(() =>
  calculateExpectedCash({
    openingCash: Number(form.opening_cash) || 0,
    cashCollections: computedCashStats.value.cashCollections,
    cashRepayments: computedCashStats.value.cashRepayments,
    cashBorrowingsReleased: computedCashStats.value.cashReleases,
    bankDeposits: computedCashStats.value.bankDeposits,
    otherDocumentedInflows: Number(form.other_cash_inflows) || 0,
    otherApprovedOutflows: Number(form.other_cash_outflows) || 0,
  })
)

const liveDiscrepancy = computed(() => {
  if (form.actual_cash_counted === '') return null
  const actual = Number(form.actual_cash_counted)
  if (Number.isNaN(actual)) return null
  return calculateDiscrepancy(actual, expectedCash.value)
})

function openAddModal() {
  formError.value = ''
  form.reconciliation_date = todayIsoDate()
  form.opening_cash = store.settings.opening_cash_balance
  form.other_cash_inflows = 0
  form.other_cash_outflows = 0
  form.actual_cash_counted = ''
  form.discrepancy_explanation = ''
  form.attachment_name = ''
  form.reconciled_by = store.user?.full_name ?? 'Cashier'
  showAddModal.value = true
}

function openReviewModal(rec: CashReconciliation) {
  selectedRec.value = rec
  reviewStatusInput.value = rec.review_status
  reviewNotesInput.value = rec.review_notes ?? ''
}

function handleAttachment(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (file) form.attachment_name = file.name
}

async function handleSubmit() {
  formError.value = ''
  const actual = Number(form.actual_cash_counted)
  if (form.actual_cash_counted === '' || Number.isNaN(actual) || actual < 0) {
    formError.value = 'Enter a valid actual physical cash count.'
    return
  }

  submitting.value = true
  try {
    await postReconciliation({
      reconciliation_date: form.reconciliation_date,
      opening_cash: Number(form.opening_cash) || 0,
      total_cash_collections: computedCashStats.value.cashCollections,
      total_cash_repayments: computedCashStats.value.cashRepayments,
      total_cash_releases: computedCashStats.value.cashReleases,
      total_bank_deposits: computedCashStats.value.bankDeposits,
      other_cash_inflows: Number(form.other_cash_inflows) || 0,
      other_cash_outflows: Number(form.other_cash_outflows) || 0,
      actual_cash_counted: actual,
      discrepancy_explanation: form.discrepancy_explanation,
      attachment_name: form.attachment_name || undefined,
      reconciled_by: form.reconciled_by,
    })
    showAddModal.value = false
  } catch (err: unknown) {
    formError.value = err instanceof Error ? err.message : 'Failed to post reconciliation.'
  } finally {
    submitting.value = false
  }
}

async function handleSaveReview() {
  if (!selectedRec.value) return
  submitting.value = true
  try {
    await updateReconciliationReview(selectedRec.value.id, reviewStatusInput.value, reviewNotesInput.value)
    selectedRec.value = null
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div class="flex items-start gap-3">
        <div class="rounded-lg bg-[#0F2744]/10 p-2 text-[#0F2744]">
          <Scale class="h-5 w-5" />
        </div>
        <div>
          <h2 class="text-sm font-semibold text-slate-900">Daily Cash Accountability Reconciliation</h2>
          <p class="text-xs text-slate-500">
            Expected Cash = Opening + Cash Collections + Cash Repayments - Cash Borrowings - Bank Deposits +/- Other Adjustments.
          </p>
        </div>
      </div>

      <button
        type="button"
        class="inline-flex items-center gap-2 rounded-lg bg-[#0F2744] px-4 py-2 text-sm font-semibold text-white hover:bg-[#16365E]"
        @click="openAddModal"
      >
        <Plus class="h-4 w-4" />
        <span>Perform Daily Reconciliation</span>
      </button>
    </div>

    <!-- Reconciliation History Table -->
    <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th class="px-4 py-3 font-semibold">Rec #</th>
              <th class="px-4 py-3 font-semibold">Date</th>
              <th class="px-4 py-3 text-right font-semibold">Expected Cash</th>
              <th class="px-4 py-3 text-right font-semibold">Actual Counted</th>
              <th class="px-4 py-3 text-right font-semibold">Shortage / Excess</th>
              <th class="px-4 py-3 font-semibold">Explanation</th>
              <th class="px-4 py-3 font-semibold">Review Status</th>
              <th class="px-4 py-3 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-if="store.reconciliations.length === 0">
              <td colspan="8" class="px-4 py-10 text-center text-sm text-slate-400">
                No cash reconciliations recorded yet.
              </td>
            </tr>
            <tr
              v-for="rec in store.reconciliations"
              :key="rec.id"
              class="hover:bg-slate-50/80"
              :class="rec.discrepancy < 0 ? 'bg-red-50/50' : ''"
            >
              <td class="px-4 py-3 font-mono-num font-semibold text-slate-900">{{ rec.reconciliation_number }}</td>
              <td class="px-4 py-3 text-slate-600">{{ formatDate(rec.reconciliation_date) }}</td>
              <td class="px-4 py-3 text-right font-mono-num text-slate-700">{{ formatCurrency(rec.expected_cash) }}</td>
              <td class="px-4 py-3 text-right font-mono-num font-semibold text-slate-900">
                {{ formatCurrency(rec.actual_cash_counted) }}
              </td>
              <td
                class="px-4 py-3 text-right font-mono-num font-bold"
                :class="
                  rec.discrepancy < 0
                    ? 'text-red-700'
                    : rec.discrepancy > 0
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                "
              >
                {{ formatCurrency(rec.discrepancy) }}
              </td>
              <td class="max-w-xs truncate px-4 py-3 text-slate-600">
                {{ rec.discrepancy_explanation || 'Balanced — no discrepancy' }}
              </td>
              <td class="px-4 py-3">
                <BaseBadge
                  :variant="
                    rec.review_status === 'resolved'
                      ? 'green'
                      : rec.review_status === 'reviewed'
                        ? 'blue'
                        : 'red'
                  "
                >
                  {{ rec.review_status.replace('_', ' ').toUpperCase() }}
                </BaseBadge>
              </td>
              <td class="px-4 py-3 text-right">
                <button
                  type="button"
                  class="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  @click="openReviewModal(rec)"
                >
                  <Eye class="h-4 w-4" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Perform Reconciliation Modal -->
    <BaseModal
      :open="showAddModal"
      title="Daily Cash Reconciliation"
      subtitle="Expected cash is locked to posted ledger transactions. Discrepancies cannot be hidden."
      max-width="xl"
      @close="showAddModal = false"
    >
      <div class="space-y-4">
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label class="block text-xs font-semibold text-slate-700">Reconciliation Date *</label>
            <input
              v-model="form.reconciliation_date"
              type="date"
              required
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
            />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700">Reconciled By *</label>
            <input
              v-model="form.reconciled_by"
              type="text"
              required
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
            />
          </div>
        </div>

        <!-- Formula Breakdown -->
        <div class="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
          <div class="mb-2 font-semibold uppercase tracking-wide text-slate-600">System-Calculated Cash Accountability</div>
          <div class="space-y-1.5">
            <div class="flex justify-between">
              <span class="text-slate-600">Opening Cash Balance</span>
              <span class="font-mono-num font-medium">{{ formatCurrency(form.opening_cash) }}</span>
            </div>
            <div class="flex justify-between text-emerald-700">
              <span>+ Cash Customer Collections (Posted)</span>
              <span class="font-mono-num font-medium">+ {{ formatCurrency(computedCashStats.cashCollections) }}</span>
            </div>
            <div class="flex justify-between text-emerald-700">
              <span>+ Cash Borrower Repayments</span>
              <span class="font-mono-num font-medium">+ {{ formatCurrency(computedCashStats.cashRepayments) }}</span>
            </div>
            <div class="flex justify-between text-amber-800">
              <span>- Cash Borrowings Released</span>
              <span class="font-mono-num font-medium">- {{ formatCurrency(computedCashStats.cashReleases) }}</span>
            </div>
            <div class="flex justify-between text-slate-700">
              <span>- Bank Deposits Posted</span>
              <span class="font-mono-num font-medium">- {{ formatCurrency(computedCashStats.bankDeposits) }}</span>
            </div>
            <div class="flex items-center justify-between border-t border-slate-200 pt-2 text-sm font-bold text-[#0F2744]">
              <span>Expected Physical Cash on Hand</span>
              <span class="font-mono-num">{{ formatCurrency(expectedCash) }}</span>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label class="block text-xs font-semibold text-slate-700">Other Documented Cash Inflows</label>
            <input
              v-model.number="form.other_cash_inflows"
              type="number"
              step="0.01"
              min="0"
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-num text-sm focus:border-[#0F2744] focus:outline-none"
            />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700">Other Approved Cash Outflows</label>
            <input
              v-model.number="form.other_cash_outflows"
              type="number"
              step="0.01"
              min="0"
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-num text-sm focus:border-[#0F2744] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-700">Actual Physical Cash Counted (PHP) *</label>
          <input
            v-model="form.actual_cash_counted"
            type="number"
            step="0.01"
            min="0"
            required
            placeholder="Enter exact cash drawer count..."
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-mono-num text-base font-semibold focus:border-[#0F2744] focus:outline-none"
          />
        </div>

        <div
          v-if="liveDiscrepancy !== null"
          class="flex items-center justify-between rounded-lg border p-3 text-sm font-semibold"
          :class="
            liveDiscrepancy < 0
              ? 'border-red-300 bg-red-50 text-red-800'
              : liveDiscrepancy > 0
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : 'border-emerald-300 bg-emerald-50 text-emerald-800'
          "
        >
          <div class="flex items-center gap-2">
            <AlertTriangle v-if="liveDiscrepancy !== 0" class="h-4 w-4" />
            <CheckCircle2 v-else class="h-4 w-4" />
            <span>
              {{
                liveDiscrepancy < 0
                  ? 'CASH SHORTAGE DETECTED'
                  : liveDiscrepancy > 0
                    ? 'CASH EXCESS DETECTED'
                    : 'CASH BALANCED'
              }}
            </span>
          </div>
          <span class="font-mono-num">{{ formatCurrency(liveDiscrepancy) }}</span>
        </div>

        <div v-if="liveDiscrepancy !== null && liveDiscrepancy !== 0">
          <label class="block text-xs font-semibold text-red-700">Discrepancy Explanation (Required) *</label>
          <textarea
            v-model="form.discrepancy_explanation"
            rows="2"
            required
            placeholder="Provide a full explanation for this shortage or excess..."
            class="mt-1 w-full rounded-lg border border-red-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none"
          />
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-700">Supporting Count Sheet / Attachment</label>
          <input
            type="file"
            accept="image/*,.pdf"
            class="mt-1 block w-full text-xs text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700"
            @change="handleAttachment"
          />
        </div>

        <div v-if="formError" class="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {{ formError }}
        </div>
      </div>

      <template #footer>
        <button
          type="button"
          class="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          @click="showAddModal = false"
        >
          Cancel
        </button>
        <button
          type="button"
          :disabled="submitting"
          class="rounded-lg bg-[#0F2744] px-4 py-2 text-sm font-semibold text-white hover:bg-[#16365E] disabled:opacity-50"
          @click="handleSubmit"
        >
          {{ submitting ? 'Posting...' : 'Post Reconciliation' }}
        </button>
      </template>
    </BaseModal>

    <!-- Review & Resolution Modal -->
    <BaseModal
      :open="Boolean(selectedRec)"
      title="Reconciliation Details &amp; Review"
      :subtitle="selectedRec?.reconciliation_number"
      max-width="lg"
      @close="selectedRec = null"
    >
      <div v-if="selectedRec" class="space-y-4 text-xs">
        <div class="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <span class="text-slate-500">Date:</span>
          <span class="text-right font-medium">{{ formatDate(selectedRec.reconciliation_date) }}</span>
          <span class="text-slate-500">Expected Cash:</span>
          <span class="text-right font-mono-num">{{ formatCurrency(selectedRec.expected_cash) }}</span>
          <span class="text-slate-500">Actual Counted:</span>
          <span class="text-right font-mono-num font-semibold">{{ formatCurrency(selectedRec.actual_cash_counted) }}</span>
          <span class="text-slate-500">Discrepancy:</span>
          <span
            class="text-right font-mono-num font-bold"
            :class="selectedRec.discrepancy < 0 ? 'text-red-700' : 'text-emerald-700'"
          >
            {{ formatCurrency(selectedRec.discrepancy) }}
          </span>
          <span class="text-slate-500">Explanation:</span>
          <span class="text-right">{{ selectedRec.discrepancy_explanation || '—' }}</span>
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-700">Review Status</label>
          <select
            v-model="reviewStatusInput"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          >
            <option value="pending_review">Pending Review</option>
            <option value="reviewed">Reviewed</option>
            <option value="resolved">Resolved</option>
          </select>
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-700">Resolution / Audit Notes</label>
          <textarea
            v-model="reviewNotesInput"
            rows="2"
            placeholder="Document how the discrepancy was investigated or resolved..."
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
      </div>
      <template #footer>
        <button
          type="button"
          class="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          @click="selectedRec = null"
        >
          Close
        </button>
        <button
          type="button"
          :disabled="submitting"
          class="rounded-lg bg-[#0F2744] px-4 py-2 text-sm font-semibold text-white hover:bg-[#16365E]"
          @click="handleSaveReview"
        >
          Save Review
        </button>
      </template>
    </BaseModal>
  </div>
</template>
