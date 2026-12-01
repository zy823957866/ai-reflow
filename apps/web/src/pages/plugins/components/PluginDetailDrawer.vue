<template>
  <Dialog :open="open" @update:open="$emit('update:open', $event)">
    <DialogContent
      class="left-auto right-0 top-0 flex h-full max-h-none w-[min(720px,100vw)] translate-0 flex-col gap-0 overflow-hidden rounded-none border-y-0 border-r-0 p-0"
      :show-close="false"
    >
      <header class="flex min-h-[72px] items-center justify-between gap-4 border-b border-line px-5">
        <div class="flex min-w-0 items-center gap-3">
          <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-primary-soft text-primary">
            <Plug :size="19" />
          </span>
          <div class="min-w-0">
            <DialogTitle class="truncate text-[17px] font-700 text-ink">
              {{ entry?.name }}
            </DialogTitle>
            <DialogDescription class="mt-1 block truncate text-[12px] text-subtle">
              {{ entry?.publisher }} · {{ entry ? pluginCategory(entry) : '' }} · v{{ entry?.latestVersion }}
            </DialogDescription>
          </div>
        </div>
        <DialogClose as-child>
          <Button variant="ghost" size="icon" title="关闭插件详情" aria-label="关闭插件详情">
            <X :size="16" />
          </Button>
        </DialogClose>
      </header>

      <div v-if="entry" class="flex-1 overflow-y-auto px-5 py-4">
        <div class="flex flex-wrap items-center gap-2">
          <span
            class="inline-flex items-center gap-1 rounded-[5px] px-2 py-1 text-[11px] font-600"
            :class="entry.verified ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning'"
          >
            <ShieldCheck :size="11" />
            {{ entry.verified ? '官方已验证' : '未签名' }}
          </span>
          <span class="rounded-[5px] bg-[var(--surface-3)] px-2 py-1 text-[11px] text-subtle">
            {{ latestVersion?.verification.license || '未声明' }}
          </span>
          <span class="rounded-[5px] bg-[var(--surface-3)] px-2 py-1 text-[11px] text-subtle">
            checksum {{ latestVersion?.verification.checksum ?? 'missing' }}
          </span>
          <span class="rounded-[5px] bg-[var(--surface-3)] px-2 py-1 text-[11px] text-subtle">
            {{ install ? `已接入 v${install.version}` : '可直接启用' }}
          </span>
        </div>

        <p class="mb-0 mt-4 text-[12px] leading-[1.7] text-muted">
          {{ entry.description }}
        </p>

        <div class="mt-4 flex flex-wrap gap-1">
          <Button
            v-for="tab in tabs"
            :key="tab.value"
            variant="unstyled"
            type="button"
            class="h-7 rounded-[5px] px-2.5 text-[12px]"
            :class="activeTab === tab.value
              ? 'bg-primary-soft text-primary'
              : 'text-subtle'"
            @click="activeTab = tab.value"
          >
            {{ tab.label }}
          </Button>
        </div>

        <p
          v-if="activeTab === 'methods' && !install"
          class="mb-0 mt-3 text-[11px] text-subtle"
        >
          启用插件后即可调试和执行方法。
        </p>
        <section v-if="activeTab === 'methods'" class="mt-4 overflow-hidden rounded-[7px] border border-line">
          <PluginMethodList
            :methods="entry.methods"
            :installed="Boolean(install)"
            :entry-id="entry.id"
            @add="$emit('add-method', entry, $event)"
          />
          <p v-if="!entry.methods.length" class="m-0 px-4 py-5 text-[12px] text-subtle">
            该插件没有声明可独立添加的方法。
          </p>
        </section>

        <section v-else-if="activeTab === 'permissions'" class="mt-4 space-y-2">
          <div
            v-for="permission in entry.permissions"
            :key="permission.group"
            class="rounded-[7px] border p-3"
            :class="permission.highRisk
              ? 'border-warning/30 bg-warning-soft'
              : 'border-line'"
          >
            <div class="flex items-center justify-between gap-2">
              <strong class="text-[12px] text-ink">{{ permission.label }}</strong>
              <span
                v-if="permission.highRisk"
                class="rounded-[4px] bg-surface px-1.5 py-0.5 text-[11px] text-warning"
              >
                高风险
              </span>
            </div>
            <div class="mt-2 flex flex-wrap gap-1">
              <span
                v-for="value in permission.values"
                :key="value"
                class="rounded-[4px] bg-surface px-1.5 py-1 font-mono text-[11px] text-muted"
              >
                {{ value }}
              </span>
            </div>
          </div>
          <p v-if="!entry.permissions.length" class="rounded-[7px] border border-line p-4 text-[12px] text-subtle">
            该插件不需要额外权限。
          </p>
        </section>

        <section v-else-if="activeTab === 'versions'" class="mt-4 space-y-2">
          <div
            v-for="version in entry.versions"
            :key="version.version"
            class="rounded-[7px] border border-line p-3"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <strong class="font-mono text-[12px] text-ink">v{{ version.version }}</strong>
                <span
                  v-if="version.version === entry.latestVersion"
                  class="rounded-[4px] bg-primary-soft px-1.5 py-0.5 text-[11px] text-primary"
                >
                  最新
                </span>
              </div>
              <span class="text-[11px] text-subtle">{{ formatPluginDate(version.releasedAt) }}</span>
            </div>
            <p class="mb-0 mt-2 text-[12px] leading-[1.6] text-muted">
              {{ version.changelog || '本地 seed 已验证版本。' }}
            </p>
          </div>
        </section>

        <section v-else class="mt-4 space-y-4">
          <div class="rounded-[7px] border border-line p-4">
            <h3 class="m-0 text-[12px] font-650 text-ink">使用影响</h3>
            <div class="mt-3 grid grid-cols-2 gap-2">
              <div class="rounded-[6px] bg-[var(--surface-2)] p-3">
                <span class="text-[11px] text-subtle">方法数量</span>
                <strong class="mt-1 block text-[13px] text-ink">{{ entry.methods.length }}</strong>
              </div>
              <div class="rounded-[6px] bg-[var(--surface-2)] p-3">
                <span class="text-[11px] text-subtle">引用工作流</span>
                <strong class="mt-1 block text-[13px] text-ink">{{ install?.affectedWorkflows.length ?? 0 }}</strong>
              </div>
            </div>
          </div>
          <div>
            <h3 class="mb-2 text-[12px] font-650 text-ink">最近审计</h3>
            <div class="overflow-hidden rounded-[7px] border border-line">
              <div
                v-for="event in audit"
                :key="event.id"
                class="grid gap-1 border-b border-line px-3 py-2.5 last:border-b-0 sm:grid-cols-[82px_1fr_110px]"
              >
                <strong class="text-[11px] text-ink">{{ event.action }}</strong>
                <span class="text-[11px] text-muted">{{ formatAudit(event.metadata) }}</span>
                <span class="text-[11px] text-subtle">{{ formatPluginDateTime(event.at) }}</span>
              </div>
              <p v-if="loadingAudit" class="m-0 px-3 py-4 text-[12px] text-subtle">
                正在读取审计记录...
              </p>
              <p v-else-if="!audit.length" class="m-0 px-3 py-4 text-[12px] text-subtle">
                尚无安装审计事件。
              </p>
            </div>
          </div>
        </section>
      </div>

      <footer class="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-[var(--surface-2)] px-5 py-3">
        <span class="text-[11px] text-subtle">
          {{ install ? `状态更新于 ${formatPluginDate(install.updatedAt)}` : '启用后可逐方法添加到工作流' }}
        </span>
        <div class="flex flex-wrap gap-2">
          <Button
            v-if="install"
            variant="outline"
            size="sm"
            class="h-8 text-[12px]"
            @click="requestCredentials(entry)"
          >
            <KeyRound :size="13" />
            凭据
          </Button>
          <Button
            v-if="install?.enabled"
            variant="outline"
            size="sm"
            class="h-8 text-[12px]"
            @click="$emit('toggle', install.installId, false)"
          >
            <PowerOff :size="13" />
            禁用
          </Button>
          <Button
            v-else-if="install"
            variant="outline"
            size="sm"
            class="h-8 text-[12px]"
            @click="$emit('toggle', install.installId, true)"
          >
            <Power :size="13" />
            启用
          </Button>
          <Button
            v-if="install"
            variant="destructive"
            size="sm"
            class="h-8 text-[12px]"
            @click="requestUninstall(entry, install)"
          >
            <Trash2 :size="13" />
            删除
          </Button>
          <Button
            v-else
            size="sm"
            class="h-8 text-[12px]"
            @click="requestActivate(entry)"
          >
            <Power :size="13" />
            启用插件
          </Button>
        </div>
      </footer>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ai-reflow/ui'
import {
  KeyRound,
  Power,
  PowerOff,
  Plug,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-vue-next'
import type {
  PluginAudit,
  PluginEntry,
  PluginInstall,
  PluginMethod,
} from '../types'
import {
  formatPluginDate,
  formatPluginDateTime,
  latestPluginVersion,
  pluginCategory,
} from '../utils'
import PluginMethodList from './PluginMethodList.vue'

const props = defineProps<{
  open: boolean
  entry?: PluginEntry
  install?: PluginInstall
  audit: PluginAudit[]
  loadingAudit?: boolean
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  'request-activate': [entry: PluginEntry]
  'request-credentials': [entry: PluginEntry]
  toggle: [installId: string, enabled: boolean]
  uninstall: [entry: PluginEntry, install?: PluginInstall]
  'add-method': [entry: PluginEntry, method: PluginMethod]
}>()

const activeTab = ref<'overview' | 'methods' | 'permissions' | 'versions'>('methods')
const tabs = [
  { value: 'methods', label: '调试' },
  { value: 'overview', label: '概览' },
  { value: 'permissions', label: '权限' },
  { value: 'versions', label: '版本' },
] as const

const latestVersion = computed(() =>
  props.entry ? latestPluginVersion(props.entry) : undefined,
)

watch(
  () => props.open,
  (open) => {
    if (open) activeTab.value = props.entry?.methods.length ? 'methods' : 'overview'
  },
)

/**
 * 将审计 metadata 转为单行文本。
 *
 * @param metadata 审计附加字段。
 * @returns 展示文本。
 */
function formatAudit(metadata: Record<string, unknown>) {
  return Object.entries(metadata)
    .map(([key, value]) =>
      `${key}: ${Array.isArray(value) ? value.join(', ') : String(value)}`,
    )
    .join(' · ')
}

function requestCredentials(entry?: PluginEntry) {
  if (entry) emit('request-credentials', entry)
}

function requestActivate(entry?: PluginEntry) {
  if (entry) emit('request-activate', entry)
}

function requestUninstall(entry?: PluginEntry, install?: PluginInstall) {
  if (entry) emit('uninstall', entry, install)
}
</script>
