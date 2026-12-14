<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { Plus, Search, Paperclip, Eye } from 'lucide-vue-next'
import BaseModal from '@/components/ui/BaseModal.vue'
import { currentPhysicalCash, postBankDeposit, store } from '@/services/dataStore'
import type { BankDeposit } from '@/types/financial'
import { formatCurrency, formatDate, todayIsoDate } from '@/utils/formatters'

const searchQuery = ref('')
const filterPeriod = ref('')
const filterMonth = ref('')
const showAddModal = ref(false)
const selectedDeposit = ref<BankDeposit | null>(null)
const submitting = ref(false)
const formError = ref('')

const form = reactive({
  deposit_date: todayIsoDate(),
  collection_period: `${new Date().toISOString().slice(0, 7)}-W1`,
  bank_name: 'Land Bank of the Philippines',
  amount: '',
  deposit_slip_number: '',
  deposited_by: store.user?.full_name ?? '',
  slip_attachment_name: '',
  slip_attachment_data: '',
  remarks: '',
})

const availablePeriods = computed(() =>
  Array.from(new Set(store.deposits.map((d) => d.collection_period))).sort().reverse()
)

function openAddModal() {
  formError.value = ''
  form.deposit_date = todayIsoDate()
  form.collection_period = `${new Date().toISOString().slice(0, 7)}-W1`
  form.bank_name = 'Land Bank of the Philippines'
  form.amount = ''
  form.deposit_slip_number = ''
  form.deposited_by = store.user?.full_name ?? 'Cashier'
  form.slip_attachment_name = ''
  form.slip_attachment_data = ''
  form.remarks = ''
  showAddModal.value = true
}

function handleSlipUpload(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  form.slip_attachment_name = file.name
  const reader = new FileReader()
  reader.onload = () => {
    form.slip_attachment_data = String(reader.result ?? '')
  }
  reader.readAsDataURL(file)
}

const filteredDeposits = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return store.deposits.filter((d) => {
    if (q) {
      const match =
        d.deposit_number.toLowerCase().includes(q) ||
        d.bank_name.toLowerCase().includes(q) ||
        d.deposit_slip_number.toLowerCase().includes(q)
      if (!match) return false
    }
    if (filterPeriod.value && d.collection_period !== filterPeriod.value) return false
    if (filterMonth.value && !d.deposit_date.startsWith(filterMonth.value)) return false
    return true
  })
})

const totalDeposited = computed(() =>
  filteredDeposits.value.filter((d) => d.status === 'posted').reduce((s, d) => s + d.amount, 0)
)

async function handleSubmit() {
  formError.value = ''
  const amt = Number(form.amount)
  if (!form.bank_name.trim() || !form.deposit_slip_number.trim()) {
    formError.value = 'Bank name and deposit slip number are required.'
    return
  }
  if (Number.isNaN(amt) || amt <= 0) {
    formError.value = 'Deposit amount must be greater than zero.'
    return
  }

  submitting.value = true
  try {
    await postBankDeposit({
      deposit_date: form.deposit_date,
      collection_period: form.collection_period,
      bank_name: form.bank_name,
      amount: amt,
      deposit_slip_number: form.deposit_slip_number,
      deposited_by: form.deposited_by,
      slip_attachment_name: form.slip_attachment_name || undefined,
      slip_attachment_data: form.slip_attachment_data || undefined,
      remarks: form.remarks,
    })
    showAddModal.value = false
  } catch (err: unknown) {
    formError.value = err instanceof Error ? err.message : 'Failed to record bank deposit.'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div class="flex flex-wrap gap-3 text-xs">
        <div class="rounded-lg border border-slate-200 bg-white px-3.5 py-2">
          <span class="text-slate-600">Total Deposited (Filtered): </span>
          <strong class="font-mono-num text-[#0F2744]">{{ formatCurrency(totalDeposited) }}</strong>
        </div>
        <div class="rounded-lg border border-slate-200 bg-white px-3.5 py-2">
          <span class="text-slate-600">Available Physical Cash: </span>
          <strong class="font-mono-num text-emerald-700">{{ formatCurrency(currentPhysicalCash) }}</strong>
        </div>
      </div>

      <button
        type="button"
        class="inline-flex items-center gap-2 rounded-lg bg-[#0F2744] px-4 py-2 text-sm font-semibold text-white hover:bg-[#16365E]"
        @click="openAddModal"
      >
        <Plus class="h-4 w-4" />
        <span>Record Bank Deposit</span>
      </button>
    </div>

    <div class="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-3">
      <div class="relative">
        <Search class="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
        <input
          v-model="searchQuery"
          type="text"
          placeholder="Search deposit #, bank, or slip #..."
          class="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-[#0F2744] focus:outline-none"
        />
      </div>
      <select
        v-model="filterPeriod"
        class="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
      >
        <option value="">All Collection Periods</option>
        <option v-for="p in availablePeriods" :key="p" :value="p">{{ p }}</option>
      </select>
      <input
        v-model="filterMonth"
        type="month"
        class="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
      />
    </div>

    <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th class="px-4 py-3 font-semibold">Deposit #</th>
              <th class="px-4 py-3 font-semibold">Deposit Date</th>
              <th class="px-4 py-3 font-semibold">Collection Period</th>
              <th class="px-4 py-3 font-semibold">Bank Name</th>
              <th class="px-4 py-3 font-semibold">Slip #</th>
              <th class="px-4 py-3 text-right font-semibold">Amount Deposited</th>
              <th class="px-4 py-3 font-semibold">Deposited By</th>
              <th class="px-4 py-3 text-right font-semibold">Slip</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-if="filteredDeposits.length === 0">
              <td colspan="8" class="px-4 py-10 text-center text-sm text-slate-400">
                No bank deposits recorded yet.
              </td>
            </tr>
            <tr v-for="d in filteredDeposits" :key="d.id" class="hover:bg-slate-50/80">
              <td class="px-4 py-3 font-mono-num font-semibold text-slate-900">{{ d.deposit_number }}</td>
              <td class="px-4 py-3 text-slate-600">{{ formatDate(d.deposit_date) }}</td>
              <td class="px-4 py-3 text-slate-700">{{ d.collection_period }}</td>
              <td class="px-4 py-3 font-medium text-slate-900">{{ d.bank_name }}</td>
              <td class="px-4 py-3 font-mono-num text-slate-700">{{ d.deposit_slip_number }}</td>
              <td class="px-4 py-3 text-right font-mono-num font-semibold text-[#0F2744]">
                {{ formatCurrency(d.amount) }}
              </td>
              <td class="px-4 py-3 text-slate-700">{{ d.deposited_by }}</td>
              <td class="px-4 py-3 text-right">
                <button
                  type="button"
                  class="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  @click="selectedDeposit = d"
                >
                  <Eye class="h-4 w-4" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <BaseModal
      :open="showAddModal"
      title="Record Bank Deposit"
      subtitle="Supports multiple partial deposits per collection period. Automatically posts a cash-out ledger entry."
      max-width="lg"
      @close="showAddModal = false"
    >
      <form class="grid grid-cols-1 gap-4 sm:grid-cols-2" @submit.prevent="handleSubmit">
        <div class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:col-span-2">
          Available Physical Cash on Hand:
          <strong class="font-mono-num text-[#0F2744]">{{ formatCurrency(currentPhysicalCash) }}</strong>
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-700">Deposit Date *</label>
          <input
            v-model="form.deposit_date"
            type="date"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Collection Period Covered *</label>
          <input
            v-model="form.collection_period"
            type="text"
            required
            placeholder="e.g. 2026-12-W2"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Bank Name *</label>
          <input
            v-model="form.bank_name"
            type="text"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Deposit Slip Number *</label>
          <input
            v-model="form.deposit_slip_number"
            type="text"
            required
            placeholder="Slip / Reference #"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-num text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Amount Deposited (PHP) *</label>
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
          <label class="block text-xs font-semibold text-slate-700">Deposited By *</label>
          <input
            v-model="form.deposited_by"
            type="text"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div class="sm:col-span-2">
          <label class="block text-xs font-semibold text-slate-700">Deposit Slip Evidence (Image / PDF)</label>
          <input
            type="file"
            accept="image/*,.pdf"
            class="mt-1 block w-full text-xs text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-200"
            @change="handleSlipUpload"
          />
        </div>
        <div class="sm:col-span-2">
          <label class="block text-xs font-semibold text-slate-700">Remarks</label>
          <input
            v-model="form.remarks"
            type="text"
            placeholder="e.g. Partial deposit for Week 2"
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
          class="rounded-lg bg-[#0F2744] px-4 py-2 text-sm font-semibold text-white hover:bg-[#16365E] disabled:opacity-50"
          @click="handleSubmit"
        >
          {{ submitting ? 'Posting...' : 'Post Bank Deposit' }}
        </button>
      </template>
    </BaseModal>

    <BaseModal
      :open="Boolean(selectedDeposit)"
      title="Bank Deposit Details"
      :subtitle="selectedDeposit?.deposit_number"
      max-width="md"
      @close="selectedDeposit = null"
    >
      <div v-if="selectedDeposit" class="space-y-3 text-xs">
        <div class="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <span class="text-slate-500">Deposit Date:</span>
          <span class="text-right font-medium">{{ formatDate(selectedDeposit.deposit_date) }}</span>
          <span class="text-slate-500">Collection Period:</span>
          <span class="text-right">{{ selectedDeposit.collection_period }}</span>
          <span class="text-slate-500">Bank Name:</span>
          <span class="text-right font-medium">{{ selectedDeposit.bank_name }}</span>
          <span class="text-slate-500">Slip Number:</span>
          <span class="text-right font-mono-num">{{ selectedDeposit.deposit_slip_number }}</span>
          <span class="text-slate-500">Amount Deposited:</span>
          <span class="text-right font-mono-num font-bold text-[#0F2744]">{{ formatCurrency(selectedDeposit.amount) }}</span>
          <span class="text-slate-500">Deposited By:</span>
          <span class="text-right">{{ selectedDeposit.deposited_by }}</span>
        </div>
        <div v-if="selectedDeposit.slip_attachment_name" class="space-y-2">
          <div class="flex items-center gap-1.5 text-sky-700">
            <Paperclip class="h-3.5 w-3.5" />
            <span>{{ selectedDeposit.slip_attachment_name }}</span>
          </div>
          <img
            v-if="selectedDeposit.slip_attachment_data?.startsWith('data:image')"
            :src="selectedDeposit.slip_attachment_data"
            alt="Deposit Slip"
            class="max-h-64 w-full rounded-lg border border-slate-200 object-contain"
          />
        </div>
      </div>
    </BaseModal>
  </div>
</template>
