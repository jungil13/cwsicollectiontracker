<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { Plus, Search } from 'lucide-vue-next'
import BaseBadge from '@/components/ui/BaseBadge.vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import { borrowingsWithStatus, postRepayment, store } from '@/services/dataStore'
import type { PaymentMethod } from '@/types/financial'
import { formatCurrency, formatDateTime, nowLocalDateTimeInput } from '@/utils/formatters'

const searchQuery = ref('')
const showAddModal = ref(false)
const submitting = ref(false)
const formError = ref('')

const activeBorrowings = computed(() =>
  borrowingsWithStatus.value.filter(
    (b) => b.approval_status === 'approved' && b.remaining_balance > 0 && b.status !== 'reversed'
  )
)

const form = reactive({
  borrowing_id: '',
  repayment_datetime: nowLocalDateTimeInput(),
  amount: '',
  payment_method: 'Cash' as PaymentMethod,
  received_by: store.user?.full_name ?? '',
  overpayment_notes: '',
  remarks: '',
})

const selectedBorrowingObj = computed(() =>
  activeBorrowings.value.find((b) => b.id === form.borrowing_id) ?? null
)

const isOverpayment = computed(() => {
  if (!selectedBorrowingObj.value) return false
  const amt = Number(form.amount)
  return !Number.isNaN(amt) && amt > selectedBorrowingObj.value.remaining_balance
})

function openAddModal() {
  formError.value = ''
  form.borrowing_id = activeBorrowings.value[0]?.id ?? ''
  form.repayment_datetime = nowLocalDateTimeInput()
  form.amount = ''
  form.payment_method = 'Cash'
  form.received_by = store.user?.full_name ?? 'Cashier'
  form.overpayment_notes = ''
  form.remarks = ''
  showAddModal.value = true
}

const filteredRepayments = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return store.repayments.filter((r) => {
    if (!q) return true
    return (
      r.repayment_number.toLowerCase().includes(q) ||
      r.borrowing_number.toLowerCase().includes(q) ||
      r.borrower_name.toLowerCase().includes(q)
    )
  })
})

const totalRepaid = computed(() =>
  filteredRepayments.value.filter((r) => r.status === 'posted').reduce((s, r) => s + r.amount, 0)
)

async function handleSubmit() {
  formError.value = ''
  const amt = Number(form.amount)
  if (!form.borrowing_id) {
    formError.value = 'Please select an active borrowing transaction.'
    return
  }
  if (Number.isNaN(amt) || amt <= 0) {
    formError.value = 'Repayment amount must be greater than zero.'
    return
  }

  submitting.value = true
  try {
    await postRepayment({
      borrowing_id: form.borrowing_id,
      repayment_datetime: form.repayment_datetime,
      amount: amt,
      payment_method: form.payment_method,
      received_by: form.received_by,
      overpayment_notes: form.overpayment_notes,
      remarks: form.remarks,
    })
    showAddModal.value = false
  } catch (err: unknown) {
    formError.value = err instanceof Error ? err.message : 'Failed to record repayment.'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div class="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs">
        <span class="text-emerald-700">Total Repayments (Filtered): </span>
        <strong class="font-mono-num text-emerald-900">{{ formatCurrency(totalRepaid) }}</strong>
        <span class="ml-2 text-slate-500">• Repayments are not counted as customer collection revenue.</span>
      </div>

      <button
        type="button"
        class="inline-flex items-center gap-2 rounded-lg bg-[#0F2744] px-4 py-2 text-sm font-semibold text-white hover:bg-[#16365E]"
        @click="openAddModal"
      >
        <Plus class="h-4 w-4" />
        <span>Record Repayment</span>
      </button>
    </div>

    <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div class="relative max-w-md">
        <Search class="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
        <input
          v-model="searchQuery"
          type="text"
          placeholder="Search repayment #, borrowing #, or borrower..."
          class="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-[#0F2744] focus:outline-none"
        />
      </div>
    </div>

    <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th class="px-4 py-3 font-semibold">Repayment #</th>
              <th class="px-4 py-3 font-semibold">Related Borrowing</th>
              <th class="px-4 py-3 font-semibold">Borrower</th>
              <th class="px-4 py-3 font-semibold">Date &amp; Time</th>
              <th class="px-4 py-3 font-semibold">Method</th>
              <th class="px-4 py-3 text-right font-semibold">Amount Repaid</th>
              <th class="px-4 py-3 font-semibold">Received By</th>
              <th class="px-4 py-3 font-semibold">Remarks</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-if="filteredRepayments.length === 0">
              <td colspan="8" class="px-4 py-10 text-center text-sm text-slate-400">
                No borrowing repayments recorded yet.
              </td>
            </tr>
            <tr v-for="r in filteredRepayments" :key="r.id" class="hover:bg-slate-50/80">
              <td class="px-4 py-3 font-mono-num font-semibold text-slate-900">{{ r.repayment_number }}</td>
              <td class="px-4 py-3 font-mono-num text-slate-700">{{ r.borrowing_number }}</td>
              <td class="px-4 py-3 font-medium text-slate-900">{{ r.borrower_name }}</td>
              <td class="px-4 py-3 text-slate-600">{{ formatDateTime(r.repayment_datetime) }}</td>
              <td class="px-4 py-3">
                <BaseBadge :variant="r.payment_method === 'Cash' ? 'green' : 'blue'">{{ r.payment_method }}</BaseBadge>
              </td>
              <td class="px-4 py-3 text-right font-mono-num font-semibold text-emerald-700">
                {{ formatCurrency(r.amount) }}
                <div v-if="r.overpayment_amount > 0" class="text-[10px] text-amber-700">
                  (Overpayment: {{ formatCurrency(r.overpayment_amount) }})
                </div>
              </td>
              <td class="px-4 py-3 text-slate-700">{{ r.received_by }}</td>
              <td class="px-4 py-3 text-slate-500">{{ r.remarks || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <BaseModal
      :open="showAddModal"
      title="Record Borrowing Repayment"
      subtitle="Cash repayments increase physical cash on hand and reduce the borrower's outstanding balance."
      max-width="lg"
      @close="showAddModal = false"
    >
      <form class="space-y-4" @submit.prevent="handleSubmit">
        <div>
          <label class="block text-xs font-semibold text-slate-700">Related Borrowing Transaction *</label>
          <select
            v-model="form.borrowing_id"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          >
            <option value="" disabled>Select an outstanding borrowing...</option>
            <option v-for="b in activeBorrowings" :key="b.id" :value="b.id">
              {{ b.borrowing_number }} — {{ b.borrower_name }} (Remaining: {{ formatCurrency(b.remaining_balance) }})
            </option>
          </select>
        </div>

        <div v-if="selectedBorrowingObj" class="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          Remaining Balance:
          <strong class="font-mono-num">{{ formatCurrency(selectedBorrowingObj.remaining_balance) }}</strong>
        </div>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label class="block text-xs font-semibold text-slate-700">Repayment Date &amp; Time *</label>
            <input
              v-model="form.repayment_datetime"
              type="datetime-local"
              required
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
            />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700">Amount Repaid (PHP) *</label>
            <input
              v-model="form.amount"
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="0.00"
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-num text-sm focus:border-[#0F2744] focus:outline-none"
            />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700">Payment Method *</label>
            <select
              v-model="form.payment_method"
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
            >
              <option value="Cash">Cash (Increases Physical Cash)</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700">Received By *</label>
            <input
              v-model="form.received_by"
              type="text"
              required
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
            />
          </div>
        </div>

        <div v-if="isOverpayment" class="rounded-lg border border-amber-300 bg-amber-50 p-3">
          <label class="block text-xs font-semibold text-amber-900">Documented Overpayment Reason *</label>
          <input
            v-model="form.overpayment_notes"
            type="text"
            required
            placeholder="Explain why repayment exceeds remaining balance..."
            class="mt-1 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm focus:outline-none"
          />
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-700">Remarks</label>
          <input
            v-model="form.remarks"
            type="text"
            placeholder="Optional notes"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>

        <div v-if="formError" class="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {{ formError }}
        </div>
      </form>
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
          class="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          @click="handleSubmit"
        >
          {{ submitting ? 'Posting...' : 'Post Repayment' }}
        </button>
      </template>
    </BaseModal>
  </div>
</template>
