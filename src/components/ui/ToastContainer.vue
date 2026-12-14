<script setup lang="ts">
import { store } from '@/services/dataStore'
import { CheckCircle2, AlertCircle, Info, AlertTriangle } from 'lucide-vue-next'
</script>

<template>
  <div class="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col gap-2">
    <div
      v-for="toast in store.toasts"
      :key="toast.id"
      class="pointer-events-auto flex items-center gap-2.5 rounded-lg border px-4 py-3 text-sm font-medium shadow-lg"
      :class="{
        'border-emerald-200 bg-emerald-50 text-emerald-900': toast.type === 'success',
        'border-red-200 bg-red-50 text-red-900': toast.type === 'error',
        'border-amber-200 bg-amber-50 text-amber-900': toast.type === 'warning',
        'border-slate-200 bg-white text-slate-900': toast.type === 'info',
      }"
    >
      <CheckCircle2 v-if="toast.type === 'success'" class="h-4 w-4 shrink-0 text-emerald-600" />
      <AlertCircle v-else-if="toast.type === 'error'" class="h-4 w-4 shrink-0 text-red-600" />
      <AlertTriangle v-else-if="toast.type === 'warning'" class="h-4 w-4 shrink-0 text-amber-600" />
      <Info v-else class="h-4 w-4 shrink-0 text-slate-600" />
      <span>{{ toast.message }}</span>
    </div>
  </div>
</template>
