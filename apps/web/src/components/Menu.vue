<template>
  <Button
    variant="outline"
    size="icon-sm"
    class="fixed left-[13px] top-[13px] z-35 hidden border-line bg-white/90 shadow-sm max-md:inline-flex"
    aria-label="打开导航"
    @click="menuOpen = true"
  >
    <MenuIcon :size="19" />
  </Button>
  <Transition
    enter-active-class="transition-opacity duration-180"
    leave-active-class="transition-opacity duration-180"
    enter-from-class="opacity-0"
    leave-to-class="opacity-0"
  >
    <div
      v-if="menuOpen"
      class="fixed inset-0 z-39 bg-[rgba(10,12,18,0.24)] max-md:block md:hidden"
      @click="menuOpen = false"
    />
  </Transition>
  <aside
    class="fixed inset-y-0 left-0 z-40 flex w-[236px] flex-col border-r border-line bg-[#f8f9fb] transition-transform duration-220 max-md:-translate-x-full max-md:shadow-lg"
    :class="{ 'max-md:!translate-x-0': menuOpen }"
  >
    <div class="flex h-[74px] items-center gap-2.5 px-[21px] py-[15px]">
      <BrandMark />
      <div>
        <div class="text-[17px] font-[750] text-ink">Reflow</div>
        <div class="mt-px text-[12px] text-muted">AI 工作流</div>
      </div>
    </div>

    <nav class="flex-1 overflow-y-auto px-3">
      <div class="px-2.5 pb-[7px] pt-2.5 text-[12px] font-550 text-subtle">工作台</div>
      <RouterLink
        v-for="item in primaryNav"
        :key="item.to"
        :to="item.to"
        class="mb-px flex h-[38px] items-center gap-2.5 rounded-[7px] px-[11px] text-[12px] font-500 transition-colors"
        :class="isNavActive(item) ? 'bg-primary-soft text-primary font-650' : 'text-muted hover:bg-[#f0f2f6] hover:text-ink'"
        @click="menuOpen = false"
      >
        <component :is="item.icon" :size="17" :stroke-width="1.8" />
        <span>{{ item.label }}</span>
      </RouterLink>
      <div class="px-2.5 pb-[7px] pt-[22px] text-[12px] font-550 text-subtle">管理</div>
      <RouterLink
        v-for="item in adminNav"
        :key="item.to"
        :to="item.to"
        class="mb-px flex h-[38px] items-center gap-2.5 rounded-[7px] px-[11px] text-[12px] font-500 transition-colors"
        :class="isNavActive(item) ? 'bg-primary-soft text-primary font-650' : 'text-muted hover:bg-[#f0f2f6] hover:text-ink'"
        @click="menuOpen = false"
      >
        <component :is="item.icon" :size="17" :stroke-width="1.8" />
        <span>{{ item.label }}</span>
      </RouterLink>
    </nav>
    <footer class="border-t border-line px-3 py-3">
      <div class="flex items-center gap-2.5 rounded-[7px] px-2 py-2">
        <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] bg-primary-soft text-[12px] font-650 text-primary">
          {{ (auth.user?.username ?? '?').slice(0, 1).toUpperCase() }}
        </span>
        <div class="min-w-0 flex-1">
          <div class="truncate text-[12px] font-600 text-ink">{{ auth.user?.username ?? '未登录' }}</div>
          <div class="mt-0.5 truncate text-[12px] text-subtle">
            {{ auth.user?.userNo ?? '—' }} · {{ auth.isAdmin ? '管理员' : '成员' }}
          </div>
        </div>
      </div>
    </footer>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { Button } from '@ai-reflow/ui'
import {
  Activity,
  BookOpen,
  Bot,
  Boxes,
  LayoutGrid,
  Menu as MenuIcon,
  PackageOpen,
  Plug,
  Settings2,
  Sparkles,
  UsersRound,
} from 'lucide-vue-next'
import { useAuthStore } from '@/stores'
import BrandMark from './BrandMark.vue'

const menuOpen = ref(false)
const route = useRoute()
const auth = useAuthStore()

const primaryNav = computed(() => [
  { to: '/', label: '工作流', icon: LayoutGrid },
  { to: '/runs', label: '运行记录', icon: Activity },
  { to: '/knowledge', label: '知识库', icon: BookOpen },
  { to: '/templates', label: '模板市场', icon: Boxes },
  { to: '/plugins', label: '插件市场', icon: PackageOpen },
  { to: '/mcp', label: 'MCP 连接', icon: Plug },
  { to: '/agents', label: '智能体', icon: Bot },
  { to: '/skills', label: '技能市场', icon: Sparkles },
])

const adminNav = computed(() => [
  ...(auth.isAdmin
    ? [{ to: '/users', label: '用户管理', icon: UsersRound }]
    : []),
  { to: '/models', label: '系统设置', icon: Settings2 },
])

function isNavActive(item: { to: string }) {
  return item.to === '/' ? route.path === '/' : route.path.startsWith(item.to)
}
</script>
