<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { Plus, Search, Eye, Printer, Download, RotateCcw } from 'lucide-vue-next'
import BaseBadge from '@/components/ui/BaseBadge.vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { postCollection, reverseCollection, store } from '@/services/dataStore'
import { exportReceiptPdf } from '@/services/exportService'
import type { CustomerCollection, PaymentMethod, PaymentType } from '@/types/financial'
import {
  formatCurrency,
  formatDateTime,
  generateReferenceNumber,
  nowLocalDateTimeInput,
} from '@/utils/formatters'

const searchQuery = ref('')
const filterDateFrom = ref('')
const filterDateTo = ref('')
const filterType = ref('')
const filterMethod = ref('')

const showAddModal = ref(false)
const selectedReceipt = ref<CustomerCollection | null>(null)
const reverseTarget = ref<CustomerCollection | null>(null)
const reverseReason = ref('')
const submitting = ref(false)
const formError = ref('')

const form = reactive({
  receipt_number: '',
  customer_account_number: '',
  customer_name: '',
  payment_datetime: nowLocalDateTimeInput(),
  billing_period: new Date().toISOString().slice(0, 7),
  payment_type: 'Water Bill' as PaymentType,
  payment_method: 'Cash' as PaymentMethod,
  amount: '',
  cashier_name: store.user?.full_name ?? '',
  remarks: '',
})

function openAddModal() {
  formError.value = ''
  form.receipt_number = generateReferenceNumber(
    store.settings.receipt_prefix,
    store.collections.map((c) => c.receipt_number)
  )
  form.customer_account_number = ''
  form.customer_name = ''
  form.payment_datetime = nowLocalDateTimeInput()
  form.billing_period = new Date().toISOString().slice(0, 7)
  form.payment_type = 'Water Bill'
  form.payment_method = 'Cash'
  form.amount = ''
  form.cashier_name = store.user?.full_name ?? 'Cashier'
  form.remarks = ''
  showAddModal.value = true
}

const filteredCollections = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return store.collections.filter((c) => {
    if (q) {
      const match =
        c.receipt_number.toLowerCase().includes(q) ||
        c.customer_name.toLowerCase().includes(q) ||
        c.customer_account_number.toLowerCase().includes(q)
      if (!match) return false
    }
    const d = c.payment_datetime.slice(0, 10)
    if (filterDateFrom.value && d < filterDateFrom.value) return false
    if (filterDateTo.value && d > filterDateTo.value) return false
    if (filterType.value && c.payment_type !== filterType.value) return false
    if (filterMethod.value && c.payment_method !== filterMethod.value) return false
    return true
  })
})

const filteredCashTotal = computed(() =>
  filteredCollections.value
    .filter((c) => c.status === 'posted' && c.payment_method === 'Cash')
    .reduce((s, c) => s + c.amount, 0)
)

const filteredNonCashTotal = computed(() =>
  filteredCollections.value
    .filter((c) => c.status === 'posted' && c.payment_method !== 'Cash')
    .reduce((s, c) => s + c.amount, 0)
)

async function handleSubmit() {
  formError.value = ''
  const amt = Number(form.amount)
  if (!form.customer_account_number.trim() || !form.customer_name.trim()) {
    formError.value = 'Customer account number and name are required.'
    return
  }
  if (Number.isNaN(amt) || amt <= 0) {
    formError.value = 'Amount received must be greater than zero.'
    return
  }

  submitting.value = true
  try {
    await postCollection({
      receipt_number: form.receipt_number,
      customer_account_number: form.customer_account_number,
      customer_name: form.customer_name,
      payment_datetime: form.payment_datetime,
      billing_period: form.billing_period,
      payment_type: form.payment_type,
      payment_method: form.payment_method,
      amount: amt,
      cashier_name: form.cashier_name,
      remarks: form.remarks,
    })
    showAddModal.value = false
  } catch (err: unknown) {
    formError.value = err instanceof Error ? err.message : 'Failed to post collection.'
  } finally {
    submitting.value = false
  }
}

async function confirmReverse() {
  if (!reverseTarget.value) return
  submitting.value = true
  try {
    await reverseCollection(reverseTarget.value.id, reverseReason.value)
    reverseTarget.value = null
    reverseReason.value = ''
  } catch (err: unknown) {
    alert(err instanceof Error ? err.message : 'Reversal failed.')
  } finally {
    submitting.value = false
  }
}

function printReceipt() {
  window.print()
}
</script>

<template>
  <div class="space-y-5">
    <!-- Top Summary + Action -->
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div class="flex flex-wrap gap-3 text-xs">
        <div class="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2">
          <span class="text-emerald-700">Posted Cash Collections: </span>
          <strong class="font-mono-num text-emerald-900">{{ formatCurrency(filteredCashTotal) }}</strong>
        </div>
        <div class="rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2">
          <span class="text-sky-700">Non-Cash (Bank/Other): </span>
          <strong class="font-mono-num text-sky-900">{{ formatCurrency(filteredNonCashTotal) }}</strong>
        </div>
      </div>

      <button
        type="button"
        class="inline-flex items-center gap-2 rounded-lg bg-[#0F2744] px-4 py-2 text-sm font-semibold text-white hover:bg-[#16365E]"
        @click="openAddModal"
      >
        <Plus class="h-4 w-4" />
        <span>Record Customer Payment</span>
      </button>
    </div>

    <!-- Filters -->
    <div class="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-5">
      <div class="relative lg:col-span-2">
        <Search class="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
        <input
          v-model="searchQuery"
          type="text"
          placeholder="Search receipt #, customer name, or account #..."
          class="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-[#0F2744] focus:outline-none"
        />
      </div>
      <input
        v-model="filterDateFrom"
        type="date"
        title="From Date"
        class="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
      />
      <select
        v-model="filterType"
        class="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
      >
        <option value="">All Payment Types</option>
        <option value="Water Bill">Water Bill</option>
        <option value="Reconnection Fee">Reconnection Fee</option>
        <option value="Installation Fee">Installation Fee</option>
        <option value="Other">Other</option>
      </select>
      <select
        v-model="filterMethod"
        class="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
      >
        <option value="">All Methods</option>
        <option value="Cash">Cash</option>
        <option value="Bank Transfer">Bank Transfer</option>
        <option value="Other">Other</option>
      </select>
    </div>

    <!-- Table -->
    <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th class="px-4 py-3 font-semibold">Receipt #</th>
              <th class="px-4 py-3 font-semibold">Date &amp; Time</th>
              <th class="px-4 py-3 font-semibold">Account #</th>
              <th class="px-4 py-3 font-semibold">Customer Name</th>
              <th class="px-4 py-3 font-semibold">Period</th>
              <th class="px-4 py-3 font-semibold">Type</th>
              <th class="px-4 py-3 font-semibold">Method</th>
              <th class="px-4 py-3 text-right font-semibold">Amount</th>
              <th class="px-4 py-3 font-semibold">Status</th>
              <th class="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-if="filteredCollections.length === 0">
              <td colspan="10" class="px-4 py-10 text-center text-sm text-slate-400">
                No customer collections match your filters.
              </td>
            </tr>
            <tr
              v-for="col in filteredCollections"
              :key="col.id"
              class="hover:bg-slate-50/80"
              :class="col.status === 'reversed' ? 'bg-red-50/40 opacity-75' : ''"
            >
              <td class="px-4 py-3 font-mono-num font-semibold text-slate-900">{{ col.receipt_number }}</td>
              <td class="px-4 py-3 text-slate-600">{{ formatDateTime(col.payment_datetime) }}</td>
              <td class="px-4 py-3 font-mono-num text-slate-700">{{ col.customer_account_number }}</td>
              <td class="px-4 py-3 font-medium text-slate-900">{{ col.customer_name }}</td>
              <td class="px-4 py-3 text-slate-600">{{ col.billing_period }}</td>
              <td class="px-4 py-3 text-slate-700">{{ col.payment_type }}</td>
              <td class="px-4 py-3">
                <BaseBadge :variant="col.payment_method === 'Cash' ? 'green' : 'blue'">
                  {{ col.payment_method }}
                </BaseBadge>
              </td>
              <td class="px-4 py-3 text-right font-mono-num font-semibold text-emerald-700">
                {{ formatCurrency(col.amount) }}
              </td>
              <td class="px-4 py-3">
                <BaseBadge :variant="col.status === 'posted' ? 'green' : 'red'">
                  {{ col.status.toUpperCase() }}
                </BaseBadge>
              </td>
              <td class="px-4 py-3 text-right">
                <div class="inline-flex items-center gap-1">
                  <button
                    type="button"
                    title="View Receipt"
                    class="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                    @click="selectedReceipt = col"
                  >
                    <Eye class="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    title="Export Receipt PDF"
                    class="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                    @click="exportReceiptPdf(col, store.settings)"
                  >
                    <Download class="h-4 w-4" />
                  </button>
                  <button
                    v-if="col.status === 'posted'"
                    type="button"
                    title="Reverse Transaction"
                    class="rounded p-1.5 text-red-500 hover:bg-red-50 hover:text-red-700"
                    @click="reverseTarget = col; reverseReason = ''"
                  >
                    <RotateCcw class="h-4 w-4" />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Record Payment Modal -->
    <BaseModal
      :open="showAddModal"
      title="Record Customer Payment"
      subtitle="Cash payments automatically create a cash-in ledger entry. Non-cash payments are tracked separately."
      max-width="xl"
      @close="showAddModal = false"
    >
      <form class="grid grid-cols-1 gap-4 sm:grid-cols-2" @submit.prevent="handleSubmit">
        <div>
          <label class="block text-xs font-semibold text-slate-700">Receipt Number (Unique)</label>
          <input
            v-model="form.receipt_number"
            type="text"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono-num text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Payment Date &amp; Time</label>
          <input
            v-model="form.payment_datetime"
            type="datetime-local"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Customer Account Number *</label>
          <input
            v-model="form.customer_account_number"
            type="text"
            required
            placeholder="e.g. CWSI-10024"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Customer Name *</label>
          <input
            v-model="form.customer_name"
            type="text"
            required
            placeholder="Full Name / Account Name"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Billing Period *</label>
          <input
            v-model="form.billing_period"
            type="text"
            required
            placeholder="YYYY-MM"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Payment Type *</label>
          <select
            v-model="form.payment_type"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          >
            <option value="Water Bill">Water Bill</option>
            <option value="Reconnection Fee">Reconnection Fee</option>
            <option value="Installation Fee">Installation Fee</option>
            <option value="Other">Other</option>
          </select>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Payment Method *</label>
          <select
            v-model="form.payment_method"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          >
            <option value="Cash">Cash (Increases Physical Cash)</option>
            <option value="Bank Transfer">Bank Transfer (Non-Cash)</option>
            <option value="Other">Other (Non-Cash)</option>
          </select>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Amount Received (PHP) *</label>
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
          <label class="block text-xs font-semibold text-slate-700">Cashier Name *</label>
          <input
            v-model="form.cashier_name"
            type="text"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Remarks</label>
          <input
            v-model="form.remarks"
            type="text"
            placeholder="Optional notes or transfer reference"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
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
          class="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          @click="handleSubmit"
        >
          {{ submitting ? 'Posting...' : 'Post Payment' }}
        </button>
      </template>
    </BaseModal>

    <!-- View Receipt Modal -->
    <BaseModal
      :open="Boolean(selectedReceipt)"
      title="Official Collection Receipt"
      :subtitle="selectedReceipt?.receipt_number"
      max-width="md"
      @close="selectedReceipt = null"
    >
      <div v-if="selectedReceipt" class="space-y-3 text-sm">
        <div class="border-b border-slate-200 pb-3 text-center">
          <img
            src="/cwsi-logo.png"
            alt="Cordova Water System Inc."
            class="mx-auto mb-1.5 h-12 w-12 rounded-full object-contain"
          />
          <div class="font-bold text-slate-900">{{ store.settings.company_name }}</div>
          <div class="text-xs text-slate-500">{{ store.settings.company_address }}</div>
          <div class="text-xs text-slate-500">TIN: {{ store.settings.company_tin }}</div>
        </div>
        <div class="grid grid-cols-2 gap-y-2 text-xs">
          <span class="text-slate-500">Receipt Number:</span>
          <span class="text-right font-mono-num font-semibold">{{ selectedReceipt.receipt_number }}</span>
          <span class="text-slate-500">Date/Time:</span>
          <span class="text-right">{{ formatDateTime(selectedReceipt.payment_datetime) }}</span>
          <span class="text-slate-500">Account Number:</span>
          <span class="text-right font-mono-num">{{ selectedReceipt.customer_account_number }}</span>
          <span class="text-slate-500">Customer Name:</span>
          <span class="text-right font-medium">{{ selectedReceipt.customer_name }}</span>
          <span class="text-slate-500">Billing Period:</span>
          <span class="text-right">{{ selectedReceipt.billing_period }}</span>
          <span class="text-slate-500">Payment Type:</span>
          <span class="text-right">{{ selectedReceipt.payment_type }}</span>
          <span class="text-slate-500">Method:</span>
          <span class="text-right">{{ selectedReceipt.payment_method }}</span>
          <span class="text-slate-500">Cashier:</span>
          <span class="text-right">{{ selectedReceipt.cashier_name }}</span>
        </div>
        <div class="flex items-center justify-between border-t border-slate-200 pt-3">
          <span class="text-sm font-semibold text-slate-700">Amount Received</span>
          <span class="font-mono-num text-lg font-bold text-emerald-700">
            {{ formatCurrency(selectedReceipt.amount) }}
          </span>
        </div>
        <div v-if="selectedReceipt.status === 'reversed'" class="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
          <strong>REVERSED:</strong> {{ selectedReceipt.reversal_reason }}
        </div>
      </div>
      <template #footer>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          @click="printReceipt"
        >
          <Printer class="h-3.5 w-3.5" />
          Print
        </button>
        <button
          v-if="selectedReceipt"
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2744] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#16365E]"
          @click="exportReceiptPdf(selectedReceipt, store.settings)"
        >
          <Download class="h-3.5 w-3.5" />
          Download PDF
        </button>
      </template>
    </BaseModal>

    <!-- Reverse Confirmation Dialog -->
    <ConfirmDialog
      :open="Boolean(reverseTarget)"
      title="Reverse Posted Collection"
      :message="`Reversing receipt ${reverseTarget?.receipt_number} will preserve the original record and create a compensating cash-out ledger entry.`"
      confirm-text="Confirm Reversal"
      danger
      :loading="submitting"
      @cancel="reverseTarget = null"
      @confirm="confirmReverse"
    >
      <div class="mt-3">
        <label class="block text-xs font-semibold text-slate-700">Reason for Reversal *</label>
        <textarea
          v-model="reverseReason"
          rows="2"
          required
          placeholder="Document the exact reason for reversing this receipt..."
          class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none"
        />
      </div>
    </ConfirmDialog>
  </div>
</template>
