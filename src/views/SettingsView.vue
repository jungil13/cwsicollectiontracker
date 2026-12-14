<script setup lang="ts">
import { reactive, ref } from 'vue'
import { Save, Download, RotateCcw, KeyRound } from 'lucide-vue-next'
import { pushToast, resetDemoData, store, updateSystemSettings } from '@/services/dataStore'
import { supabase } from '@/services/supabaseClient'

const saving = ref(false)
const newPassword = ref('')
const confirmPassword = ref('')
const passwordMsg = ref('')

const form = reactive({
  company_name: store.settings.company_name,
  company_address: store.settings.company_address,
  company_phone: store.settings.company_phone,
  company_tin: store.settings.company_tin,
  receipt_prefix: store.settings.receipt_prefix,
  borrowing_prefix: store.settings.borrowing_prefix,
  repayment_prefix: store.settings.repayment_prefix,
  deposit_prefix: store.settings.deposit_prefix,
  reconciliation_prefix: store.settings.reconciliation_prefix,
  opening_cash_balance: store.settings.opening_cash_balance,
  opening_cash_date: store.settings.opening_cash_date,
})

async function handleSaveSettings() {
  saving.value = true
  try {
    await updateSystemSettings({ ...form })
  } catch (err: unknown) {
    pushToast('error', err instanceof Error ? err.message : 'Failed to save settings.')
  } finally {
    saving.value = false
  }
}

function downloadJsonBackup() {
  const payload = {
    exported_at: new Date().toISOString(),
    mode: store.mode,
    settings: store.settings,
    collections: store.collections,
    borrowings: store.borrowings,
    repayments: store.repayments,
    deposits: store.deposits,
    reconciliations: store.reconciliations,
    ledger: store.ledger,
    audit_logs: store.auditLogs,
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `cwsi-backup-${new Date().toISOString().slice(0, 10)}.json`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
  pushToast('success', 'Full financial backup JSON downloaded.')
}

async function handlePasswordChange() {
  passwordMsg.value = ''
  if (newPassword.value.length < 8) {
    passwordMsg.value = 'Password must be at least 8 characters.'
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    passwordMsg.value = 'Passwords do not match.'
    return
  }
  if (store.mode === 'demo' || !supabase) {
    passwordMsg.value = 'Password management is available in Production Supabase Auth mode.'
    return
  }
  const { error } = await supabase.auth.updateUser({ password: newPassword.value })
  if (error) {
    passwordMsg.value = error.message
  } else {
    newPassword.value = ''
    confirmPassword.value = ''
    pushToast('success', 'Cashier password updated.')
  }
}
</script>

<template>
  <div class="mx-auto max-w-4xl space-y-6">
    <!-- Company & Numbering Settings -->
    <form class="rounded-xl border border-slate-200 bg-white p-6 shadow-xs" @submit.prevent="handleSaveSettings">
      <h2 class="text-base font-semibold text-slate-900">Company &amp; Numbering Configuration</h2>
      <p class="mt-0.5 text-xs text-slate-500">
        Used on official receipts, PDF/Excel reports, and automatic transaction reference numbers.
      </p>

      <div class="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div class="sm:col-span-2">
          <label class="block text-xs font-semibold text-slate-700">Company Name</label>
          <input
            v-model="form.company_name"
            type="text"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div class="sm:col-span-2">
          <label class="block text-xs font-semibold text-slate-700">Company Address</label>
          <input
            v-model="form.company_address"
            type="text"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Phone Number</label>
          <input
            v-model="form.company_phone"
            type="text"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Company TIN</label>
          <input
            v-model="form.company_tin"
            type="text"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Receipt Prefix</label>
          <input
            v-model="form.receipt_prefix"
            type="text"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-num text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Borrowing Prefix</label>
          <input
            v-model="form.borrowing_prefix"
            type="text"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-num text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Repayment Prefix</label>
          <input
            v-model="form.repayment_prefix"
            type="text"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-num text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Deposit Prefix</label>
          <input
            v-model="form.deposit_prefix"
            type="text"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-num text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Opening Cash Balance (PHP)</label>
          <input
            v-model.number="form.opening_cash_balance"
            type="number"
            step="0.01"
            min="0"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-num text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700">Opening Balance Date</label>
          <input
            v-model="form.opening_cash_date"
            type="date"
            required
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
          />
        </div>
      </div>

      <div class="mt-5 flex justify-end">
        <button
          type="submit"
          :disabled="saving"
          class="inline-flex items-center gap-2 rounded-lg bg-[#0F2744] px-4 py-2 text-sm font-semibold text-white hover:bg-[#16365E]"
        >
          <Save class="h-4 w-4" />
          <span>{{ saving ? 'Saving...' : 'Save Configuration' }}</span>
        </button>
      </div>
    </form>

    <!-- Cashier Account & Password -->
    <div class="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
      <h2 class="text-base font-semibold text-slate-900">Cashier Account &amp; Password Management</h2>
      <div class="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
        <div><strong>Name:</strong> {{ store.user?.full_name }}</div>
        <div><strong>Email:</strong> {{ store.user?.email }}</div>
        <div><strong>Role:</strong> {{ store.user?.role?.toUpperCase() }}</div>
      </div>

      <form class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2" @submit.prevent="handlePasswordChange">
        <input
          v-model="newPassword"
          type="password"
          placeholder="New Password (min 8 chars)"
          class="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
        />
        <input
          v-model="confirmPassword"
          type="password"
          placeholder="Confirm New Password"
          class="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0F2744] focus:outline-none"
        />
        <div v-if="passwordMsg" class="text-xs text-amber-700 sm:col-span-2">{{ passwordMsg }}</div>
        <div class="sm:col-span-2">
          <button
            type="submit"
            class="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <KeyRound class="h-3.5 w-3.5" />
            Update Password
          </button>
        </div>
      </form>
    </div>

    <!-- Backup & Recovery -->
    <div class="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
      <h2 class="text-base font-semibold text-slate-900">Backup &amp; Data Export</h2>
      <p class="mt-0.5 text-xs text-slate-500">
        Export a complete JSON snapshot of all collections, borrowings, repayments, deposits, reconciliations, cash ledger, and audit logs.
      </p>
      <div class="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          class="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          @click="downloadJsonBackup"
        >
          <Download class="h-4 w-4" />
          Download Full JSON Backup
        </button>

        <button
          v-if="store.mode === 'demo'"
          type="button"
          class="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
          @click="resetDemoData"
        >
          <RotateCcw class="h-4 w-4" />
          Reset Demo Dataset
        </button>
      </div>
    </div>
  </div>
</template>
