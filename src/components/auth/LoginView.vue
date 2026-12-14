<script setup lang="ts">
import { ref } from 'vue'
import { Lock, AlertCircle, PlayCircle, Download } from 'lucide-vue-next'
import { enterDemoMode, signInWithSupabase } from '@/services/dataStore'
import { isSupabaseConfigured } from '@/services/supabaseClient'
import { usePwaInstall } from '@/composables/usePwaInstall'

const { canInstall, isInstalled, installApp } = usePwaInstall()

const email = ref('')
const password = ref('')
const loading = ref(false)
const errorMsg = ref('')

async function handleLogin() {
  errorMsg.value = ''
  loading.value = true
  try {
    await signInWithSupabase(email.value.trim(), password.value)
  } catch (err: unknown) {
    errorMsg.value = err instanceof Error ? err.message : 'Authentication failed.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center bg-[#0B1E36] p-4">
    <div class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-2xl">
      <div class="flex items-center gap-3">
        <img
          src="/cwsi-logo.png"
          alt="Cordova Water System Inc."
          class="h-12 w-12 shrink-0 rounded-full object-contain"
        />
        <div>
          <h1 class="text-lg font-bold text-slate-900">CWSI Collection Tracker</h1>
          <p class="text-xs text-slate-500">Cash Accountability &amp; Reconciliation System</p>
        </div>
      </div>

      <div
        v-if="!isSupabaseConfigured"
        class="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
      >
        <strong>Supabase environment variables not detected.</strong> Configure
        <code class="rounded bg-amber-100 px-1">VITE_SUPABASE_URL</code> and
        <code class="rounded bg-amber-100 px-1">VITE_SUPABASE_PUBLISHABLE_KEY</code> in <code class="rounded bg-amber-100 px-1">.env</code> for
        production mode, or use Demo Mode below.
      </div>

      <form class="mt-6 space-y-4" @submit.prevent="handleLogin">
        <div>
          <label class="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Cashier Email
          </label>
          <input
            v-model="email"
            type="email"
            required
            placeholder="cashier@cwsi.ph"
            class="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0F2744] focus:ring-2 focus:ring-[#0F2744]/20 focus:outline-none"
          />
        </div>

        <div>
          <label class="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Password
          </label>
          <input
            v-model="password"
            type="password"
            required
            placeholder="••••••••"
            class="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0F2744] focus:ring-2 focus:ring-[#0F2744]/20 focus:outline-none"
          />
        </div>

        <div
          v-if="errorMsg"
          class="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700"
        >
          <AlertCircle class="mt-0.5 h-4 w-4 shrink-0" />
          <span>{{ errorMsg }}</span>
        </div>

        <button
          type="submit"
          :disabled="loading || !isSupabaseConfigured"
          class="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F2744] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#16365E] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Lock class="h-4 w-4" />
          <span>{{ loading ? 'Signing in...' : 'Sign In (Production)' }}</span>
        </button>
      </form>

      <div class="my-6 flex items-center gap-3">
        <div class="h-px flex-1 bg-slate-200" />
        <span class="text-xs font-medium text-slate-400">OR</span>
        <div class="h-px flex-1 bg-slate-200" />
      </div>

      <button
        type="button"
        class="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
        @click="enterDemoMode"
      >
        <PlayCircle class="h-4 w-4 text-amber-600" />
        <span>Launch Isolated Demo Mode</span>
      </button>
      <p class="mt-2 text-center text-[11px] text-slate-500">
        Demo mode uses sample water-utility data stored locally in your browser.
      </p>

      <button
        v-if="canInstall && !isInstalled"
        type="button"
        class="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-[#0F2744]/25 bg-[#0F2744]/5 px-4 py-2 text-xs font-semibold text-[#0F2744] hover:bg-[#0F2744]/10"
        @click="installApp"
      >
        <Download class="h-3.5 w-3.5" />
        <span>Install as Desktop / Android App</span>
      </button>
    </div>
  </div>
</template>
