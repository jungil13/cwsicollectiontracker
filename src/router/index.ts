import { createRouter, createWebHistory } from 'vue-router'
import DashboardView from '@/views/DashboardView.vue'
import CollectionsView from '@/views/CollectionsView.vue'
import BorrowingsView from '@/views/BorrowingsView.vue'
import RepaymentsView from '@/views/RepaymentsView.vue'
import DepositsView from '@/views/DepositsView.vue'
import ReconciliationView from '@/views/ReconciliationView.vue'
import LedgerView from '@/views/LedgerView.vue'
import ReportsView from '@/views/ReportsView.vue'
import SettingsView from '@/views/SettingsView.vue'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: DashboardView, meta: { title: 'Dashboard' } },
    { path: '/collections', component: CollectionsView, meta: { title: 'Customer Collections' } },
    { path: '/borrowings', component: BorrowingsView, meta: { title: 'Cash Borrowings' } },
    { path: '/repayments', component: RepaymentsView, meta: { title: 'Borrowing Repayments' } },
    { path: '/deposits', component: DepositsView, meta: { title: 'Bank Deposits' } },
    { path: '/reconciliation', component: ReconciliationView, meta: { title: 'Cash Reconciliation' } },
    { path: '/ledger', component: LedgerView, meta: { title: 'Cash Ledger' } },
    { path: '/reports', component: ReportsView, meta: { title: 'Financial Reports' } },
    { path: '/settings', component: SettingsView, meta: { title: 'System Settings' } },
  ],
})
