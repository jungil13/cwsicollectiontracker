<script setup lang="ts">
import { onMounted } from 'vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import LoginView from '@/components/auth/LoginView.vue'
import ToastContainer from '@/components/ui/ToastContainer.vue'
import { initializeSession, store } from '@/services/dataStore'

onMounted(() => {
  initializeSession()
})
</script>

<template>
  <ToastContainer />
  <div
    v-if="store.initializing"
    class="flex min-h-screen flex-col items-center justify-center bg-[#0B1E36] text-slate-200"
  >
    <img
      src="/cwsi-logo.png"
      alt="Cordova Water System Inc."
      class="h-16 w-16 animate-pulse rounded-full bg-white p-1 shadow-md"
    />
    <p class="mt-3 text-xs font-medium tracking-wide text-slate-300">
      Verifying session...
    </p>
  </div>
  <LoginView v-else-if="store.mode === 'unauthenticated'" />
  <AppLayout v-else>
    <RouterView />
  </AppLayout>
</template>
