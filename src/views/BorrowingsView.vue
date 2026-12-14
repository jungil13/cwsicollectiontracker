<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { Plus, Search, Eye, AlertTriangle, Paperclip } from 'lucide-vue-next'
import BaseBadge from '@/components/ui/BaseBadge.vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import { borrowingsWithStatus, currentPhysicalCash, postBorrowing, store } from '@/services/dataStore'
import type { CashBorrowing } from '@/types/financial'
import { formatCurrency, formatDate, formatDateTime, nowLocalDateTimeInput, todayIsoDate } from '@/utils/formatters'

const searchQuery = ref('')
const filterStatus = ref('')
const showAddModal = ref(false)
const selectedBorrowing = ref<(CashBorrowing & { remaining_balance: number }) | null>(null)
const submitting = ref(false)
const formError = ref('')

const form = reactive({
  borrower_name: '',
  borrowed_datetime: nowLocalDateTimeInput(),
  original_amount: '',
  purpose: '',
  expected_repayment_date: todayIsoDate(),
  released_by: store.user?.full_name ?? '',
  approved_by: '',
  approval_notes: '',
  acknowledgement_ref: '',
  acknowledgement_attachment_name: '',
  acknowledgement_attachment_data: '',
  remarks: '',
})

function openAddModal() {
  formError.value = ''
  form.borrower_name = ''
  form.borrowed_datetime = nowLocalDateTimeInput()
  form.original_amount = ''
  form.purpose = ''
  form.expected_repayment_date = todayIsoDate()
  form.released_by = store.user?.full_name ?? 'Cashier'
  form.approved_by = ''
  form.approval_notes = ''
  form.acknowledgement_ref = ''
  form.acknowledgement_attachment_name = ''
  form.acknowledgement_attachment_data = ''
  form.remarks = ''
  showAddModal.value = true
}

function handleFileUpload(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  form.acknowledgement_attachment_name = file.name
  const reader = new FileReader()
  reader.onload = () => {
    form.acknowledgement_attachment_data = String(reader.result ?? '')
  }
  reader.readAsDataURL(file)
}

const filteredBorrowings = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return borrowingsWithStatus.value.filter((b) => {
    if (q) {
      const match =
        b.borrowing_number.toLowerCase().includes(q) ||
        b.borrower_name.toLowerCase().includes(q) ||
        b.purpose.toLowerCase().includes(q)
      if (!match) return false
    }
    if (filterStatus.value && b.status !== filterStatus.value) return false
    return true
  })
})

const totalOutstanding = computed(() =>
  borrowingsWithStatus.value
    .filter((b) => b.approval_status === 'approved' && b.status !== 'reversed')
    .reduce((s, b) => s + b.remaining_balance, 0)
)

const totalOverdue = computed(() =>
  borrowingsWithStatus.value
    .filter((b) => b.status === 'overdue')
    .reduce((s, b) => s + b.remaining_balance, 0)
)

const linkedRepayments = computed(() => {
  if (!selectedBorrowing.value) return []
  return store.repayments.filter((r) => r.borrowing_id === selectedBorrowing.value!.id)
})

function statusVariant(status: string) {
  switch (status) {
    case 'fully_paid':
      return 'green'
    case 'overdue':
    case 'rejected':
    case 'reversed':
      return 'red'
    case 'outstanding':
    case 'partially_paid':
      return 'orange'
    default:
      return 'slate'
  }
}

async function handleSubmit() {
  formError.value = ''
  const amt = Number(form.original_amount)
  if (!form.borrower_name.trim() || !form.purpose.trim()) {
    formError.value = 'Borrower name and purpose are required.'
    return
  }
  if (Number.isNaN(amt) || amt <= 0) {
    formError.value = 'Original amount must be greater than zero.'
    return
  }

  submitting.value = true
  try {
    await postBorrowing({
      borrower_name: form.borrower_name,
      borrowed_datetime: form.borrowed_datetime,
      original_amount: amt,
      purpose: form.purpose,
      expected_repayment_date: form.expected_repayment_date,
      released_by: form.released_by,
      approved_by: form.approved_by,
      approval_notes: form.approval_notes,
      acknowledgement_ref: form.acknowledgement_ref,
      acknowledgement_attachment_name: form.acknowledgement_attachment_name || undefined,
      acknowledgement_attachment_data: form.acknowledgement_attachment_data || undefined,
      remarks: form.remarks,
    })
    showAddModal.value = false
  } catch (err: unknown) {
    formError.value = err instanceof Error ? err.message : 'Failed to release cash borrowing.'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div class="flex flex-wrap gap-3 text-xs">
        <div class="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2">
          <span class="text-amber-800">Total Outstanding Borrowings: </span>
          <strong class="font-mono-num text-amber-950">{{ formatCurrency(totalOutstanding) }}</strong>
        </div>
        <div v-if="totalOverdue > 0" class="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2">
          <AlertTriangle class="h-3.5 w-3.5 text-red-600" />
          <span class="text-red-700">Overdue Balance: </span>
          <strong class="font-mono-num text-red-900">{{ formatCurrency(totalOverdue) }}</strong>
        </div>
        <div class="rounded-lg border border-slate-200 bg-white px-3.5 py-2">
          <span class="text-slate-600">Available Physical Cash: </span>
          <strong class="font-mono-num text-slate-900">{{ formatCurrency(currentPhysicalCash) }}</strong>
        </div>
      </div>

      <button
        type="button"
        class="inline-flex items-center gap-2 rounded-lg bg-[#0F2744] px-4 py-2 text-sm font-semibold text-white hover:bg-[#16365E]"
        @click="openAddModal"
      >
        <Plus class="h-4 w-4" />
        <span>Record Cash Borrowing</span>
      </button>
    </div>

    <!-- Filters -->
    <div class="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-3">
      <div class="relative sm:col-span-2">
        <Search class="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
        <input
          v-model="searchQuery"
          type="text"
          placeholder="Search borrowing #, borrower name, or purpose..."
          class="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-[#0F2744] focus:outline-none"
        />
      </div>
      <select
        v-model="filterStatus"
        class="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
      >
        <option value="">All Statuses</option>
        <option value="outstanding">Outstanding</option>
        <option value="partially_paid">Partially Paid</option>
        <option value="overdue">Overdue</option>
        <option value="fully_paid">Fully Paid</option>
        <option value="pending_approval">Pending Approval</option>
        <option value="rejected">Rejected</option>
      </select>
    </div>

    <!-- Table -->
    <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th class="px-4 py-3 font-semibold">Borrowing #</th>
              <th class="px-4 py-3 font-semibold">Borrower</th>
              <th class="px-4 py-3 font-semibold">Date Borrowed</th>
              <th class="px-4 py-3 font-semibold">Due Date</th>
              <th class="px-4 py-3 text-right font-semibold">Original</th>
              <th class="px-4 py-3 text-right font-semibold">Repaid</th>
              <th class="px-4 py-3 text-right font-semibold">Outstanding</th>
              <th class="px-4 py-3 font-semibold">Status</th>
              <th class="px-4 py-3 text-right font-semibold">Details</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-if="filteredBorrowings.length === 0">
              <td colspan="9" class="px-4 py-10 text-center text-sm text-slate-400">
                No cash borrowings found.
              </td>
            </tr>
            <tr
              v-for="b in filteredBorrowings"
              :key="b.id"
              class="hover:bg-slate-50/80"
              :class="b.status === 'overdue' ? 'bg-red-50/50' : ''"
            >
              <td class="px-4 py-3 font-mono-num font-semibold text-slate-900">{{ b.borrowing_number }}</td>
              <td class="px-4 py-3">
                <div class="font-medium text-slate-900">{{ b.borrower_name }}</div>
                <div class="max-w-xs truncate text-[11px] text-slate-500">{{ b.purpose }}</div>
              </td>
              <td class="px-4 py-3 text-slate-600">{{ formatDateTime(b.borrowed_datetime) }}</td>
              <td class="px-4 py-3 font-medium" :class="b.status === 'overdue' ? 'text-red-700' : 'text-slate-700'">
                {{ formatDate(b.expected_repayment_date) }}
              </td>
              <td class="px-4 py-3 text-right font-mono-num text-slate-700">{{ formatCurrency(b.original_amount) }}</td>
              <td class="px-4 py-3 text-right font-mono-num text-emerald-700">{{ formatCurrency(b.amount_repaid) }}</td>
              <td class="px-4 py-3 text-right font-mono-num font-semibold text-amber-800">
                {{ formatCurrency(b.remaining_balance) }}
              </td>
              <td class="px-4 py-3">
                <BaseBadge :variant="statusVariant(b.status)">
                  {{ b.status.replace('_', ' ').toUpperCase() }}
                </BaseBadge>
              </td>
              <td class="px-4 py-3 text-right">
                <button
                  type="button"
                  class="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  @click="selectedBorrowing = b"
                >
                  <Eye class="h-4 w-4" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Release Borrowing Modal -->
    <BaseModal
      :open="showAddModal"
      title="Record &amp; Release Cash Borrowing"
      subtitle="Requires documented approval, borrower acknowledgement, and sufficient physical cash on hand."
      max-width="xl"
      @close="showAddModal = false"
    >
      <form class="grid grid-cols-1 gap-4 sm:grid-cols-2" @submit.prevent="handleSubmit">
        <div class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:col-span-2">
          Available Physical Cash on Hand:
          <strong class="font-mono-num text-[#0F2744]">{{ formatCurrency(currentPhysicalCash) }}</strong>
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-700">Borrower Full Name *</label>
          <input
            v-model="form.borrower_name"
            type="text"
            required
            placeholder="Full Name / Role"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Date &amp; Time Borrowed *</label>
          <input
            v-model="form.borrowed_datetime"
            type="datetime-local"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Amount Borrowed (PHP) *</label>
          <input
            v-model="form.original_amount"
            type="number"
            step="0.01"
            min="0.01"
            required
            placeholder="0.00"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-num text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Expected Repayment Date *</label>
          <input
            v-model="form.expected_repayment_date"
            type="date"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div class="sm:col-span-2">
          <label class="block text-xs font-semibold text-slate-700">Purpose / Reason *</label>
          <input
            v-model="form.purpose"
            type="text"
            required
            placeholder="Specific operational or emergency purpose"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Approved By (Manager / Officer) *</label>
          <input
            v-model="form.approved_by"
            type="text"
            required
            placeholder="Approving Officer Name"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Approval Reference / Notes</label>
          <input
            v-model="form.approval_notes"
            type="text"
            placeholder="e.g. Signed Voucher #PV-102"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Borrower Acknowledgement Ref *</label>
          <input
            v-model="form.acknowledgement_ref"
            type="text"
            required
            placeholder="e.g. ACK-SIG-001"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Released By (Cashier) *</label>
          <input
            v-model="form.released_by"
            type="text"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div class="sm:col-span-2">
          <label class="block text-xs font-semibold text-slate-700">Signed Acknowledgement Attachment (Optional)</label>
          <input
            type="file"
            accept="image/*,.pdf"
            class="mt-1 block w-full text-xs text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-200"
            @change="handleFileUpload"
          />
        </div>

        <div v-if="formError" class="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 sm:col-span-2">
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
          class="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
          @click="handleSubmit"
        >
          {{ submitting ? 'Releasing...' : 'Approve &amp; Release Cash' }}
        </button>
      </template>
    </BaseModal>

    <!-- Borrowing Details Modal -->
    <BaseModal
      :open="Boolean(selectedBorrowing)"
      title="Cash Borrowing Details"
      :subtitle="selectedBorrowing?.borrowing_number"
      max-width="lg"
      @close="selectedBorrowing = null"
    >
      <div v-if="selectedBorrowing" class="space-y-4 text-xs">
        <div class="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div><span class="text-slate-500">Borrower:</span> <strong>{{ selectedBorrowing.borrower_name }}</strong></div>
          <div><span class="text-slate-500">Status:</span> <strong>{{ selectedBorrowing.status.toUpperCase() }}</strong></div>
          <div><span class="text-slate-500">Original Amount:</span> <strong class="font-mono-num">{{ formatCurrency(selectedBorrowing.original_amount) }}</strong></div>
          <div><span class="text-slate-500">Remaining Balance:</span> <strong class="font-mono-num text-amber-800">{{ formatCurrency(selectedBorrowing.remaining_balance) }}</strong></div>
          <div><span class="text-slate-500">Approved By:</span> {{ selectedBorrowing.approved_by }}</div>
          <div><span class="text-slate-500">Acknowledgement Ref:</span> {{ selectedBorrowing.acknowledgement_ref }}</div>
          <div class="col-span-2"><span class="text-slate-500">Purpose:</span> {{ selectedBorrowing.purpose }}</div>
          <div v-if="selectedBorrowing.acknowledgement_attachment_name" class="col-span-2 flex items-center gap-1.5 text-sky-700">
            <Paperclip class="h-3.5 w-3.5" />
            <span>Attachment: {{ selectedBorrowing.acknowledgement_attachment_name }}</span>
          </div>
        </div>

        <div>
          <h4 class="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">Repayment History</h4>
          <div v-if="linkedRepayments.length === 0" class="rounded-lg border border-slate-200 p-4 text-center text-slate-400">
            No repayments recorded for this borrowing yet.
          </div>
          <table v-else class="w-full text-left text-xs">
            <thead class="border-b border-slate-200 text-slate-500">
              <tr>
                <th class="pb-2">Repayment #</th>
                <th class="pb-2">Date</th>
                <th class="pb-2">Method</th>
                <th class="pb-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="r in linkedRepayments" :key="r.id">
                <td class="py-2 font-mono-num font-medium">{{ r.repayment_number }}</td>
                <td class="py-2 text-slate-600">{{ formatDateTime(r.repayment_datetime) }}</td>
                <td class="py-2">{{ r.payment_method }}</td>
                <td class="py-2 text-right font-mono-num font-semibold text-emerald-700">{{ formatCurrency(r.amount) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </BaseModal>
  </div>
</template>
