<script setup lang="ts">
import BaseModal from './BaseModal.vue'

withDefaults(
  defineProps<{
    open: boolean
    title: string
    message: string
    confirmText?: string
    danger?: boolean
    loading?: boolean
  }>(),
  {
    confirmText: 'Confirm',
    danger: false,
    loading: false,
  }
)

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()
</script>

<template>
  <BaseModal :open="open" :title="title" max-width="md" @close="emit('cancel')">
    <p class="text-sm text-slate-600">{{ message }}</p>
    <slot />
    <template #footer>
      <button
        type="button"
        class="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        :disabled="loading"
        @click="emit('cancel')"
      >
        Cancel
      </button>
      <button
        type="button"
        class="rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        :class="danger ? 'bg-red-600 hover:bg-red-700' : 'bg-[#0F2744] hover:bg-[#16365E]'"
        :disabled="loading"
        @click="emit('confirm')"
      >
        {{ loading ? 'Processing...' : confirmText }}
      </button>
    </template>
  </BaseModal>
</template>
