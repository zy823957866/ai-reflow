<template>
  <PageHeaderActions>
    <div v-if="auth.isAdmin" class="flex items-center gap-2">
      <Button
        variant="outline"
        class="h-8 text-[12px]"
        @click="router.push('/plugins')"
      >
        <ArrowLeft :size="13" />
        返回插件市场
      </Button>
    </div>
  </PageHeaderActions>

  <main class="flex min-h-[calc(100vh-62px)] flex-col bg-canvas">
    <section class="border-b border-line bg-canvas px-6 pb-4 pt-5 max-md:px-4">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div class="min-w-0">
          <h1 class="m-0 text-[18px] font-700 text-ink">Dify 插件市场</h1>
          <p class="mb-0 mt-1 text-[12px] leading-[1.6] text-subtle">
            导入能自动转换为 HTTP 请求或本地 JSON 处理的工具；SDK 封装、多步编排会标记为需手动适配。
          </p>
        </div>

        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <div class="control-shell flex h-9 w-[280px] max-w-full items-center gap-2 rounded-[7px] border border-line bg-surface px-2.5">
            <Search :size="14" class="shrink-0 text-subtle" />
            <Input
              v-model="keyword"
              class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] shadow-none"
              placeholder="搜索 Dify 工具插件"
              aria-label="搜索 Dify 工具插件"
              @keydown.enter="applySearch"
            />
            <Button
              v-if="keyword"
              variant="ghost"
              size="icon-sm"
              class="!h-6 !w-6"
              title="清除搜索"
              aria-label="清除搜索"
              @click="clearSearch"
            >
              <X :size="12" />
            </Button>
          </div>
          <Button variant="outline" class="h-9 text-[12px]" @click="applySearch">
            搜索
          </Button>
          <Select :model-value="sort" @update:model-value="changeSort">
            <SelectTrigger class="h-9 w-[132px] text-[12px]" aria-label="Dify 插件排序">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="install_count">安装量</SelectItem>
              <SelectItem value="updated_at">最近更新</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="icon-sm"
            class="!h-9 !w-9 text-subtle"
            :disabled="loading"
            title="刷新 Dify 市场"
            aria-label="刷新 Dify 市场"
            @click="load"
          >
            <RefreshCw :size="14" :class="loading ? 'animate-spin' : ''" />
          </Button>
        </div>
      </div>
    </section>

    <section class="min-h-0 flex-1 px-6 py-5 max-md:px-4">
      <div
        v-if="loading && !items.length"
        class="flex min-h-[360px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
      >
        <LoaderCircle :size="22" class="animate-spin text-primary" />
        正在读取 Dify 市场
      </div>

      <div
        v-else-if="errorMessage"
        class="surface flex min-h-[320px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
      >
        <AlertTriangle :size="24" class="text-warning" />
        <strong class="text-[12px] text-ink">Dify 市场加载失败</strong>
        <span class="max-w-[560px] text-center leading-[1.6]">{{ errorMessage }}</span>
        <Button variant="outline" size="sm" class="mt-1" @click="load">
          重试
        </Button>
      </div>

      <div
        v-else-if="!items.length"
        class="surface flex min-h-[320px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
      >
        <SearchX :size="24" />
        <strong class="text-[12px] text-ink">没有匹配的工具插件</strong>
        <span>尝试更换关键词，或切换搜索与排序条件。</span>
      </div>

      <div
        v-else
        class="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] items-stretch gap-4 max-xl:grid-cols-[repeat(auto-fill,minmax(290px,1fr))] max-sm:grid-cols-1"
      >
        <article
          v-for="item in items"
          :key="item.pluginId"
          class="group flex h-full min-h-[228px] cursor-pointer flex-col overflow-hidden rounded-[8px] border border-line bg-surface transition-colors hover:border-primary/35 focus-visible:border-primary focus-visible:outline-none"
          role="button"
          tabindex="0"
          :aria-label="`预览 ${item.name}`"
          @click="openPreview(item)"
          @keydown.enter="openPreview(item)"
          @keydown.space.prevent="openPreview(item)"
        >
          <div class="flex items-start gap-3 p-4 pb-3">
            <span class="flex h-12 w-12 shrink-0 items-center justify-center rounded-[8px] bg-primary-soft text-primary">
              <Plug :size="22" />
            </span>
            <div class="min-w-0 flex-1">
              <div class="flex min-w-0 items-center gap-2">
                <h2 class="m-0 truncate text-[15px] font-700 text-ink">{{ item.name }}</h2>
                <span class="shrink-0 rounded-[4px] bg-[var(--surface-3)] px-1.5 py-0.5 font-mono text-[10px] text-subtle">
                  v{{ item.version || '—' }}
                </span>
              </div>
              <p class="mb-0 mt-1 truncate text-[11px] text-subtle">
                {{ item.publisher }}
              </p>
            </div>
          </div>

          <div class="flex flex-1 flex-col px-4 pb-3">
            <p class="mb-0 line-clamp-2 min-h-[38px] text-[12px] leading-[1.6] text-muted">
              {{ item.brief || 'Dify 工具插件' }}
            </p>
            <div class="mt-3 flex flex-wrap items-center gap-1.5">
              <span
                v-for="tag in item.tags.slice(0, 4)"
                :key="tag"
                class="rounded-[4px] bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] text-subtle"
              >
                {{ tag }}
              </span>
            </div>
          </div>

          <div class="flex items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-[10px] text-subtle">
            <div class="flex min-w-0 items-center gap-3">
              <span class="flex items-center gap-1">
                <Download :size="11" />
                {{ formatInstallCount(item.installCount) }}
              </span>
              <span v-if="item.updatedAt" class="flex items-center gap-1">
                <CalendarDays :size="11" />
                {{ formatDate(item.updatedAt) }}
              </span>
            </div>
            <span class="flex shrink-0 items-center gap-1 text-primary">
              解析预览
              <ArrowUpRight :size="12" />
            </span>
          </div>
        </article>
      </div>
    </section>

    <footer
      v-if="items.length || page > 1"
      class="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-canvas px-6 py-3 max-md:px-4"
    >
      <span class="text-[11px] text-subtle">
        共 {{ total }} 个 Dify 工具插件 · 第 {{ page }} / {{ totalPages }} 页
      </span>
      <div class="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          class="h-8 text-[12px]"
          :disabled="page <= 1 || loading"
          @click="goPage(-1)"
        >
          <ChevronLeft :size="13" />
          上一页
        </Button>
        <Button
          variant="outline"
          size="sm"
          class="h-8 text-[12px]"
          :disabled="page >= totalPages || loading"
          @click="goPage(1)"
        >
          下一页
          <ChevronRight :size="13" />
        </Button>
      </div>
    </footer>
  </main>

  <Dialog :open="previewOpen" @update:open="setPreviewOpen">
    <DialogContent
      class="left-auto right-0 top-0 flex h-full max-h-none w-[min(780px,100vw)] translate-0 flex-col gap-0 overflow-hidden rounded-none border-y-0 border-r-0 p-0"
      :show-close="false"
    >
      <header class="flex min-h-[72px] items-center justify-between gap-4 border-b border-line px-5">
        <div class="flex min-w-0 items-center gap-3">
          <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-primary-soft text-primary">
            <Plug :size="19" />
          </span>
          <div class="min-w-0">
            <DialogTitle class="truncate text-[17px] font-700 text-ink">
              {{ activeItem?.name || 'Dify 插件预览' }}
            </DialogTitle>
            <DialogDescription class="mt-1 block truncate text-[12px] text-subtle">
              {{ activeItem?.publisher }} · {{ activeItem?.version ? `v${activeItem.version}` : '最新版本' }}
            </DialogDescription>
          </div>
        </div>
        <DialogClose as-child>
          <Button variant="ghost" size="icon" title="关闭预览" aria-label="关闭预览">
            <X :size="16" />
          </Button>
        </DialogClose>
      </header>

      <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <div
          v-if="previewLoading"
          class="flex min-h-[300px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
        >
          <LoaderCircle :size="22" class="animate-spin text-primary" />
          正在下载并解析插件包
        </div>

        <div
          v-else-if="previewError"
          class="flex min-h-[300px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
        >
          <AlertTriangle :size="24" class="text-warning" />
          <strong class="text-[12px] text-ink">插件解析失败</strong>
          <span class="max-w-[560px] text-center leading-[1.6]">{{ previewError }}</span>
          <Button variant="outline" size="sm" class="mt-1" @click="reloadPreview">
            重试
          </Button>
        </div>

        <template v-else-if="preview">
          <p class="mb-0 text-[12px] leading-[1.7] text-muted">
            {{ preview.description || activeItem?.brief || 'Dify 工具插件' }}
          </p>

          <div class="mt-3 flex flex-wrap items-center gap-1.5">
            <span class="inline-flex items-center gap-1 rounded-[5px] bg-success-soft px-2 py-1 text-[11px] font-600 text-success">
              <CheckCircle2 :size="11" />
              {{ readyCount }} 个可直接导入
            </span>
            <span
              v-if="manualCount"
              class="inline-flex items-center gap-1 rounded-[5px] bg-warning-soft px-2 py-1 text-[11px] text-warning"
            >
              <AlertTriangle :size="11" />
              {{ manualCount }} 个需手动适配
            </span>
            <span class="rounded-[5px] bg-[var(--surface-3)] px-2 py-1 font-mono text-[11px] text-subtle">
              {{ preview.pluginId }}
            </span>
          </div>

          <div
            v-if="preview.warnings.length"
            class="mt-3 rounded-[7px] border border-warning/30 bg-warning-soft px-3 py-2.5"
          >
            <p class="mb-0 text-[11px] font-600 text-warning">转换提示</p>
            <ul class="mb-0 mt-1.5 list-disc space-y-1 pl-4 text-[11px] leading-[1.6] text-muted">
              <li v-for="warning in preview.warnings" :key="warning">{{ warning }}</li>
            </ul>
          </div>

          <section class="mt-5">
            <div class="flex items-center justify-between gap-2">
              <h3 class="m-0 text-[13px] font-650 text-ink">工具方法</h3>
              <span class="text-[11px] text-subtle">已选 {{ selectedMethodIds.size }} 个</span>
            </div>
            <div class="mt-2 overflow-hidden rounded-[7px] border border-line">
              <div
                v-for="tool in preview.tools"
                :key="tool.id"
                class="flex gap-3 border-b border-line px-3 py-3 last:border-b-0"
                :class="tool.status === 'ready' ? 'cursor-pointer hover:bg-[var(--surface-2)]' : 'bg-[var(--surface-2)]'"
                @click="toggleTool(tool)"
              >
                <span class="pt-0.5" @click.stop>
                  <Checkbox
                    :model-value="selectedMethodIds.has(tool.id)"
                    :disabled="tool.status !== 'ready'"
                    :aria-label="`选择 ${tool.title}`"
                    @update:model-value="setToolSelected(tool.id, Boolean($event))"
                  />
                </span>
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <strong class="text-[12px] text-ink">{{ tool.title }}</strong>
                    <span class="font-mono text-[10px] text-subtle">{{ tool.id }}</span>
                    <span
                      class="rounded-[4px] px-1.5 py-0.5 text-[10px]"
                      :class="tool.status === 'ready'
                        ? 'bg-success-soft text-success'
                        : 'bg-warning-soft text-warning'"
                    >
                      {{ tool.status === 'ready' ? '可导入' : '需手动适配' }}
                    </span>
                  </div>
                  <p class="mb-0 mt-1 text-[11px] leading-[1.6] text-muted">
                    {{ tool.description || '该工具没有提供说明。' }}
                  </p>
                  <p
                    v-if="tool.reason"
                    class="mb-0 mt-1 text-[11px] leading-[1.6] text-warning"
                  >
                    {{ tool.reason }}
                  </p>
                  <p class="mb-0 mt-1 text-[10px] text-subtle">
                    {{ parameterCount(tool.inputSchema) }} 个参数 · {{ networkLabel(tool) }}
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section class="mt-5 grid gap-4 md:grid-cols-2">
            <div>
              <h3 class="m-0 flex items-center gap-1.5 text-[13px] font-650 text-ink">
                <KeyRound :size="14" class="text-subtle" />
                凭据
              </h3>
              <div class="mt-2 space-y-2">
                <div
                  v-for="credential in preview.credentials"
                  :key="credential.key"
                  class="rounded-[7px] border border-line p-3"
                >
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <strong class="text-[12px] text-ink">
                      {{ credential.label }}
                      <span v-if="credential.required" class="text-danger">*</span>
                    </strong>
                    <span
                      class="rounded-[4px] px-1.5 py-0.5 text-[10px]"
                      :class="requiredCredentialKeys.has(credential.key)
                        ? 'bg-warning-soft text-warning'
                        : 'bg-[var(--surface-3)] text-subtle'"
                    >
                      {{ requiredCredentialKeys.has(credential.key)
                        ? credential.required
                          ? '必填'
                          : '选填'
                        : readyCount === 0
                          ? '不会导入'
                          : '未使用' }}
                    </span>
                  </div>
                  <p class="mb-0 mt-1 font-mono text-[10px] text-subtle">{{ credential.key }}</p>
                  <template v-if="requiredCredentialKeys.has(credential.key)">
                    <div class="mt-2">
                      <PluginCredentialField
                        :model-value="credentialValues[credential.key] ?? ''"
                        :field="credential"
                        :input-id="`dify-credential-${credential.key}`"
                        @update:model-value="setCredentialValue(credential.key, $event)"
                      />
                    </div>
                    <p
                      v-if="credential.help"
                      class="mb-0 mt-1.5 text-[10px] leading-[1.5] text-muted"
                    >
                      {{ credential.help }}
                    </p>
                    <p class="mb-0 mt-1.5 text-[10px] leading-[1.5] text-subtle">
                      {{ credential.required
                        ? '必填配置，提交后加密保存到数据库。'
                        : '选填配置，填写后与插件凭据一起加密保存。' }}
                    </p>
                  </template>
                  <p
                    v-else
                    class="mb-0 mt-2 rounded-[5px] bg-[var(--surface-2)] px-2 py-1.5 text-[11px] text-subtle"
                  >
                    {{ readyCount === 0
                      ? '该插件没有可直接导入的工具，因此凭据不会写入。'
                      : '当前所选工具未使用' }}
                  </p>
                </div>
                <p v-if="!preview.credentials.length" class="mb-0 text-[11px] text-subtle">
                  该插件不需要额外凭据。
                </p>
              </div>
            </div>

            <div>
              <h3 class="m-0 flex items-center gap-1.5 text-[13px] font-650 text-ink">
                <Globe2 :size="14" class="text-subtle" />
                网络权限
              </h3>
              <div class="mt-2 flex flex-wrap gap-1.5 rounded-[7px] border border-line p-3">
                <span
                  v-for="host in preview.network"
                  :key="host"
                  class="rounded-[4px] bg-[var(--surface-2)] px-2 py-1 font-mono text-[10px] text-muted"
                >
                  {{ host }}
                </span>
                <span v-if="!preview.network.length" class="text-[11px] text-subtle">
                  未识别到固定域名。
                </span>
              </div>
            </div>
          </section>
        </template>
      </div>

      <footer class="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-[var(--surface-2)] px-5 py-3">
        <div class="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <Button
            v-if="preview?.snapshot"
            variant="ghost"
            size="sm"
            class="h-8 text-[12px]"
            @click="copySnapshot"
          >
            <Copy :size="13" />
            复制解析结果 JSON
          </Button>
          <span
            v-if="importHint"
            class="text-[11px] leading-[1.5] text-warning"
          >
            {{ importHint }}
          </span>
        </div>
        <div class="flex items-center gap-2">
          <Button variant="ghost" size="sm" class="h-8 text-[12px]" @click="setPreviewOpen(false)">
            取消
          </Button>
          <Button
            size="sm"
            class="h-8 text-[12px]"
            :disabled="!canImport || importing"
            :title="importTitle"
            @click="importSelected"
          >
            <LoaderCircle v-if="importing" :size="13" class="animate-spin" />
            <Download v-else :size="13" />
            {{ importLabel }}
          </Button>
        </div>
      </footer>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  Button,
  Checkbox,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ai-reflow/ui'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Globe2,
  KeyRound,
  LoaderCircle,
  Plug,
  RefreshCw,
  Search,
  SearchX,
  X,
} from 'lucide-vue-next'
import PageHeaderActions from '@/components/PageHeaderActions.vue'
import { notifyError, notifySuccess } from '@/shared/toast'
import { useAuthStore } from '@/stores'
import PluginCredentialField from '../components/PluginCredentialField.vue'
import {
  importDifyPlugin,
  listDifyMarketPlugins,
  previewDifyPlugin,
} from '../api'
import type {
  DifyMarketItem,
  DifyPluginPreview,
  DifyToolPreview,
} from '../types'

type DifySort = 'install_count' | 'updated_at'

const PAGE_SIZE = 12
const router = useRouter()
const auth = useAuthStore()

const keyword = ref('')
const appliedQuery = ref('')
const sort = ref<DifySort>('install_count')
const page = ref(1)
const total = ref(0)
const items = ref<DifyMarketItem[]>([])
const loading = ref(false)
const errorMessage = ref('')
let loadRequestId = 0

const previewOpen = ref(false)
const previewLoading = ref(false)
const previewError = ref('')
const preview = ref<DifyPluginPreview>()
const activeItem = ref<DifyMarketItem>()
const selectedMethodIds = ref<Set<string>>(new Set())
const importing = ref(false)
const credentialValues = reactive<Record<string, string>>({})

const totalPages = computed(() =>
  Math.max(1, Math.ceil(total.value / PAGE_SIZE)),
)
const readyCount = computed(() =>
  preview.value?.tools.filter((tool) => tool.status === 'ready').length ?? 0,
)
const manualCount = computed(() =>
  preview.value?.tools.filter((tool) => tool.status === 'needs_manual').length ?? 0,
)
const requiredCredentialKeys = computed(() => {
  const keys = new Set<string>()
  for (const tool of preview.value?.tools ?? []) {
    if (tool.status !== 'ready' || !selectedMethodIds.value.has(tool.id)) continue
    for (const key of tool.credentialKeys) keys.add(key)
  }
  return keys
})
const missingCredentialKeys = computed(() =>
  (preview.value?.credentials ?? [])
    .filter((credential) =>
      credential.required
      && requiredCredentialKeys.value.has(credential.key)
      && !credentialValues[credential.key]?.trim(),
    )
    .map((credential) => credential.label || credential.key),
)
const canImport = computed(() =>
  Boolean(
    preview.value
    && selectedMethodIds.value.size
    && !missingCredentialKeys.value.length,
  ),
)
const importHint = computed(() => {
  if (!preview.value) return ''
  if (!readyCount.value) return '该插件的工具都需要手动适配，暂不能直接导入。'
  if (!selectedMethodIds.value.size) return '请至少选择一个可导入的工具。'
  if (missingCredentialKeys.value.length) {
    return `请填写凭据：${missingCredentialKeys.value.join('、')}`
  }
  return ''
})
const importLabel = computed(() => {
  if (importing.value) return '导入中'
  if (!preview.value) return '导入工具'
  if (!readyCount.value) return '没有可导入工具'
  if (!selectedMethodIds.value.size) return '请选择工具'
  if (missingCredentialKeys.value.length) return '请填写凭据'
  return '导入并启用'
})
const importTitle = computed(() => {
  if (!preview.value) return ''
  if (!readyCount.value) return '该插件没有可直接转换的 HTTP 工具'
  if (!selectedMethodIds.value.size) return '请至少选择一个可导入的工具'
  if (missingCredentialKeys.value.length) {
    return `请填写当前所选工具需要的凭据：${missingCredentialKeys.value.join('、')}`
  }
  return `导入并启用 ${selectedMethodIds.value.size} 个工具`
})

onMounted(load)

async function load() {
  const requestId = ++loadRequestId
  loading.value = true
  errorMessage.value = ''
  try {
    const result = await listDifyMarketPlugins({
      q: appliedQuery.value || undefined,
      page: page.value,
      pageSize: PAGE_SIZE,
      sort: sort.value,
    })
    if (requestId !== loadRequestId) return
    items.value = result.items
    total.value = result.total
  } catch (cause) {
    if (requestId !== loadRequestId) return
    items.value = []
    total.value = 0
    errorMessage.value = errorText(cause, '无法读取 Dify 市场。')
  } finally {
    if (requestId === loadRequestId) loading.value = false
  }
}

function applySearch() {
  appliedQuery.value = keyword.value.trim()
  page.value = 1
  void load()
}

function clearSearch() {
  keyword.value = ''
  applySearch()
}

function changeSort(value: unknown) {
  if (value !== 'install_count' && value !== 'updated_at') return
  sort.value = value
  page.value = 1
  void load()
}

function goPage(delta: number) {
  const next = Math.min(totalPages.value, Math.max(1, page.value + delta))
  if (next === page.value) return
  page.value = next
  void load()
}

async function openPreview(item: DifyMarketItem) {
  activeItem.value = item
  preview.value = undefined
  previewError.value = ''
  selectedMethodIds.value = new Set()
  clearCredentialInputs()
  previewOpen.value = true
  await fetchPreview()
}

async function fetchPreview() {
  const item = activeItem.value
  if (!item) return
  previewLoading.value = true
  previewError.value = ''
  preview.value = undefined
  clearCredentialInputs()
  try {
    const result = await previewDifyPlugin({
      pluginId: item.pluginId,
      version: item.version || undefined,
    })
    preview.value = result
    for (const credential of result.credentials) {
      if (credential.default !== undefined) {
        credentialValues[credential.key] = credential.default
      }
    }
    selectedMethodIds.value = new Set(
      result.tools
        .filter((tool) => tool.status === 'ready')
        .map((tool) => tool.id),
    )
  } catch (cause) {
    previewError.value = errorText(cause, '无法解析该 Dify 插件。')
  } finally {
    previewLoading.value = false
  }
}

function reloadPreview() {
  void fetchPreview()
}

function setPreviewOpen(open: boolean) {
  previewOpen.value = open
  if (!open) {
    preview.value = undefined
    activeItem.value = undefined
    previewError.value = ''
    selectedMethodIds.value = new Set()
    clearCredentialInputs()
  }
}

function toggleTool(tool: DifyToolPreview) {
  if (tool.status !== 'ready') return
  setToolSelected(tool.id, !selectedMethodIds.value.has(tool.id))
}

function setToolSelected(methodId: string, selected: boolean) {
  const next = new Set(selectedMethodIds.value)
  if (selected) next.add(methodId)
  else next.delete(methodId)
  selectedMethodIds.value = next
}

async function importSelected() {
  const current = preview.value
  if (!current || importing.value || !selectedMethodIds.value.size) return
  if (missingCredentialKeys.value.length) {
    notifyError({
      title: '凭据未填写',
      description: `请填写当前所选工具需要的凭据：${missingCredentialKeys.value.join('、')}。`,
    })
    return
  }
  const credentialsPayload = (current.credentials ?? [])
    .filter((credential) => requiredCredentialKeys.value.has(credential.key))
    .filter((credential) =>
      credential.required || Boolean(credentialValues[credential.key]?.trim()),
    )
    .map((credential) => ({
      key: credential.key,
      value: credentialValues[credential.key]!.trim(),
      authType: 'api-key' as const,
    }))
  importing.value = true
  try {
    const result = await importDifyPlugin({
      pluginId: current.pluginId,
      version: current.version,
      methodIds: [...selectedMethodIds.value],
      activate: true,
      credentials: credentialsPayload,
    })
    setPreviewOpen(false)
    if (result.activation?.status === 'blocked') {
      notifyError({
        title: '插件已导入，但未启用',
        description: result.activation.blockers.join('；') || '安装计划被阻断。',
      })
    } else {
      notifySuccess('Dify 插件已导入并启用', result.entry.name)
    }
    await router.push({
      path: '/plugins',
      query: { entry: result.entry.id },
    })
  } catch (cause) {
    notifyError({
      title: '导入失败',
      description: errorText(cause, '无法导入该 Dify 插件。'),
    })
  } finally {
    importing.value = false
  }
}

function setCredentialValue(key: string, value: string | number) {
  credentialValues[key] = String(value)
}

function clearCredentialInputs() {
  for (const key of Object.keys(credentialValues)) delete credentialValues[key]
}

async function copySnapshot() {
  const snapshot = preview.value?.snapshot
  if (!snapshot) return
  try {
    await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2))
    notifySuccess('已复制解析结果', '可粘贴到“导入插件”的 JSON 快照里继续修改。')
  } catch {
    notifyError({
      title: '复制失败',
      description: '浏览器没有授予剪贴板权限。',
    })
  }
}

function parameterCount(schema: Record<string, unknown>) {
  const properties = schema.properties
  return properties && typeof properties === 'object'
    ? Object.keys(properties).length
    : 0
}

function networkLabel(tool: DifyToolPreview) {
  if (tool.status !== 'ready') return '不生成执行方法'
  if (tool.protocol === 'transform') return '本地转换'
  if (tool.protocol === 'daemon') return '渠道运行时'
  return 'HTTP 直连'
}

function formatInstallCount(value: number) {
  if (value >= 10_000) return `${(value / 10_000).toFixed(1)} 万次安装`
  return `${value.toLocaleString('zh-CN')} 次安装`
}

function formatDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
}

function errorText(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback
}
</script>
