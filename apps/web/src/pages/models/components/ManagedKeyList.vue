<template>
  <section class="surface h-full shrink-0 overflow-hidden">
    <div class="flex min-h-14 items-center justify-between gap-3.5 border-b border-line px-4 py-2.5">
      <div>
        <h2 class="m-0 text-[14px]">密钥管理</h2>
        <p class="mb-0 mt-1 text-[12px] text-subtle max-[620px]:hidden">
          {{ category === 'env'
            ? '供服务端功能读取的运行环境密钥，按变量名标识'
            : '供 MCP 连接复用，可随时替换或解除绑定' }}
        </p>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <span class="inline-flex h-[29px] items-center gap-[5px] rounded-[6px] bg-success-soft px-[9px] text-[12px] text-success max-[620px]:hidden">
          <ShieldCheck :size="13" />
          加密存储
        </span>
        <Button size="sm" @click="emit('create')">
          <Plus :size="14" />
          新增密钥
        </Button>
      </div>
    </div>

    <div class="flex items-center gap-1 border-b border-line px-4 py-2" role="tablist" aria-label="密钥分类">
      <Button
        v-for="tab in keyCategoryTabs"
        :key="tab.value"
        variant="unstyled"
        type="button"
        role="tab"
        class="h-8 rounded-[6px] px-2.5 text-[12px] transition-colors"
        :class="category === tab.value
          ? 'bg-[var(--surface-3)] font-650 text-ink'
          : 'text-muted hover:bg-[var(--surface-2)] hover:text-ink'"
        :aria-selected="category === tab.value"
        @click="emit('update:category', tab.value)"
      >
        {{ tab.label }}
        <span class="ml-1 text-[11px] font-normal text-subtle">{{ tab.count }}</span>
      </Button>
    </div>

    <div class="overflow-x-auto max-[900px]:hidden">
      <table class="data-table min-w-[820px]">
        <thead>
          <tr>
            <th class="w-[27%]">密钥</th>
            <th class="w-[15%]">{{ category === 'env' ? '变量名' : '认证方式' }}</th>
            <th class="w-[22%]">密钥值</th>
            <th class="w-[14%]">使用情况</th>
            <th class="w-[12%]">更新时间</th>
            <th class="w-[10%] text-right">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="loading">
            <td colspan="6" class="h-[150px] text-center text-subtle">正在加载密钥…</td>
          </tr>
          <tr v-else-if="!filteredKeys.length">
            <td colspan="6" class="h-[190px]">
              <div class="flex flex-col items-center justify-center gap-2 text-center">
                <span class="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--surface-3)] text-subtle">
                  <KeyRound :size="17" />
                </span>
                <strong class="text-[12px] text-ink">
                  {{ category === 'env' ? '还没有 ENV 密钥' : '还没有 MCP 密钥' }}
                </strong>
                <span class="text-[12px] text-subtle">
                  {{ category === 'env'
                    ? '新增后可按环境变量名供服务端功能读取。'
                    : '新增后可绑定到 MCP 连接，测试调用会使用它完成认证。' }}
                </span>
                <Button size="sm" class="mt-1" @click="emit('create')">
                  <Plus :size="13" />
                  新增密钥
                </Button>
              </div>
            </td>
          </tr>
          <template v-else>
            <tr v-for="key in filteredKeys" :key="key.id">
              <td>
                <div class="flex min-w-0 items-center gap-2.5">
                  <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] bg-primary-soft text-primary">
                    <KeyRound :size="14" />
                  </span>
                  <div class="min-w-0">
                    <strong class="block truncate text-[12px] text-ink">{{ key.name }}</strong>
                    <span class="mt-0.5 block max-w-[260px] truncate text-[11px] text-subtle">
                      {{ key.description || '未填写用途说明' }}
                    </span>
                  </div>
                </div>
              </td>
              <td>
                <span
                  class="inline-flex h-[22px] max-w-full items-center rounded-[4px] bg-[var(--surface-3)] px-1.5 text-[11px] text-muted"
                  :class="category === 'env' ? 'font-mono' : ''"
                >
                  {{ category === 'env' ? (key.envKey || '未设置') : authLabel(key) }}
                </span>
              </td>
              <td>
                <div class="flex min-w-0 items-center gap-1.5">
                  <KeyRound :size="12" class="shrink-0 text-subtle" />
                  <span class="truncate font-mono text-[12px] text-ink">{{ key.maskedHint }}</span>
                </div>
              </td>
              <td>
                <span
                  class="inline-flex h-[22px] items-center rounded-[4px] px-1.5 text-[11px]"
                  :class="key.usedBy
                    ? 'bg-info-soft text-info'
                    : 'bg-[var(--surface-3)] text-subtle'"
                >
                  {{ key.usedBy
                    ? `${key.usedBy} 个连接`
                    : category === 'env'
                      ? '运行时可用'
                      : '未使用' }}
                </span>
              </td>
              <td class="text-[11px] tabular-nums text-subtle">{{ formatTime(key.updatedAt) }}</td>
              <td>
                <div class="flex items-center justify-end gap-0.5">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    class="!h-7 !w-7 text-subtle hover:text-ink"
                    aria-label="编辑密钥"
                    title="编辑密钥"
                    @click="emit('edit', key)"
                  >
                    <Pencil :size="13" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    class="!h-7 !w-7 text-subtle hover:text-danger"
                    aria-label="删除密钥"
                    title="删除密钥"
                    @click="emit('remove', key)"
                  >
                    <Trash2 :size="13" />
                  </Button>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <div class="hidden flex-col max-[900px]:flex">
      <div v-if="loading" class="flex min-h-[120px] items-center justify-center text-[12px] text-subtle">
        正在加载密钥…
      </div>
      <div v-else-if="!filteredKeys.length" class="flex min-h-[190px] flex-col items-center justify-center gap-2 px-4 text-center">
        <span class="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--surface-3)] text-subtle">
          <KeyRound :size="17" />
        </span>
        <strong class="text-[12px] text-ink">
          {{ category === 'env' ? '还没有 ENV 密钥' : '还没有 MCP 密钥' }}
        </strong>
        <span class="text-[12px] text-subtle">
          {{ category === 'env' ? '新增后可按环境变量名供服务端功能读取。' : '新增后可绑定到 MCP 连接。' }}
        </span>
        <Button size="sm" class="mt-1" @click="emit('create')">
          <Plus :size="13" />
          新增密钥
        </Button>
      </div>
      <template v-else>
        <article v-for="key in filteredKeys" :key="key.id" class="border-b border-line p-3 last:border-b-0">
          <div class="flex items-start justify-between gap-2">
            <div class="flex min-w-0 items-center gap-2.5">
              <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] bg-primary-soft text-primary">
                <KeyRound :size="14" />
              </span>
              <div class="min-w-0">
                <strong class="block truncate text-[12px] text-ink">{{ key.name }}</strong>
                <span class="mt-0.5 block truncate text-[11px] text-subtle">{{ key.description || '未填写用途说明' }}</span>
              </div>
            </div>
            <span
              class="shrink-0 rounded-[4px] px-1.5 py-0.5 text-[11px]"
              :class="key.usedBy ? 'bg-info-soft text-info' : 'bg-[var(--surface-3)] text-subtle'"
            >
              {{ key.usedBy
                ? `${key.usedBy} 个连接`
                : category === 'env'
                  ? '运行时可用'
                  : '未使用' }}
            </span>
          </div>
          <div class="mt-2.5 flex min-w-0 items-center gap-1.5 rounded-[5px] bg-[var(--surface-3)] px-2 py-1.5">
            <KeyRound :size="12" class="shrink-0 text-subtle" />
            <span class="truncate font-mono text-[12px] text-ink">{{ key.maskedHint }}</span>
            <span class="ml-auto shrink-0 text-[11px] text-subtle">
              {{ category === 'env' ? (key.envKey || '未设置') : authLabel(key) }}
            </span>
          </div>
          <div class="mt-2 flex items-center justify-between">
            <span class="text-[11px] text-subtle">{{ formatTime(key.updatedAt) }}</span>
            <div class="flex items-center gap-0.5">
              <Button variant="ghost" size="icon-sm" class="!h-7 !w-7 text-subtle" aria-label="编辑密钥" @click="emit('edit', key)">
                <Pencil :size="13" />
              </Button>
              <Button variant="ghost" size="icon-sm" class="!h-7 !w-7 text-subtle hover:text-danger" aria-label="删除密钥" @click="emit('remove', key)">
                <Trash2 :size="13" />
              </Button>
            </div>
          </div>
        </article>
      </template>
    </div>

    <div class="flex items-start gap-1.5 border-t border-line bg-[var(--surface-2)] px-3.5 py-2 text-[12px] leading-[1.5] text-subtle">
      <CircleAlert :size="13" />
      <span>
        {{ category === 'env'
          ? 'ENV 密钥只会由需要它的服务端功能按变量名读取，不会出现在 MCP 连接的密钥选择器中。'
          : '密钥只用于服务端代理 MCP 请求；正在被连接使用时会阻止删除，需先在连接详情解除绑定。' }}
      </span>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Button } from '@ai-reflow/ui'
import {
  CircleAlert,
  KeyRound,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-vue-next'
import type {
  ManagedSecretCategory,
  McpManagedKeyDto,
} from '@/services/reflowApi'

const props = defineProps<{
  keys: McpManagedKeyDto[]
  loading: boolean
  category: ManagedSecretCategory
}>()

const emit = defineEmits<{
  create: []
  edit: [key: McpManagedKeyDto]
  remove: [key: McpManagedKeyDto]
  'update:category': [category: ManagedSecretCategory]
}>()

const keyCategoryTabs = computed(() => [
  {
    value: 'mcp' as const,
    label: 'MCP',
    count: props.keys.filter((key) => key.category === 'mcp').length,
  },
  {
    value: 'env' as const,
    label: 'ENV',
    count: props.keys.filter((key) => key.category === 'env').length,
  },
])

const filteredKeys = computed(() =>
  props.keys.filter((key) => key.category === props.category),
)

function authLabel(key: McpManagedKeyDto) {
  if (key.authType === 'custom-header') {
    return `Header · ${key.headerName || '未命名'}`
  }
  if (key.authType === 'api-key') return 'API Key'
  return 'Bearer Token'
}

function formatTime(value: string) {
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}
</script>
