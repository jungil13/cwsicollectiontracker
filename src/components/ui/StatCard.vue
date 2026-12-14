<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    label: string
    value: string
    subtitle?: string
    tone?: 'neutral' | 'green' | 'red' | 'orange' | 'navy'
  }>(),
  { tone: 'neutral' }
)

const borderClass = computed(() => {
  switch (props.tone) {
    case 'green':
      return 'border-l-4 border-l-emerald-600'
    case 'red':
      return 'border-l-4 border-l-red-600'
    case 'orange':
      return 'border-l-4 border-l-amber-500'
    case 'navy':
      return 'border-l-4 border-l-[#0F2744]'
    default:
      return 'border-l-4 border-l-slate-300'
  }
})

const valueClass = computed(() => {
  switch (props.tone) {
    case 'green':
      return 'text-emerald-700'
    case 'red':
      return 'text-red-700'
    case 'orange':
      return 'text-amber-700'
    default:
      return 'text-slate-900'
  }
})
</script>

<template>
  <div
    class="rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-shadow hover:shadow-sm"
    :class="borderClass"
  >
    <div class="flex items-center justify-between gap-2">
      <span class="text-xs font-medium uppercase tracking-wide text-slate-500">{{ label }}</span>
      <slot name="icon" />
    </div>
    <div class="mt-2 font-mono-num text-xl font-semibold tracking-tight" :class="valueClass">
      {{ value }}
    </div>
    <p v-if="subtitle" class="mt-1 text-xs text-slate-500">{{ subtitle }}</p>
  </div>
</template>
