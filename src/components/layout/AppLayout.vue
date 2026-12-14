<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  LayoutDashboard,
  Receipt,
  HandCoins,
  RotateCcw,
  Landmark,
  Scale,
  BookOpen,
  FileBarChart2,
  Settings,
  LogOut,
  Menu,
  X,
  AlertTriangle,
  Download,
} from 'lucide-vue-next'
import { currentPhysicalCash, signOut, store } from '@/services/dataStore'
import { usePwaInstall } from '@/composables/usePwaInstall'
import { formatCurrency } from '@/utils/formatters'

const { canInstall, isInstalled, installApp } = usePwaInstall()

const route = useRoute()
const router = useRouter()
const mobileOpen = ref(false)

const navItems = [
  { name: 'Dashboard', path: '/', icon: LayoutDashboard },
  { name: 'Customer Collections', path: '/collections', icon: Receipt },
  { name: 'Cash Borrowings', path: '/borrowings', icon: HandCoins },
  { name: 'Repayments', path: '/repayments', icon: RotateCcw },
  { name: 'Bank Deposits', path: '/deposits', icon: Landmark },
  { name: 'Cash Reconciliation', path: '/reconciliation', icon: Scale },
  { name: 'Cash Ledger', path: '/ledger', icon: BookOpen },
  { name: 'Reports', path: '/reports', icon: FileBarChart2 },
  { name: 'Settings', path: '/settings', icon: Settings },
]

function navigate(path: string) {
  router.push(path)
  mobileOpen.value = false
}

async function handleSignOut() {
  await signOut()
}
</script>

<template>
  <div class="flex h-screen overflow-hidden bg-slate-100 text-slate-900 print:h-auto print:overflow-visible">
    <!-- Mobile backdrop -->
    <div
      v-if="mobileOpen"
      class="fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
      @click="mobileOpen = false"
    />

    <!-- Dark Navy Sidebar -->
    <aside
      class="no-print fixed inset-y-0 left-0 z-40 flex h-full w-64 shrink-0 flex-col bg-[#0B1E36] text-slate-100 transition-transform duration-200 lg:static lg:translate-x-0"
      :class="mobileOpen ? 'translate-x-0' : '-translate-x-full'"
    >
      <div class="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <div class="flex items-center gap-2.5">
          <img
            src="/cwsi-logo.png"
            alt="Cordova Water System Inc."
            class="h-10 w-10 shrink-0 rounded-full bg-white p-0.5 object-contain"
          />
          <div>
            <div class="text-sm font-bold tracking-tight text-white">CWSI Tracker</div>
            <div class="text-[11px] text-slate-400">Cash Accountability</div>
          </div>
        </div>
        <button class="rounded p-1 text-slate-400 hover:text-white lg:hidden" @click="mobileOpen = false">
          <X class="h-5 w-5" />
        </button>
      </div>

      <nav class="no-scrollbar flex-1 space-y-1 overflow-y-auto px-3 py-4">
        <button
          v-for="item in navItems"
          :key="item.path"
          type="button"
          class="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors"
          :class="
            route.path === item.path
              ? 'bg-[#16365E] text-white shadow-xs ring-1 ring-white/10'
              : 'text-slate-300 hover:bg-white/5 hover:text-white'
          "
          @click="navigate(item.path)"
        >
          <component :is="item.icon" class="h-4 w-4 shrink-0" />
          <span>{{ item.name }}</span>
        </button>
      </nav>

      <div class="border-t border-white/10 p-4">
        <div class="mb-3 rounded-lg bg-white/5 px-3 py-2.5">
          <div class="text-[11px] uppercase tracking-wider text-slate-400">Signed in as</div>
          <div class="mt-0.5 truncate text-xs font-semibold text-white">
            {{ store.user?.full_name || 'Authorized Cashier' }}
          </div>
          <div class="truncate text-[11px] text-slate-400">{{ store.user?.email }}</div>
        </div>
        <button
          type="button"
          class="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10"
          @click="handleSignOut"
        >
          <LogOut class="h-3.5 w-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>

    <!-- Main Content Area -->
    <div class="flex min-w-0 flex-1 flex-col overflow-hidden print:overflow-visible">
      <!-- Demo Mode Banner -->
      <div
        v-if="store.mode === 'demo'"
        class="no-print flex shrink-0 items-center justify-between gap-2 bg-amber-500 px-4 py-1.5 text-xs font-semibold text-slate-950"
      >
        <div class="flex items-center gap-2">
          <AlertTriangle class="h-4 w-4 shrink-0" />
          <span>DEMO MODE ACTIVE — Sample financial records are isolated in browser storage and not connected to production.</span>
        </div>
      </div>

      <!-- Top Bar -->
      <header class="no-print flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:px-8">
        <div class="flex items-center gap-3">
          <button
            type="button"
            class="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 lg:hidden"
            @click="mobileOpen = true"
          >
            <Menu class="h-5 w-5" />
          </button>
          <div>
            <h1 class="text-base font-semibold text-slate-900 lg:text-lg">{{ route.meta.title || 'Dashboard' }}</h1>
            <p class="hidden text-xs text-slate-500 sm:block">{{ store.settings.company_name }}</p>
          </div>
        </div>

        <div class="flex items-center gap-3">
          <button
            v-if="canInstall && !isInstalled"
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg border border-[#0F2744]/20 bg-[#0F2744]/5 px-3 py-1.5 text-xs font-semibold text-[#0F2744] hover:bg-[#0F2744]/10"
            @click="installApp"
          >
            <Download class="h-3.5 w-3.5" />
            <span class="hidden sm:inline">Install App</span>
          </button>

          <div class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-right">
            <div class="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Expected Cash on Hand
            </div>
            <div class="font-mono-num text-sm font-bold text-[#0F2744]">
              {{ formatCurrency(currentPhysicalCash) }}
            </div>
          </div>
        </div>
      </header>

      <!-- Page View -->
      <main class="no-scrollbar flex-1 overflow-y-auto p-4 lg:p-8 print:overflow-visible">
        <slot />
      </main>
    </div>
  </div>
</template>
