<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex justify-end bg-black/30"
      @click.self="$emit('close')"
    >
      <aside
        class="flex h-full w-[min(720px,100vw)] flex-col border-l border-line bg-surface shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-label="技能详情"
      >
        <header class="flex min-h-[68px] items-center justify-between gap-4 border-b border-line px-5">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <h2 class="m-0 truncate text-[17px] font-700">
                {{ entry?.name ?? '技能详情' }}
              </h2>
              <span
                v-if="entry?.official"
                class="inline-flex items-center gap-1 rounded-[4px] bg-primary-soft px-1.5 py-0.5 text-[10px] text-primary"
              >
                <BadgeCheck :size="10" />
                官方
              </span>
            </div>
            <p class="mb-0 mt-1 truncate font-mono text-[11px] text-subtle">
              {{ entry?.id ?? '正在读取' }}
            </p>
          </div>
          <Button variant="ghost" size="icon" title="关闭" @click="$emit('close')">
            <X :size="16" />
          </Button>
        </header>

        <div v-if="loading" class="flex flex-1 items-center justify-center gap-2 text-[12px] text-subtle">
          <LoaderCircle :size="16" class="animate-spin" />
          正在读取技能快照
        </div>

        <div v-else-if="entry" class="min-h-0 flex-1 overflow-y-auto">
          <section class="border-b border-line px-5 py-4">
            <div class="flex flex-wrap items-center gap-2">
              <span class="inline-flex items-center gap-1 rounded-[4px] bg-primary-soft px-2 py-1 text-[11px] text-primary">
                {{ typeMeta.label }}
              </span>
              <span
                class="rounded-[4px] px-2 py-1 text-[11px]"
                :class="skillAuditTone(entry.audit.status)"
              >
                {{ skillAuditLabel(entry.audit.status) }}
              </span>
              <span class="rounded-[4px] bg-[var(--surface-3)] px-2 py-1 font-mono text-[11px] text-subtle">
                v{{ entry.version }}
              </span>
              <span class="inline-flex items-center gap-1 text-[11px] text-subtle">
                <Download :size="11" />
                {{ compactNumber(entry.installCount) }} 次安装
              </span>
              <span v-if="entry.repoStars" class="inline-flex items-center gap-1 text-[11px] text-subtle">
                <Star :size="11" />
                {{ compactNumber(entry.repoStars) }}
              </span>
            </div>
            <p class="mb-0 mt-3 text-[13px] leading-[1.75] text-muted">
              {{ entry.summary }}
            </p>
          </section>

          <section class="border-b border-line px-5 py-4">
            <h3 class="m-0 text-[12px] font-650 uppercase tracking-[0.02em] text-subtle">
              来源信息
            </h3>
            <dl class="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 text-[12px] max-sm:grid-cols-1">
              <div>
                <dt class="text-subtle">仓库</dt>
                <dd class="m-0 mt-0.5 truncate font-mono text-ink">{{ skillSourceLabel(entry.source) }}</dd>
              </div>
              <div>
                <dt class="text-subtle">首次收录</dt>
                <dd class="m-0 mt-0.5 text-ink">{{ formatDate(entry.firstSeenAt) }}</dd>
              </div>
              <div>
                <dt class="text-subtle">内容哈希</dt>
                <dd class="m-0 mt-0.5 truncate font-mono text-ink">
                  {{ entry.contentHash?.slice(0, 16) || '—' }}
                </dd>
              </div>
            </dl>
            <a
              v-if="entry.sourceUrl && !isLocalSkillSource(entry.source)"
              :href="entry.sourceUrl"
              target="_blank"
              rel="noreferrer"
              class="mt-3 inline-flex items-center gap-1 text-[12px] text-primary hover:underline"
            >
              打开来源仓库
              <ArrowUpRight :size="12" />
            </a>
          </section>

          <section class="border-b border-line px-5 py-4">
            <div class="flex items-center justify-between gap-3">
              <h3 class="m-0 text-[12px] font-650 uppercase tracking-[0.02em] text-subtle">
                安全审计
              </h3>
              <span class="text-[11px] text-subtle">
                {{ entry.audit.auditedAt ? formatDate(entry.audit.auditedAt) : '尚未审计' }}
              </span>
            </div>
            <p class="mb-0 mt-2 text-[12px] leading-[1.6] text-muted">
              {{ entry.audit.summary || '暂无审计说明' }}
            </p>
            <ul v-if="entry.audit.findings.length" class="m-0 mt-3 flex list-none flex-col gap-1.5 p-0">
              <li
                v-for="finding in entry.audit.findings"
                :key="finding.code + finding.message"
                class="flex items-start gap-2 rounded-[5px] bg-[var(--surface-2)] px-2.5 py-2 text-[11px] leading-[1.5] text-muted"
              >
                <ShieldAlert :size="13" class="mt-0.5 shrink-0" :class="finding.level === 'fail' ? 'text-danger' : 'text-warning'" />
                <span class="min-w-0">{{ finding.message }}</span>
              </li>
            </ul>
          </section>

          <section class="border-b border-line px-5 py-4">
            <div class="flex items-center justify-between gap-2">
              <h3 class="m-0 text-[12px] font-650 uppercase tracking-[0.02em] text-subtle">
                SKILL.md
              </h3>
              <span class="text-[11px] text-subtle">{{ entry.files.length }} 个文件</span>
            </div>
            <pre class="mt-3 max-h-[260px] overflow-auto whitespace-pre-wrap rounded-[6px] border border-line bg-[var(--surface-2)] p-3 font-mono text-[11px] leading-[1.6] text-ink">{{ entry.readme || '未找到正文' }}</pre>
          </section>

          <section class="border-b border-line px-5 py-4">
            <h3 class="m-0 text-[12px] font-650 uppercase tracking-[0.02em] text-subtle">
              文件树
            </h3>
            <div class="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 max-md:grid-cols-1">
              <ul class="m-0 max-h-[240px] list-none overflow-auto p-0">
                <li v-for="file in entry.files" :key="file.path">
                  <button
                    type="button"
                    class="flex h-7 w-full items-center gap-1.5 rounded-[4px] px-2 text-left font-mono text-[11px] transition-colors"
                    :class="selectedFile?.path === file.path ? 'bg-primary-soft text-primary' : 'text-muted hover:bg-[var(--surface-2)]'"
                    @click="selectedFile = file"
                  >
                    <FileText :size="11" class="shrink-0" />
                    <span class="truncate">{{ file.path }}</span>
                    <span class="ml-auto shrink-0 text-[10px] text-subtle">
                      {{ formatBytes(file.size) }}
                    </span>
                  </button>
                </li>
              </ul>
              <pre class="max-h-[240px] overflow-auto whitespace-pre-wrap rounded-[6px] border border-line bg-[var(--surface-2)] p-3 font-mono text-[11px] leading-[1.55] text-ink">{{ selectedFile?.text || (selectedFile?.binary ? '二进制文件不可预览' : '选择文件查看内容') }}</pre>
            </div>
          </section>

          <section class="border-b border-line px-5 py-4">
            <h3 class="m-0 text-[12px] font-650 uppercase tracking-[0.02em] text-subtle">
              版本历史
            </h3>
            <ul class="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
              <li
                v-for="version in entry.versions"
                :key="version.contentHash"
                class="flex items-center justify-between gap-3 rounded-[5px] border border-line px-2.5 py-2 text-[11px]"
              >
                <span class="font-mono text-ink">v{{ version.version }}</span>
                <span class="truncate font-mono text-subtle">{{ version.commit.slice(0, 10) }}</span>
                <span class="shrink-0 text-subtle">{{ formatDate(version.createdAt) }}</span>
              </li>
            </ul>
          </section>

          <section v-if="entry.related.length" class="px-5 py-4">
            <h3 class="m-0 text-[12px] font-650 uppercase tracking-[0.02em] text-subtle">
              同仓库技能
            </h3>
            <div class="mt-2 flex flex-col gap-1.5">
              <button
                v-for="related in entry.related"
                :key="related.id"
                type="button"
                class="rounded-[5px] border border-line px-2.5 py-2 text-left hover:border-primary/30"
                @click="$emit('open-related', related.id)"
              >
                <span class="block text-[12px] font-600 text-ink">{{ related.name }}</span>
                <span class="mt-0.5 block truncate text-[11px] text-subtle">{{ related.summary }}</span>
              </button>
            </div>
          </section>
        </div>

        <footer
          v-if="entry"
          class="border-t border-line bg-[var(--surface-2)] px-5 py-3"
        >
          <section
            v-if="pendingPlan"
            class="mb-3 rounded-[7px] border border-line bg-surface p-3"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <strong class="text-[12px] text-ink">安装计划</strong>
              <span class="text-[11px] text-subtle">
                v{{ pendingPlan.skills[0]?.version }} · {{ pendingPlan.skills[0]?.contentHash.slice(0, 12) }}
              </span>
            </div>
            <p class="mb-0 mt-1.5 text-[11px] leading-[1.5] text-muted">
              {{ pendingPlan.skills[0]?.auditSummary || '暂无审计说明' }}
            </p>
            <p
              v-if="pendingPlan.blockers.length"
              class="mb-0 mt-1.5 text-[11px] leading-[1.5] text-danger"
            >
              {{ pendingPlan.blockers.join('；') }}
            </p>
            <div
              v-if="planNeedsRiskConfirmation"
              class="mt-2 rounded-[5px] border border-warning/30 bg-warning-soft p-2.5"
            >
              <label class="flex items-start gap-2 text-[11px] leading-[1.5] text-muted">
                <input
                  v-model="highRiskConfirmed"
                  type="checkbox"
                  class="mt-0.5 accent-[var(--warning)]"
                />
                <span>我已知晓高风险审计项，并愿意继续安装。</span>
              </label>
              <Input
                v-model="confirmationReason"
                class="mt-2 h-8 text-[11px]"
                placeholder="填写安装原因（必填，将写入审计日志）"
              />
            </div>
            <p v-if="installationError" class="mb-0 mt-2 text-[11px] text-danger">
              {{ installationError }}
            </p>
          </section>

          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-[11px] text-subtle">
              {{ entry.installed ? `已安装 v${entry.installed.version}` : '确认内容与审计后再安装' }}
            </span>
            <div class="flex flex-wrap items-center gap-2">
              <template v-if="entry.installed">
                <Select v-model="mountAgentId">
                  <SelectTrigger class="h-8 w-[190px] max-w-[60vw] text-[12px]">
                    <SelectValue placeholder="选择 Agent 挂载" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem
                      v-for="agent in agents"
                      :key="agent.id"
                      :value="agent.id"
                    >
                      {{ agent.name }}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  class="h-8 text-[12px]"
                  :disabled="!mountAgentId || mounting"
                  @click="mountEntry"
                >
                  <LoaderCircle v-if="mounting" :size="13" class="animate-spin" />
                  <Link2 v-else :size="13" />
                  挂载
                </Button>
                <span
                  class="inline-flex h-8 items-center gap-1 rounded-[6px] bg-success-soft px-3 text-[12px] text-success"
                >
                  <Check :size="13" />
                  已安装
                </span>
              </template>
              <template v-else>
                <Button
                  v-if="pendingPlan"
                  variant="ghost"
                  class="h-8 text-[12px]"
                  :disabled="installing"
                  @click="cancelInstall"
                >
                  取消
                </Button>
                <Button
                  class="h-8 text-[12px]"
                  :disabled="installing || Boolean(pendingPlan && (
                    !pendingPlan.canInstall
                    || (planNeedsRiskConfirmation && (!highRiskConfirmed || !confirmationReason.trim()))
                  ))"
                  @click="pendingPlan ? confirmInstall() : prepareInstall()"
                >
                  <LoaderCircle v-if="installing" :size="13" class="animate-spin" />
                  <Download v-else :size="13" />
                  {{ installing ? '安装中' : pendingPlan ? '确认安装' : '安装到我的空间' }}
                </Button>
              </template>
            </div>
          </div>
        </footer>
      </aside>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  BadgeCheck,
  Check,
  Download,
  LoaderCircle,
  Star,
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
import {
  ArrowUpRight,
  FileText,
  Link2,
  ShieldAlert,
} from 'lucide-vue-next'
import { notifyError, notifySuccess } from '@/shared/toast'
import {
  createSkillInstallPlan,
  installSkills,
  listAgents,
  mountSkill,
  previewSkillImport,
} from '../api'
import type { SkillInstallPlanDto } from '../api'
import type { SkillDetail, SkillFileDto, SkillInstall } from '../types'
import {
  compactNumber,
  isLocalSkillSource,
  skillAuditLabel,
  skillAuditTone,
  skillSourceLabel,
  skillTypeMeta,
} from '../utils'

const props = defineProps<{
  open: boolean
  entry?: SkillDetail
  loading?: boolean
  previewId?: string
}>()

const emit = defineEmits<{
  close: []
  installed: [installs?: SkillInstall[]]
  'open-related': [id: string]
}>()

const installing = ref(false)
const mounting = ref(false)
const mountAgentId = ref('')
const agents = ref<Array<{ id: string; name: string }>>([])
const selectedFile = ref<SkillFileDto>()
const pendingPlan = ref<SkillInstallPlanDto>()
const highRiskConfirmed = ref(false)
const confirmationReason = ref('')
const installationError = ref('')

const typeMeta = computed(() => skillTypeMeta(props.entry?.type ?? 'prompt'))
const planNeedsRiskConfirmation = computed(() =>
  pendingPlan.value?.skills.some((skill) => skill.auditStatus === 'fail') ?? false,
)

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    selectedFile.value = props.entry?.files[0]
    mountAgentId.value = ''
    resetPlan()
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
  },
)

watch(
  () => props.entry,
  (entry) => {
    selectedFile.value = entry?.files[0]
    resetPlan()
  },
)

/**
 * 通过仓库预览重新验证内容后生成安装计划。
 */
async function prepareInstall() {
  const entry = props.entry
  if (!entry) return
  installing.value = true
  installationError.value = ''
  try {
    const previewId = props.previewId ?? await resolvePreviewId(entry)
    const plan = await createSkillInstallPlan({
      previewId,
      skillIds: [entry.id],
    })
    pendingPlan.value = plan
    highRiskConfirmed.value = false
    confirmationReason.value = ''
  } catch (cause) {
    installationError.value =
      cause instanceof Error ? cause.message : '安装计划创建失败。'
  } finally {
    installing.value = false
  }
}

/**
 * 确认一次性计划并安装当前技能。
 */
async function confirmInstall() {
  const entry = props.entry
  const plan = pendingPlan.value
  if (!entry || !plan || !plan.canInstall) return
  installing.value = true
  installationError.value = ''
  try {
    const installs = await installSkills({
      planId: plan.planId,
      idempotencyKey: `detail:${plan.planId}`,
      highRiskConfirmed: planNeedsRiskConfirmation.value
        ? highRiskConfirmed.value
        : false,
      confirmationReason: planNeedsRiskConfirmation.value
        ? confirmationReason.value.trim()
        : undefined,
    })
    notifySuccess('技能已安装', entry.name)
    emit('installed', installs)
    emit('close')
  } catch (cause) {
    installationError.value =
      cause instanceof Error ? cause.message : '请稍后重试。'
  } finally {
    installing.value = false
  }
}

async function resolvePreviewId(entry: SkillDetail) {
  const preview = await previewSkillImport({
    sourceUrl: entry.sourceUrl ?? `https://github.com/${entry.source}`,
  })
  if (!preview.skills.some((skill) => skill.skillId === entry.id)) {
    throw new Error('上游仓库中已找不到该技能。')
  }
  return preview.previewId
}

function cancelInstall() {
  resetPlan()
}

function resetPlan() {
  pendingPlan.value = undefined
  highRiskConfirmed.value = false
  confirmationReason.value = ''
  installationError.value = ''
}

/**
 * 将技能挂载到选中的 Agent。
 */
async function mountEntry() {
  const entry = props.entry
  if (!entry?.installed || !mountAgentId.value) return
  mounting.value = true
  try {
    await mountSkill(entry.installed.installId, mountAgentId.value)
    notifySuccess('技能已挂载到 Agent')
    emit('installed')
  } catch (cause) {
    notifyError({
      title: '挂载技能失败',
      description: cause instanceof Error ? cause.message : '请稍后重试。',
    })
  } finally {
    mounting.value = false
  }
}

function formatDate(value?: string) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value))
}

function formatBytes(value: number) {
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / 1024 / 1024).toFixed(1)} MB`
}
</script>
