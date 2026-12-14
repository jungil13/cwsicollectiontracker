<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    variant?: 'green' | 'red' | 'orange' | 'blue' | 'slate'
  }>(),
  { variant: 'slate' }
)

const classes = computed(() => {
  switch (props.variant) {
    case 'green':
      return 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
    case 'red':
      return 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/20'
    case 'orange':
      return 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/25'
    case 'blue':
      return 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20'
    default:
      return 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-500/20'
  }
})
</script>

<template>
  <span
    class="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap"
    :class="classes"
  >
    <slot />
  </span>
</template>
