<template>
  <section class="flex h-full min-h-0 flex-col bg-canvas px-5 py-5 max-md:px-3 max-md:py-3">
    <div class="flex min-h-[58px] shrink-0 items-center justify-between gap-4 border border-line rounded-t-8px bg-surface px-4 max-md:flex-col max-md:items-stretch max-md:py-3">
      <div class="min-w-0">
        <div class="flex items-center gap-2">
          <ScrollText :size="17" class="shrink-0 text-primary" />
          <h2 class="m-0 truncate text-[15px] font-700 text-ink">运行日志</h2>
        </div>
        <p class="mb-0 mt-1 truncate text-[12px] text-subtle">
          {{ workflowName || '当前工作流' }} · 仅展示当前工作流产生的运行记录
        </p>
      </div>
      <div class="flex shrink-0 items-center gap-2 max-md:justify-between">
        <Select v-model="statusFilter">
          <SelectTrigger class="h-[34px] w-[132px] px-2.5 text-[12px]" aria-label="按状态筛选">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部状态</SelectItem>
            <SelectItem value="running">运行中</SelectItem>
            <SelectItem value="succeeded">成功</SelectItem>
            <SelectItem value="failed">失败</SelectItem>
            <SelectItem value="cancelled">已取消</SelectItem>
            <SelectItem value="queued">排队中</SelectItem>
            <SelectItem value="pending">待执行</SelectItem>
            <SelectItem value="waiting">等待中</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" class="h-[34px] px-2.5 text-[12px]" :disabled="loading" @click="refresh">
          <RefreshCw :size="14" :class="loading ? 'animate-spin' : ''" />
          刷新
        </Button>
      </div>
    </div>

    <div v-if="loadError" class="flex items-start justify-between gap-3 border border-t-0 border-line bg-danger-soft px-4 py-2.5 text-danger">
      <div class="min-w-0">
        <strong class="text-[12px]">日志加载失败</strong>
        <p class="mb-0 mt-1 text-[12px] leading-[1.5] text-[#9c4045]">{{ loadError }}</p>
      </div>
      <Button variant="outline" size="xs" class="h-7 shrink-0 text-[12px]" @click="refresh">重试</Button>
    </div>

    <div class="flex min-h-0 flex-1 flex-col overflow-hidden border border-t-0 border-line rounded-b-8px bg-surface">
      <div class="min-h-0 flex-1 overflow-auto">
        <Table class="min-w-[980px]">
          <TableHeader>
            <TableRow class="bg-surface-2 hover:bg-surface-2">
              <TableHead class="w-[160px]">开始时间</TableHead>
              <TableHead class="w-[108px]">状态</TableHead>
              <TableHead class="w-[110px]">运行时间</TableHead>
              <TableHead class="w-[100px] text-right">TOKENS</TableHead>
              <TableHead class="w-[150px]">用户 / 账号</TableHead>
              <TableHead class="w-[120px]">触发方式</TableHead>
              <TableHead class="w-[92px] text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="run in pagedRuns" :key="run.id" class="hover:bg-surface-2">
              <TableCell class="font-mono text-[12px] text-muted">
                {{ formatDateTime(run.createdAt) }}
              </TableCell>
              <TableCell>
                <StatusBadge :status="run.status" />
              </TableCell>
              <TableCell>{{ durationLabel(run) }}</TableCell>
              <TableCell class="text-right font-mono tabular-nums">
                {{ tokenLabel(run) }}
              </TableCell>
              <TableCell>
                <span class="block max-w-[130px] truncate" :title="actorLabel(run)">
                  {{ actorLabel(run) }}
                </span>
              </TableCell>
              <TableCell>{{ triggerLabel(run.trigger) }}</TableCell>
              <TableCell class="text-right">
                <Button variant="link" size="xs" class="h-7 px-1 text-[12px]" @click="openDetail(run)">
                  <Eye :size="13" />
                  查看详情
                </Button>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>

        <div v-if="loading && !runs.length" class="flex min-h-[220px] items-center justify-center gap-2 text-[12px] text-subtle">
          <LoaderCircle :size="16" class="animate-spin text-primary" />
          正在加载当前工作流日志
        </div>
        <div v-else-if="!filteredRuns.length" class="flex min-h-[220px] flex-col items-center justify-center gap-2 text-center text-[12px] text-subtle">
          <SearchX :size="22" />
          <strong class="text-[12px] text-muted">暂无运行日志</strong>
          <span>{{ statusFilter === 'all' ? '运行当前工作流后，记录会显示在这里。' : '当前状态下没有运行记录。' }}</span>
        </div>
      </div>

      <footer class="flex min-h-[43px] shrink-0 items-center justify-between border-t border-line px-3 text-[12px] text-subtle">
        <span>
          共 {{ filteredRuns.length }} 条
          <template v-if="filteredRuns.length">
            · 显示 {{ pageStart + 1 }}–{{ Math.min(pageStart + pageSize, filteredRuns.length) }}
          </template>
        </span>
        <div class="flex items-center gap-2">
          <Button variant="ghost" size="icon-sm" class="h-7 w-7" :disabled="page <= 1" @click="page--">
            <ChevronLeft :size="14" />
          </Button>
          <span>{{ page }} / {{ totalPages }}</span>
          <Button variant="ghost" size="icon-sm" class="h-7 w-7" :disabled="page >= totalPages" @click="page++">
            <ChevronRight :size="14" />
          </Button>
        </div>
      </footer>
    </div>

    <WorkflowRunLogDrawer
      v-model:open="drawerOpen"
      :run="selectedRun"
      :current-user-name="currentUserName"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@ai-reflow/ui'
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  LoaderCircle,
  RefreshCw,
  ScrollText,
  SearchX,
} from 'lucide-vue-next'
import StatusBadge from '@/components/StatusBadge.vue'
import { listRuns } from '@/services/reflowApi'
import { formatDateTime, formatDuration } from '@/shared/format'
import { useAuthStore } from '@/stores/auth'
import type { RunRecord, RunStatus } from '@/shared/types'
import WorkflowRunLogDrawer from './WorkflowRunLogDrawer.vue'
import {
  filterRunsByStatus,
  runActorLabel,
  runTokenCount,
} from './utils'

const props = defineProps<{
  workflowId: string
  workflowName?: string
}>()

const auth = useAuthStore()
const runs = ref<RunRecord[]>([])
const statusFilter = ref<RunStatus | 'all'>('all')
const selectedRun = ref<RunRecord>()
const drawerOpen = ref(false)
const loading = ref(false)
const loadError = ref('')
const page = ref(1)
const pageSize = 10

const sortedRuns = computed(() =>
  [...runs.value].sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt)),
)
const filteredRuns = computed(() => filterRunsByStatus(sortedRuns.value, statusFilter.value))
const totalPages = computed(() => Math.max(1, Math.ceil(filteredRuns.value.length / pageSize)))
const pageStart = computed(() => (page.value - 1) * pageSize)
const pagedRuns = computed(() =>
  filteredRuns.value.slice(pageStart.value, pageStart.value + pageSize),
)
const currentUserName = computed(() => auth.user?.username)

watch([statusFilter, () => props.workflowId], () => {
  page.value = 1
})

watch(totalPages, (max) => {
  if (page.value > max) page.value = max
})

/**
 * 读取当前工作流的运行日志。
 */
async function refresh() {
  if (loading.value) return
  loading.value = true
  loadError.value = ''
  try {
    const records = await listRuns({
      workflowId: props.workflowId,
      limit: 200,
    })
    runs.value = records.filter((run) => run.workflowId === props.workflowId)
    if (selectedRun.value) {
      selectedRun.value =
        runs.value.find((run) => run.id === selectedRun.value?.id) ?? selectedRun.value
    }
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '无法读取当前工作流日志。'
  } finally {
    loading.value = false
  }
}

/**
 * 打开一次运行的详情抽屉。
 *
 * @param run 目标运行。
 */
function openDetail(run: RunRecord) {
  selectedRun.value = run
  drawerOpen.value = true
}

/**
 * 返回运行耗时文案。
 *
 * @param run 运行记录。
 * @returns 运行中状态或格式化耗时。
 */
function durationLabel(run: RunRecord) {
  if (run.status === 'queued') return '排队中'
  if (run.status === 'pending') return '待执行'
  if (run.status === 'running') return '运行中'
  if (run.status === 'waiting') return '等待中'
  return formatDuration(run.durationMs)
}

/**
 * 返回 Token 单元格文案。
 *
 * @param run 运行记录。
 * @returns 千分位数量或占位符。
 */
function tokenLabel(run: RunRecord) {
  const count = runTokenCount(run)
  return count === undefined ? '-' : count.toLocaleString('zh-CN')
}

/**
 * 返回用户或账号文案。
 *
 * @param run 运行记录。
 * @returns 执行人标签。
 */
function actorLabel(run: RunRecord) {
  return runActorLabel(run, currentUserName.value)
}

/**
 * 返回触发方式中文标签。
 *
 * @param trigger 运行触发方式。
 * @returns 中文标签。
 */
function triggerLabel(trigger: RunRecord['trigger']) {
  return {
    manual_preview: '草稿预览',
    manual_trial: '手动试运行',
    api: 'API',
    mcp: 'MCP',
    webhook: 'Webhook',
    schedule: '定时',
    event: '事件',
    replay: '重放',
  }[trigger]
}

onMounted(refresh)
</script>
