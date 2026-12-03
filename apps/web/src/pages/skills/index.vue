<template>
  <PageHeaderActions>
    <div class="flex items-center gap-2">
      <template v-if="!importMode">
        <Button
          variant="outline"
          size="icon-sm"
          title="刷新技能目录"
          aria-label="刷新技能目录"
          :disabled="loading || loadingInstalls"
          @click="refreshAll"
        >
          <RefreshCw :size="13" :class="(loading || loadingInstalls) ? 'animate-spin' : ''" />
        </Button>
        <Button @click="startImport">
          <Download :size="14" />
          导入技能
        </Button>
      </template>
      <Button v-else variant="outline" @click="closeImport">
        <ArrowLeft :size="13" />
        返回技能市场
      </Button>
    </div>
  </PageHeaderActions>

  <main class="flex min-h-[calc(100vh-62px)] flex-col bg-canvas">
    <SkillImportView
      v-if="importMode"
      @installed="refreshAll"
    />

    <template v-else>
    <section class="border-b border-line px-6 pt-4 max-md:px-4">
      <div class="flex items-center gap-1" role="tablist" aria-label="技能视图">
        <Button
          variant="unstyled"
          v-for="tab in tabs"
          :key="tab.value"
          type="button"
          class="relative flex h-9 items-center gap-1.5 px-3 text-[13px] font-600 transition-colors"
          :class="view === tab.value ? 'text-ink' : 'text-subtle hover:text-ink'"
          role="tab"
          :aria-selected="view === tab.value"
          @click="view = tab.value"
        >
          <component :is="tab.icon" :size="14" />
          {{ tab.label }}
          <span class="text-[10px] font-500 text-subtle">
            {{ tab.value === 'discover' ? total : installs.length }}
          </span>
          <span
            v-if="view === tab.value"
            class="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-primary"
          />
        </Button>
      </div>
    </section>

    <template v-if="view === 'discover'">
      <section class="sticky top-0 z-10 border-b border-line bg-canvas/95 px-6 pb-3 pt-3 backdrop-blur max-md:px-4">
        <div class="flex flex-col gap-2 md:flex-row md:items-center">
          <div class="grid grid-cols-2 gap-2 md:flex md:items-center">
            <Select v-model="filters.type">
              <SelectTrigger class="h-9 w-full text-[12px] md:w-[142px]" aria-label="技能分类">
                <SelectValue placeholder="全部分类" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem
                  v-for="option in skillTypeOptions"
                  :key="option.value"
                  :value="option.value"
                >
                  {{ option.label }}
                </SelectItem>
              </SelectContent>
            </Select>

            <Select v-model="filters.source">
              <SelectTrigger class="h-9 w-full text-[12px] md:w-[190px]" aria-label="技能来源">
                <SelectValue placeholder="全部来源" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem
                  v-for="option in sourceOptions"
                  :key="option.value"
                  :value="option.value"
                >
                  {{ option.label }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div class="control-shell flex h-9 min-w-0 flex-1 items-center gap-2 rounded-[7px] border border-line bg-surface px-2.5 md:ml-auto md:max-w-[380px]">
            <Search :size="14" class="shrink-0 text-subtle" />
            <Input
              v-model="filters.search"
              class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] shadow-none"
              placeholder="搜索技能名称、说明或来源"
              aria-label="搜索技能"
            />
            <Button
              v-if="filters.search"
              variant="ghost"
              size="icon-sm"
              class="!h-6 !w-6"
              title="清除搜索"
              @click="filters.search = ''"
            >
              <X :size="12" />
            </Button>
          </div>
        </div>
      </section>

      <section class="min-h-0 flex-1 px-6 py-5 max-md:px-4">
        <div
          v-if="loading && !entries.length"
          class="flex min-h-[360px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
        >
          <LoaderCircle :size="22" class="animate-spin text-primary" />
          正在读取技能目录
        </div>

        <div
          v-else-if="!visibleEntries.length"
          class="surface flex min-h-[320px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
        >
          <SearchX :size="23" />
          <strong class="text-[12px] text-ink">没有匹配技能</strong>
          <span>调整分类、来源或搜索关键词后重试。</span>
          <Button variant="outline" size="sm" class="mt-2" @click="clearFilters">
            清除筛选
          </Button>
        </div>

        <div
          v-else
          class="grid grid-cols-1 items-stretch gap-3 md:grid-cols-2 xl:grid-cols-3"
        >
          <SkillMarketCard
            v-for="entry in visibleEntries"
            :key="entry.id"
            :entry="entry"
            @detail="openDetail"
            @delete="requestDeleteEntry"
          />
        </div>

        <div v-if="totalPages > 1" class="mt-5 flex items-center justify-center gap-2">
          <Button variant="outline" size="sm" :disabled="page <= 1" @click="goPage(page - 1)">
            上一页
          </Button>
          <span class="text-[12px] text-subtle">{{ page }} / {{ totalPages }}</span>
          <Button variant="outline" size="sm" :disabled="page >= totalPages" @click="goPage(page + 1)">
            下一页
          </Button>
        </div>
      </section>
    </template>

    <section v-else class="min-h-0 flex-1 px-6 py-5 max-md:px-4">
      <div
        v-if="loadingInstalls && !installs.length"
        class="flex min-h-[320px] items-center justify-center gap-2 text-[12px] text-subtle"
      >
        <LoaderCircle :size="18" class="animate-spin" />
        正在读取已安装技能
      </div>
      <div
        v-else-if="!installs.length"
        class="surface flex min-h-[320px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
      >
        <PackageOpen :size="24" />
        <strong class="text-[12px] text-ink">还没有安装技能</strong>
        <span>去发现页选择技能，查看详情后安装到当前空间。</span>
        <Button class="mt-2" size="sm" @click="view = 'discover'">
          去发现
        </Button>
      </div>
      <div v-else class="flex flex-col gap-3">
        <SkillRunnerPanel :installs="installs" @refresh="refreshAll" />
        <div class="flex flex-col gap-2">
          <article
            v-for="install in installs"
            :key="install.installId"
            class="surface flex flex-wrap items-center gap-3 px-4 py-3"
          >
          <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-[7px] bg-primary-soft text-primary">
            <Sparkles :size="17" />
          </span>
          <div class="min-w-[180px] flex-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <strong class="text-[13px] text-ink">{{ install.name }}</strong>
              <span
                class="rounded-[4px] px-1.5 py-0.5 text-[10px]"
                :class="skillAuditTone(install.audit.status)"
              >
                {{ skillAuditLabel(install.audit.status) }}
              </span>
              <span
                v-if="!install.enabled"
                class="rounded-[4px] bg-[var(--surface-3)] px-1.5 py-0.5 text-[10px] text-subtle"
              >
                已停用
              </span>
              <span
                v-if="isLocalSkillSource(install.source)"
                class="rounded-[4px] bg-info-soft px-1.5 py-0.5 text-[10px] text-info"
              >
                本地
              </span>
              <span
                v-if="install.runtime?.bins.length"
                class="rounded-[4px] px-1.5 py-0.5 text-[10px]"
                :class="installRuntimeTone(install)"
                :title="installRuntimeReason(install)"
              >
                {{ installRuntimeLabel(install) }}
              </span>
            </div>
            <div class="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-subtle">
              <span class="font-mono">{{ install.skillId }}</span>
              <span>{{ skillSourceLabel(install.source) }}</span>
              <span>v{{ install.version }}</span>
              <span>{{ install.mountCount }} 个挂载</span>
              <span class="font-mono">{{ install.contentHash.slice(0, 10) }}</span>
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              :title="install.enabled ? '停用' : '启用'"
              @click="toggleInstall(install)"
            >
              <Pause v-if="install.enabled" :size="13" />
              <Play v-else :size="13" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              title="查看 SKILL.md"
              @click="openInstalledFile(install)"
            >
              <FileText :size="13" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              :title="installRuntimeAvailable(install)
                ? '挂载到 Agent'
                : installRuntimeReason(install)"
              :disabled="!installRuntimeAvailable(install)"
              @click="openMount(install)"
            >
              <Link2 :size="13" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              title="检查更新"
              :disabled="isLocalSkillSource(install.source)"
              @click="checkUpdate(install)"
            >
              <RefreshCw :size="13" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              title="删除技能"
              @click="requestRemoveInstall(install)"
            >
              <Trash2 :size="13" />
            </Button>
          </div>
          </article>
        </div>
      </div>
    </section>
    </template>
  </main>

  <SkillDetailDrawer
    :open="Boolean(detailEntry) || detailLoading"
    :entry="detailEntry"
    :loading="detailLoading"
    @close="closeDetail"
    @installed="refreshAll"
    @open-related="openRelated"
  />

  <Teleport to="body">
    <div
      v-if="updateDialog"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      @click.self="updateDialog = undefined"
    >
      <section class="w-[min(560px,100%)] rounded-[9px] border border-line bg-surface p-5 shadow-2xl">
        <h2 class="m-0 text-[16px] font-700">检查更新</h2>
        <p class="mb-0 mt-1 text-[12px] text-subtle">
          {{ updateDialog.install.name }} · {{ updateDialog.check.currentVersion }} →
          {{ updateDialog.check.latestVersion }}
        </p>
        <div v-if="updateDialog.check.changed" class="mt-4 flex flex-col gap-3 text-[12px]">
          <div>
            <strong class="text-ink">新增文件</strong>
            <p class="mb-0 mt-1 break-all font-mono text-[11px] text-muted">
              {{ updateDialog.check.changes.addedFiles.join(', ') || '无' }}
            </p>
          </div>
          <div>
            <strong class="text-ink">删除文件</strong>
            <p class="mb-0 mt-1 break-all font-mono text-[11px] text-muted">
              {{ updateDialog.check.changes.removedFiles.join(', ') || '无' }}
            </p>
          </div>
          <div>
            <strong class="text-ink">新增审计风险</strong>
            <p class="mb-0 mt-1 text-[11px] leading-[1.5] text-muted">
              {{ updateDialog.check.changes.addedFindings.map((item) => item.message).join('；') || '无新增风险' }}
            </p>
          </div>
        </div>
        <p v-else class="mb-0 mt-4 rounded-[5px] bg-success-soft px-3 py-2 text-[12px] text-success">
          当前已是最新内容。
        </p>
        <div class="mt-5 flex justify-end gap-2">
          <Button variant="ghost" class="h-8 text-[12px]" @click="updateDialog = undefined">
            关闭
          </Button>
          <Button
            v-if="updateDialog.check.changed"
            class="h-8 text-[12px]"
            :disabled="upgrading"
            @click="applyUpgrade"
          >
            <LoaderCircle v-if="upgrading" :size="13" class="animate-spin" />
            <RefreshCw v-else :size="13" />
            升级
          </Button>
        </div>
      </section>
    </div>

    <div
      v-if="mountDialog"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      @click.self="mountDialog = undefined"
    >
      <section class="w-[min(460px,100%)] rounded-[9px] border border-line bg-surface p-5 shadow-2xl">
        <h2 class="m-0 text-[16px] font-700">挂载 {{ mountDialog.name }}</h2>
        <p class="mb-0 mt-1 text-[12px] text-subtle">选择一个 Agent，最多挂载 5 个技能。</p>
        <div class="mt-4 flex max-h-[320px] flex-col gap-1.5 overflow-y-auto">
          <Button
            variant="unstyled"
            v-for="agent in agents"
            :key="agent.id"
            type="button"
            class="flex items-center gap-2 rounded-[6px] border border-line px-3 py-2 text-left text-[12px] hover:border-primary/40"
            @click="mountToAgent(agent.id)"
          >
            <Bot :size="14" class="text-primary" />
            <span class="min-w-0 flex-1 truncate">{{ agent.name }}</span>
            <Link2 :size="13" class="text-subtle" />
          </Button>
          <p v-if="!agents.length" class="mb-0 text-[12px] text-subtle">暂无可用 Agent。</p>
        </div>
        <div class="mt-4 flex justify-end">
          <Button variant="ghost" class="h-8 text-[12px]" @click="mountDialog = undefined">
            关闭
          </Button>
        </div>
      </section>
    </div>

    <div
      v-if="filePreview"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      @click.self="filePreview = undefined"
    >
      <section class="flex max-h-[82vh] w-[min(760px,100%)] flex-col rounded-[9px] border border-line bg-surface shadow-2xl">
        <header class="flex items-center justify-between border-b border-line px-4 py-3">
          <strong class="truncate font-mono text-[12px]">{{ filePreview.path }}</strong>
          <Button variant="ghost" size="icon-sm" title="关闭" @click="filePreview = undefined">
            <X :size="14" />
          </Button>
        </header>
        <pre class="m-0 min-h-0 flex-1 overflow-auto whitespace-pre-wrap p-4 font-mono text-[11px] leading-[1.6] text-ink">{{ filePreview.content }}</pre>
      </section>
    </div>
  </Teleport>

  <ConfirmDeleteDialog
    :open="Boolean(deleteDialog)"
    title="删除技能"
    :description="deleteDescription"
    :pending="deleting"
    :error="deleteError"
    confirm-text="删除技能"
    pending-text="删除中"
    @update:open="(open) => { if (!open) closeDeleteDialog() }"
    @confirm="confirmRemoveInstall"
  >
    <p class="m-0">
      {{ deleteDescription }}
    </p>
    <p
      v-if="deleteDialog?.mountCount"
      class="mb-0 mt-2 rounded-[5px] bg-warning-soft px-2.5 py-2 text-[11px] leading-[1.55] text-warning"
    >
      该技能仍挂载在 {{ deleteDialog.mountCount }} 个 Agent 上，请先解除挂载后再删除。
    </p>
  </ConfirmDeleteDialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  ArrowLeft,
  Bot,
  Download,
  FileText,
  LayoutGrid,
  Link2,
  LoaderCircle,
  PackageOpen,
  Pause,
  Play,
  RefreshCw,
  Search,
  SearchX,
  Sparkles,
  Trash2,
  X,
} from 'lucide-vue-next'
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ai-reflow/ui'
import PageHeaderActions from '@/components/PageHeaderActions.vue'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import { notifyError, notifySuccess } from '@/shared/toast'
import {
  checkSkillUpdate,
  createSkillUpgradePlan,
  deleteCatalogSkill,
  getSkillDetail,
  getSkillInstallFile,
  listAgents,
  mountSkill,
  upgradeSkill,
} from './api'
import type {
  SkillEntry,
  SkillInstall,
  SkillUpdateCheckDto,
} from './types'
import SkillDetailDrawer from './components/SkillDetailDrawer.vue'
import SkillImportView from './components/SkillImportView.vue'
import SkillMarketCard from './components/SkillMarketCard.vue'
import SkillRunnerPanel from './components/SkillRunnerPanel.vue'
import { useSkillMarket } from './composables/useSkillMarket'
import {
  skillRuntimeAvailability,
  skillRuntimeTone,
} from './runtime'
import {
  isLocalSkillSource,
  skillAuditLabel,
  skillAuditTone,
  skillSourceLabel,
  skillTypeOptions,
} from './utils'

const {
  view,
  entries,
  installs,
  loading,
  loadingInstalls,
  filters,
  page,
  total,
  totalPages,
  sourceOptions,
  visibleEntries,
  detailEntry,
  detailLoading,
  refreshAll,
  clearFilters,
  openDetail,
  closeDetail,
  toggleInstall,
  removeInstall,
  goPage,
} = useSkillMarket()

const importMode = ref(false)
const agents = ref<Array<{ id: string; name: string }>>([])
const updateDialog = ref<{
  install: SkillInstall
  check: SkillUpdateCheckDto
}>()
const mountDialog = ref<SkillInstall>()
const filePreview = ref<{ path: string; content: string }>()
const upgrading = ref(false)
interface DeleteTarget {
  installId: string
  skillId: string
  name: string
  source: string
  mountCount: number
  installed: boolean
  action: 'uninstall' | 'dismiss'
}

const deleteDialog = ref<DeleteTarget>()
const deleting = ref(false)
const deleteError = ref('')

const deleteDescription = computed(() => {
  const target = deleteDialog.value
  if (!target) return ''
  if (isLocalSkillSource(target.source)) {
    return `删除「${target.name}」后，本地技能也会从当前空间消失。`
  }
  if (target.action === 'dismiss') {
    return target.installed
      ? `从当前空间删除「${target.name}」的安装记录，并从你的技能目录移除。`
      : `从你的技能目录移除「${target.name}」。`
  }
  return `从当前空间删除「${target.name}」的安装记录。`
})

const tabs = [
  { value: 'discover' as const, label: '发现', icon: LayoutGrid },
  { value: 'installed' as const, label: '已安装', icon: Sparkles },
]

function startImport() {
  closeDetail()
  importMode.value = true
}

function closeImport() {
  importMode.value = false
  void refreshAll()
}

function requestRemoveInstall(install: SkillInstall) {
  deleteError.value = ''
  deleteDialog.value = {
    installId: install.installId,
    skillId: install.skillId,
    name: install.name,
    source: install.source,
    mountCount: install.mountCount,
    installed: true,
    action: 'uninstall',
  }
}

/**
 * 从发现页删除技能目录条目。
 *
 * @param entry 目录条目。
 */
function requestDeleteEntry(entry: SkillEntry) {
  const install = installs.value.find(
    (item) => item.installId === entry.installed?.installId,
  )
  deleteError.value = ''
  deleteDialog.value = {
    installId: entry.installed?.installId ?? '',
    skillId: entry.id,
    name: entry.name,
    source: entry.source,
    mountCount: install?.mountCount ?? 0,
    installed: Boolean(entry.installed),
    action: 'dismiss',
  }
}

function closeDeleteDialog() {
  if (deleting.value) return
  deleteDialog.value = undefined
  deleteError.value = ''
}

async function confirmRemoveInstall() {
  const target = deleteDialog.value
  if (!target) return
  deleting.value = true
  deleteError.value = ''
  try {
    if (target.action === 'dismiss') {
      await deleteCatalogSkill(target.skillId)
      deleteDialog.value = undefined
      notifySuccess('技能已删除')
      await refreshAll()
      return
    }
    const result = await removeInstall({ installId: target.installId })
    if (!result.ok) {
      deleteError.value = result.error
      return
    }
    deleteDialog.value = undefined
  } catch (cause) {
    deleteError.value = cause instanceof Error
      ? cause.message
      : '删除失败，请稍后重试。'
  } finally {
    deleting.value = false
  }
}

/**
 * 打开同仓库技能详情。
 *
 * @param id 技能 ID。
 */
async function openRelated(id: string) {
  const entry = entries.value.find((item) => item.id === id)
  if (entry) {
    await openDetail(entry)
    return
  }
  detailEntry.value = await getSkillDetail(id)
}

/**
 * 检查上游更新并展示差异。
 *
 * @param install 安装记录。
 */
async function checkUpdate(install: SkillInstall) {
  try {
    const check = await checkSkillUpdate(install.installId)
    updateDialog.value = { install, check }
  } catch (cause) {
    notifyError({
      title: '检查更新失败',
      description: cause instanceof Error ? cause.message : '请稍后重试。',
    })
  }
}

/**
 * 创建升级计划并执行升级。
 */
async function applyUpgrade() {
  const current = updateDialog.value
  if (!current) return
  upgrading.value = true
  try {
    const plan = await createSkillUpgradePlan(
      current.install.installId,
      current.check.previewId,
    )
    if (!plan.canInstall) throw new Error(plan.blockers.join('；'))
    let confirmationReason: string | undefined
    if (current.check.audit.status === 'fail') {
      const reason = window.prompt('升级包含高风险审计项，请输入确认原因：')
      if (!reason?.trim()) return
      confirmationReason = reason.trim()
    }
    await upgradeSkill(current.install.installId, {
      planId: plan.planId,
      idempotencyKey: `upgrade:${plan.planId}`,
      highRiskConfirmed: current.check.audit.status === 'fail',
      confirmationReason,
    })
    updateDialog.value = undefined
    notifySuccess('技能已升级')
    await refreshAll()
  } catch (cause) {
    notifyError({
      title: '升级技能失败',
      description: cause instanceof Error ? cause.message : '请稍后重试。',
    })
  } finally {
    upgrading.value = false
  }
}

/**
 * 打开挂载 Agent 选择器。
 *
 * @param install 安装记录。
 */
async function openMount(install: SkillInstall) {
  mountDialog.value = install
  if (!agents.value.length) {
    try {
      agents.value = (await listAgents()).map((agent) => ({
        id: agent.id,
        name: agent.name,
      }))
    } catch {
      agents.value = []
    }
  }
}

/**
 * 把技能挂载到 Agent。
 *
 * @param agentId Agent ID。
 */
async function mountToAgent(agentId: string) {
  const install = mountDialog.value
  if (!install) return
  const availability = skillRuntimeAvailability(install)
  if (!availability.available) {
    notifyError({
      title: '技能当前不可挂载',
      description: availability.reason,
    })
    return
  }
  try {
    await mountSkill(install.installId, agentId)
    mountDialog.value = undefined
    notifySuccess('技能已挂载')
    await refreshAll()
  } catch (cause) {
    notifyError({
      title: '挂载失败',
      description: cause instanceof Error ? cause.message : '请稍后重试。',
    })
  }
}

function installRuntimeAvailable(install: SkillInstall) {
  return skillRuntimeAvailability(install).available
}

function installRuntimeLabel(install: SkillInstall) {
  return skillRuntimeAvailability(install).label
}

function installRuntimeReason(install: SkillInstall) {
  return skillRuntimeAvailability(install).reason
}

function installRuntimeTone(install: SkillInstall) {
  return skillRuntimeTone(skillRuntimeAvailability(install).status)
}

/**
 * 读取已安装技能的 SKILL.md。
 *
 * @param install 安装记录。
 */
async function openInstalledFile(install: SkillInstall) {
  try {
    filePreview.value = await getSkillInstallFile(install.installId)
  } catch (cause) {
    notifyError({
      title: '读取技能文件失败',
      description: cause instanceof Error ? cause.message : '请稍后重试。',
    })
  }
}
</script>
