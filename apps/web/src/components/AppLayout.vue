<template>
  <div class="h-screen overflow-hidden bg-canvas">
    <Menu />
    <div class="ml-[236px] flex h-full min-h-0 flex-col max-md:ml-0">
      <header data-testid="app-header" class="flex h-[62px] shrink-0 items-center justify-between gap-4 border-b border-line bg-white/96 px-7 max-md:pl-[62px] max-md:pr-4">
        <nav class="flex min-w-0 items-center gap-2 text-[14px] text-muted" aria-label="页面导航">
          <RouterLink to="/" class="shrink-0 font-500 hover:text-ink max-sm:hidden">AI 工作流</RouterLink>
          <ChevronRight :size="15" class="shrink-0 text-subtle max-sm:hidden" />
          <strong class="truncate font-650 text-ink">{{ pageTitle }}</strong>
        </nav>
        <div class="flex min-w-0 shrink-0 items-center gap-2">
          <div id="page-header-actions" class="flex min-w-0 items-center justify-end gap-2 overflow-x-auto py-1" />
          <span class="hidden h-5 w-px shrink-0 bg-line sm:block" aria-hidden="true" />
          <Button
            variant="ghost"
            class="h-[34px] w-[34px] shrink-0 px-0 text-muted"
            title="退出登录"
            aria-label="退出登录"
            data-testid="logout-button"
            :disabled="signingOut"
            @click="signOut"
          >
            <LogOut :size="15" />
          </Button>
        </div>
      </header>
      <main class="min-h-0 flex-1 overflow-y-auto">
        <div
          data-testid="app-content"
          class="mx-auto min-h-full w-full"
          :class="fullWidthRoutes.has(String(route.name)) ? '' : 'max-w-[1440px]'"
        >
          <RouterView />
        </div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { Button } from '@ai-reflow/ui'
import { ChevronRight, LogOut } from 'lucide-vue-next'
import { useAuthStore } from '@/stores'
import Menu from './Menu.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const signingOut = ref(false)
const fullWidthRoutes = new Set([
  'agents',
  'agent-workbench',
  'knowledge',
  'users',
  'models',
  'skills',
  'plugins',
  'plugins-dify',
  'mcp',
])

const pageTitle = computed(() => String(route.meta.title ?? route.name ?? 'AI 工作流'))

async function signOut() {
  if (signingOut.value) return
  signingOut.value = true
  try {
    await auth.logout()
  } finally {
    await router.replace('/login')
    signingOut.value = false
  }
}
</script>

<style scoped>
#page-header-actions:empty + span {
  display: none;
}
</style>
