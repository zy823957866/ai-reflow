<template>
  <section class="border-b border-line pb-4">
    <header class="flex flex-wrap items-start gap-3">
      <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-[7px] bg-info-soft text-info">
        <Laptop :size="17" />
      </span>
      <div class="min-w-[220px] flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <strong class="text-[13px] text-ink">本机运行器</strong>
          <span
            class="rounded-[4px] px-1.5 py-0.5 text-[10px]"
            :class="runnerTone"
          >
            {{ runnerLabel }}
          </span>
        </div>
        <p class="mb-0 mt-1 text-[11px] leading-[1.55] text-subtle">
          只执行技能包声明且由你显式授权的本机二进制，不提供通用 Shell。
        </p>
      </div>
      <Button
        variant="outline"
        size="icon-sm"
        title="刷新本机运行器"
        aria-label="刷新本机运行器"
        :disabled="loading"
        @click="loadRunner"
      >
        <RefreshCw :size="13" :class="loading ? 'animate-spin' : ''" />
      </Button>
    </header>

    <div
      v-if="loading && !runner"
      class="mt-3 flex h-16 items-center justify-center gap-2 text-[12px] text-subtle"
    >
      <LoaderCircle :size="14" class="animate-spin" />
      正在读取本机运行器
    </div>

    <template v-else-if="activeRunner">
      <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px]">
        <span class="text-muted">{{ activeRunner.name }}</span>
        <span class="font-mono text-[11px] text-subtle">
          {{ activeRunner.capabilities.os }} / {{ activeRunner.capabilities.arch }}
        </span>
        <span v-if="activeRunner.lastSeenAt" class="text-[11px] text-subtle">
          最近心跳 {{ formatTime(activeRunner.lastSeenAt) }}
        </span>
        <span class="text-[11px] text-subtle">
          {{ activeRunner.capabilities.bins.length }} 个本机二进制
        </span>
      </div>

      <div class="mt-2 flex flex-wrap gap-1">
        <span
          v-for="bin in activeRunner.capabilities.bins"
          :key="bin"
          class="rounded-[4px] bg-[var(--surface-3)] px-1.5 py-0.5 font-mono text-[10px] text-muted"
        >
          {{ bin }}
        </span>
        <span
          v-if="!activeRunner.capabilities.bins.length"
          class="text-[11px] text-subtle"
        >
          尚未发现技能声明的二进制
        </span>
      </div>

      <div
        v-if="!activeRunner.online"
        class="mt-3 rounded-[6px] border border-warning/30 bg-warning-soft px-3 py-2.5 text-[11px] leading-[1.6] text-warning"
      >
        <div class="flex items-start gap-1.5">
          <TriangleAlert :size="13" class="mt-0.5 shrink-0" />
          <span class="min-w-0 flex-1">
            Runner 已配对但当前不在线。请在项目根目录启动：
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            class="!h-6 !w-6 shrink-0 text-warning"
            title="复制启动命令"
            @click="copyText(startCommand, '已复制启动命令')"
          >
            <Copy :size="12" />
          </Button>
        </div>
        <pre class="mb-0 mt-1.5 overflow-x-auto whitespace-pre-wrap break-all rounded-[5px] bg-surface/70 p-2 font-mono text-[10px] leading-[1.55]">{{ startCommand }}</pre>
      </div>

      <div class="mt-3 flex justify-end">
        <Button
          variant="outline"
          size="sm"
          class="gap-1.5 border-danger/30 text-[12px] text-danger hover:bg-danger-soft"
          :disabled="revoking"
          @click="revokeRunner"
        >
          <LoaderCircle v-if="revoking" :size="13" class="animate-spin" />
          <Unplug v-else :size="13" />
          撤销本机运行器
        </Button>
      </div>
    </template>

    <template v-else>
      <div class="mt-3 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          class="gap-1.5 text-[12px]"
          :disabled="pairingLoading"
          @click="createPairingCode"
        >
          <LoaderCircle v-if="pairingLoading" :size="13" class="animate-spin" />
          <KeyRound v-else :size="13" />
          {{ pairingLoading ? '生成中' : '生成配对码' }}
        </Button>
        <span class="text-[11px] text-subtle">
          配对后，Runner 才能领取已授权的本机任务。
        </span>
      </div>

      <div
        v-if="pairingCode"
        class="mt-3 rounded-[7px] border border-line bg-[var(--surface-2)] px-3 py-3"
      >
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-[11px] text-subtle">一次性配对码</span>
          <code class="rounded-[4px] bg-surface px-2 py-1 text-[12px] font-600 tracking-[0.08em] text-ink">
            {{ pairingCode.code }}
          </code>
          <Button
            variant="ghost"
            size="icon-sm"
            class="!h-6 !w-6"
            title="复制配对码"
            @click="copyText(pairingCode.code, '已复制配对码')"
          >
            <Copy :size="12" />
          </Button>
          <span class="ml-auto text-[10px] text-subtle">
            {{ formatTime(pairingCode.expiresAt) }} 前有效
          </span>
        </div>
        <div class="mt-2 flex items-start gap-2">
          <pre class="mb-0 min-w-0 flex-1 overflow-x-auto whitespace-pre-wrap break-all rounded-[5px] bg-surface p-2.5 font-mono text-[10px] leading-[1.55] text-muted">{{ pairCommand }}</pre>
          <Button
            variant="outline"
            size="icon-sm"
            class="shrink-0"
            title="复制配对命令"
            @click="copyText(pairCommand, '已复制配对命令')"
          >
            <Copy :size="13" />
          </Button>
        </div>
      </div>
    </template>

    <div v-if="runtimeInstalls.length" class="mt-4">
      <div class="mb-1.5 flex items-center justify-between gap-2">
        <strong class="text-[12px] text-ink">本机执行依赖</strong>
        <span class="text-[10px] text-subtle">
          授权范围仅限技能声明的二进制
        </span>
      </div>
      <div class="divide-y divide-line border-y border-line">
        <div
          v-for="install in runtimeInstalls"
          :key="install.installId"
          class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 py-2.5"
        >
          <div class="min-w-[180px] flex-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <strong class="text-[12px] text-ink">{{ install.name }}</strong>
              <span
                class="rounded-[4px] px-1.5 py-0.5 text-[10px]"
                :class="runtimeTone(install)"
              >
                {{ runtimeLabel(install) }}
              </span>
            </div>
            <div class="mt-1 flex flex-wrap items-center gap-1">
              <span
                v-for="bin in install.runtime?.bins ?? []"
                :key="bin"
                class="rounded-[4px] bg-[var(--surface-3)] px-1.5 py-0.5 font-mono text-[10px] text-muted"
              >
                {{ bin }}
              </span>
              <span
                v-if="runtimeReason(install)"
                class="w-full text-[10px] leading-[1.5] text-subtle"
              >
                {{ runtimeReason(install) }}
              </span>
            </div>
          </div>

          <Button
            v-if="canInstallRuntime(install)"
            variant="outline"
            size="sm"
            class="h-7 gap-1 text-[11px]"
            :disabled="installingId === install.installId"
            @click="installRuntime(install)"
          >
            <LoaderCircle
              v-if="installingId === install.installId"
              :size="12"
              class="animate-spin"
            />
            <Download v-else :size="12" />
            {{ installingId === install.installId ? '正在安装' : '安装依赖' }}
          </Button>
          <Button
            v-else-if="needsGrant(install)"
            variant="outline"
            size="sm"
            class="h-7 gap-1 border-primary/30 text-[11px] text-primary"
            :disabled="grantingId === install.installId"
            @click="authorizeRuntime(install)"
          >
            <LoaderCircle
              v-if="grantingId === install.installId"
              :size="12"
              class="animate-spin"
            />
            <ShieldCheck v-else :size="12" />
            确认授权
          </Button>
          <span
            v-else-if="runtimeStatus(install) === 'ready'"
            class="flex items-center gap-1 text-[11px] text-success"
          >
            <CheckCircle2 :size="12" />
            已可执行
          </span>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { Button } from '@ai-reflow/ui'
import {
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Laptop,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
  Unplug,
} from 'lucide-vue-next'
import { notifyError, notifyInfo, notifySuccess } from '@/shared/toast'
import { resolveRuntimeApiOrigin } from '@/utils/publicEndpoint'
import {
  createLocalRunnerPairingCode,
  getLocalRunnerCurrent,
  grantSkillRuntime,
  installSkillRuntime,
  revokeLocalRunner,
} from '../api'
import type {
  LocalRunnerPairingCodeDto,
  LocalRunnerSummaryDto,
  SkillInstallDto,
} from '../api'
import {
  skillRuntimeAvailability,
  skillRuntimeTone,
  type SkillRuntimeViewStatus,
} from '../runtime'

const props = defineProps<{
  installs: SkillInstallDto[]
}>()

const emit = defineEmits<{
  refresh: []
}>()

const runner = ref<LocalRunnerSummaryDto>()
const pairingCode = ref<LocalRunnerPairingCodeDto>()
const loading = ref(false)
const pairingLoading = ref(false)
const revoking = ref(false)
const grantingId = ref('')
const installingId = ref('')
const apiOrigin = resolveRuntimeApiOrigin()
let refreshTimer: ReturnType<typeof setTimeout> | undefined

const activeRunner = computed(() =>
  runner.value?.status === 'active' ? runner.value : undefined,
)
const runnerLabel = computed(() => {
  if (!activeRunner.value) return '未配对'
  return activeRunner.value.online ? '在线' : '离线'
})
const runnerTone = computed(() => {
  if (!activeRunner.value) return 'bg-[var(--surface-3)] text-subtle'
  return activeRunner.value.online
    ? 'bg-success-soft text-success'
    : 'bg-warning-soft text-warning'
})
const startCommand = 'pnpm --filter @ai-reflow/local-runner start'
const pairCommand = computed(() =>
  pairingCode.value
    ? 'pnpm --filter @ai-reflow/local-runner pair -- '
      + `--code ${pairingCode.value.code} --api-url ${apiOrigin}`
    : '',
)
const runtimeInstalls = computed(() =>
  props.installs.filter((install) => Boolean(install.runtime?.bins.length)),
)

onMounted(loadRunner)
onUnmounted(() => {
  if (refreshTimer) clearTimeout(refreshTimer)
})

/**
 * 读取当前用户唯一的 Runner。
 */
async function loadRunner() {
  loading.value = true
  try {
    runner.value = await getLocalRunnerCurrent()
  } catch (cause) {
    notifyError({
      title: '本机运行器读取失败',
      description: errorText(cause),
    })
  } finally {
    loading.value = false
  }
}

/**
 * 创建并展示一次性配对码。
 */
async function createPairingCode() {
  pairingLoading.value = true
  try {
    pairingCode.value = await createLocalRunnerPairingCode()
  } catch (cause) {
    notifyError({
      title: '生成配对码失败',
      description: errorText(cause),
    })
  } finally {
    pairingLoading.value = false
  }
}

/**
 * 撤销 Runner；二次确认后同时撤销全部技能执行授权。
 */
async function revokeRunner() {
  if (!activeRunner.value) return
  if (!window.confirm(
    '撤销后 Runner 会立即下线，所有本机执行授权也会失效。是否继续？',
  )) return
  revoking.value = true
  try {
    await revokeLocalRunner()
    runner.value = undefined
    pairingCode.value = undefined
    notifySuccess('本机运行器已撤销')
    emit('refresh')
  } catch (cause) {
    notifyError({
      title: '撤销本机运行器失败',
      description: errorText(cause),
    })
  } finally {
    revoking.value = false
  }
}

/**
 * 为技能的声明依赖创建 Runner 安装任务。
 *
 * @param install 技能安装记录。
 */
async function installRuntime(install: SkillInstallDto) {
  installingId.value = install.installId
  try {
    await installSkillRuntime(install.installId)
    notifyInfo(
      '依赖安装已排队',
      `Runner 将安装 ${install.runtime?.installs[0]?.package ?? '技能依赖'}，完成后会自动刷新状态。`,
    )
    scheduleRefresh()
  } catch (cause) {
    notifyError({
      title: '依赖安装任务创建失败',
      description: errorText(cause),
    })
  } finally {
    installingId.value = ''
  }
}

/**
 * 对技能声明的二进制进行显式授权。
 *
 * @param install 技能安装记录。
 */
async function authorizeRuntime(install: SkillInstallDto) {
  const bins = install.runtime?.bins ?? []
  if (!bins.length) return
  const confirmed = window.confirm(
    `确认授权「${install.name}」在已配对 Runner 上执行以下二进制？\n\n`
    + `${bins.join('\n')}\n\n`
    + '授权后，技能可在本机启动这些进程。请只授权来源可信的技能。',
  )
  if (!confirmed) return
  grantingId.value = install.installId
  try {
    await grantSkillRuntime(install.installId, bins)
    notifySuccess('本机执行已授权')
    emit('refresh')
  } catch (cause) {
    notifyError({
      title: '本机执行授权失败',
      description: errorText(cause),
    })
  } finally {
    grantingId.value = ''
  }
}

function runtimeStatus(install: SkillInstallDto): SkillRuntimeViewStatus {
  return skillRuntimeAvailability(install).status
}

function runtimeLabel(install: SkillInstallDto) {
  return skillRuntimeAvailability(install).label
}

function runtimeReason(install: SkillInstallDto) {
  return skillRuntimeAvailability(install).reason
}

function runtimeTone(install: SkillInstallDto) {
  return skillRuntimeTone(runtimeStatus(install))
}

function canInstallRuntime(install: SkillInstallDto) {
  return runtimeStatus(install) === 'missing_bin'
    && Boolean(install.runtime?.installs.length)
}

function needsGrant(install: SkillInstallDto) {
  return runtimeStatus(install) === 'grant_required'
}

/**
 * 延迟刷新，给 Runner 留出领取和执行安装任务的时间。
 */
function scheduleRefresh() {
  if (refreshTimer) clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => {
    refreshTimer = undefined
    emit('refresh')
  }, 3_000)
}

/**
 * 复制文本并提示结果。
 *
 * @param value 待复制文本。
 * @param message 成功提示。
 */
async function copyText(value: string, message: string) {
  try {
    await navigator.clipboard.writeText(value)
    notifySuccess(message)
  } catch {
    notifyError({
      title: '复制失败',
      description: '浏览器未授予剪贴板权限。',
    })
  }
}

function formatTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : '请稍后重试。'
}
</script>
