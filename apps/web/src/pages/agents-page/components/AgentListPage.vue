<template>
  <PageHeaderActions>
    <div class="flex items-center gap-2 max-md:flex-wrap">
      <span class="inline-flex h-[29px] items-center gap-1.5 rounded-[6px] bg-[var(--surface-3)] px-2.5 text-[12px] text-muted">
        <Bot :size="13" />
        {{ agents.length }} 个 Agent
      </span>
      <Button @click="createOpen = true">
        <Plus :size="14" />
        新建 Agent
      </Button>
    </div>
  </PageHeaderActions>

  <main class="flex h-[calc(100vh-62px)] min-h-0 flex-col overflow-hidden px-4 py-4 max-md:px-3 max-md:py-3">
    <div
      v-if="pageError"
      class="mb-3 flex shrink-0 items-start gap-2 rounded-[7px] border border-[#efbfc1] bg-danger-soft px-3 py-2.5 text-[12px] leading-[1.5] text-danger"
    >
      <CircleAlert :size="14" class="mt-0.5 shrink-0" />
      <span class="min-w-0 flex-1">{{ pageError }}</span>
      <Button
        variant="ghost"
        size="icon-sm"
        class="!h-6 !w-6 text-danger"
        title="关闭错误提示"
        @click="pageError = ''"
      >
        <X :size="12" />
      </Button>
    </div>

    <section class="surface flex min-h-0 flex-1 flex-col overflow-hidden">
      <header class="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line px-4 py-2.5">
        <div class="min-w-0 flex-1">
          <h1 class="m-0 text-[14px] font-650 text-ink">Agent 列表</h1>
          <p class="mb-0 mt-1 text-[12px] text-subtle max-[620px]:hidden">
            管理可复用的 Agent、模型与能力配置
          </p>
        </div>
        <div class="flex shrink-0 items-center gap-2 max-[620px]:w-full">
          <div class="flex h-[34px] w-[220px] min-w-0 items-center gap-2 rounded-[7px] border border-line bg-surface px-2.5 text-subtle max-[620px]:w-auto max-[620px]:flex-1">
            <Search :size="14" class="shrink-0" />
            <Input
              v-model="searchQuery"
              class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] shadow-none"
              placeholder="搜索名称、说明或模型"
              aria-label="搜索 Agent"
            />
          </div>
          <Button
            variant="outline"
            size="icon"
            class="h-[34px] w-[34px] shrink-0"
            title="刷新 Agent"
            :disabled="loadingAgents"
            @click="loadResources"
          >
            <RefreshCw :size="14" :class="loadingAgents ? 'animate-spin' : ''" />
          </Button>
          <Button class="shrink-0" @click="createOpen = true">
            <Plus :size="14" />
            新建 Agent
          </Button>
        </div>
      </header>

      <div class="min-h-0 flex-1 overflow-auto">
        <table class="agent-table data-table min-w-[920px]">
          <thead class="sticky top-0 z-10">
            <tr>
              <th class="w-[28%]">Agent</th>
              <th class="w-[17%]">模型</th>
              <th class="w-[12%]">知识库</th>
              <th class="w-[15%]">工具与技能</th>
              <th class="w-[12%]">更新时间</th>
              <th class="w-[72px]">启用</th>
              <th class="w-[92px] text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loadingAgents && !agents.length">
              <td colspan="7" class="h-[180px] text-center text-subtle">
                <RefreshCw :size="15" class="mr-1.5 inline animate-spin" />
                正在同步 Agent
              </td>
            </tr>
            <tr v-else-if="!filteredAgents.length">
              <td colspan="7" class="h-[220px]">
                <div class="flex flex-col items-center justify-center gap-2 text-center">
                  <span class="flex h-10 w-10 items-center justify-center rounded-[8px] bg-primary-soft text-primary">
                    <SearchX v-if="searchQuery" :size="19" />
                    <Bot v-else :size="20" />
                  </span>
                  <strong class="text-[12px] text-ink">
                    {{ searchQuery ? '没有匹配的 Agent' : '还没有 Agent' }}
                  </strong>
                  <span class="text-[12px] text-subtle">
                    {{
                      searchQuery
                        ? '调整搜索关键词后重试。'
                        : '从一个模型连接和系统提示词开始。'
                    }}
                  </span>
                  <Button
                    v-if="searchQuery"
                    variant="link"
                    class="text-[12px]"
                    @click="searchQuery = ''"
                  >
                    清除搜索
                  </Button>
                  <Button v-else size="sm" @click="createOpen = true">
                    <Plus :size="13" />
                    新建 Agent
                  </Button>
                </div>
              </td>
            </tr>
            <tr
              v-for="agent in filteredAgents"
              :key="agent.id"
              class="agent-table-row cursor-pointer"
              @click="openAgent(agent.id)"
            >
              <td>
                <div class="flex min-w-0 items-center gap-3">
                  <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] bg-primary-soft text-primary">
                    <Bot :size="15" />
                  </span>
                  <div class="min-w-0 flex-1">
                    <div class="flex min-w-0 items-center gap-2">
                      <strong class="truncate text-[12px] font-600 text-ink">
                        {{ agent.name }}
                      </strong>
                      <span class="shrink-0 rounded-[4px] bg-[var(--surface-3)] px-1.5 py-0.5 font-mono text-[12px] text-subtle">
                        r{{ agent.revision }}
                      </span>
                      <span
                        v-if="agent.status !== 'active'"
                        class="shrink-0 rounded-[4px] bg-warning-soft px-1.5 py-0.5 text-[12px] text-warning"
                      >
                        已停用
                      </span>
                    </div>
                    <p class="mb-0 mt-0.5 truncate text-[12px] text-subtle">
                      {{ agent.description || '未填写说明' }}
                    </p>
                  </div>
                </div>
              </td>
              <td>
                <span class="inline-flex max-w-full items-center gap-1.5 text-[12px] text-muted">
                  <Cpu :size="12" class="shrink-0 text-subtle" />
                  <span class="truncate">{{ modelLabel(models, agent.config.modelConnectionId) }}</span>
                </span>
              </td>
              <td>
                <span class="inline-flex h-6 items-center gap-1 rounded-[5px] bg-[var(--surface-3)] px-2 text-[12px] text-muted">
                  <BookOpen :size="11" class="text-subtle" />
                  {{ agent.config.knowledge?.knowledgeBaseIds.length ?? 0 }}
                </span>
              </td>
              <td>
                <div class="flex items-center gap-1.5 text-[12px] text-muted">
                  <span class="inline-flex items-center gap-1">
                    <Wrench :size="11" class="text-subtle" />
                    {{ pluginMethodCount(agent) }}
                  </span>
                  <span class="text-line">/</span>
                  <span class="inline-flex items-center gap-1">
                    <Sparkles :size="11" class="text-subtle" />
                    {{ agent.config.skills?.length ?? 0 }}
                  </span>
                </div>
              </td>
              <td>
                <span class="text-[12px] text-muted">
                  {{ formatAgentDate(agent.updatedAt) }}
                </span>
              </td>
              <td>
                <div class="flex items-center gap-2" @click.stop>
                  <Switch
                    :model-value="agent.status === 'active'"
                    :disabled="statusPending.has(agent.id)"
                    :title="agent.status === 'active' ? '停用 Agent' : '启用 Agent'"
                    :aria-label="agent.status === 'active' ? `停用 ${agent.name}` : `启用 ${agent.name}`"
                    @update:model-value="toggleStatus(agent, Boolean($event))"
                  />
                  <LoaderCircle
                    v-if="statusPending.has(agent.id)"
                    :size="12"
                    class="animate-spin text-subtle"
                  />
                </div>
              </td>
              <td>
                <div class="flex justify-end gap-0.5">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    class="!h-7 !w-7 text-subtle hover:text-ink"
                    :title="`编辑 ${agent.name}`"
                    :aria-label="`编辑 ${agent.name}`"
                    @click.stop="openEdit(agent)"
                  >
                    <Pencil :size="13" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    class="!h-7 !w-7 text-subtle hover:text-danger"
                    :title="`删除 ${agent.name}`"
                    :aria-label="`删除 ${agent.name}`"
                    @click.stop="requestDelete(agent)"
                  >
                    <Trash2 :size="13" />
                  </Button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <footer class="flex min-h-[50px] shrink-0 items-center justify-between gap-3 border-t border-line px-4 text-[12px] text-subtle">
        <span>
          共 {{ filteredAgents.length }} 条记录
          <template v-if="searchQuery">（全部 {{ agents.length }} 条）</template>
        </span>
        <span>配置修改只影响新会话</span>
      </footer>
    </section>
  </main>

  <AgentCreateDialog
    v-model:open="createOpen"
    :models="models"
    @created="handleCreated"
  />
  <AgentEditDialog
    v-model:open="editOpen"
    :agent="editTarget"
    :models="models"
    @updated="handleUpdated"
  />
  <ConfirmDeleteDialog
    :open="Boolean(deleteTarget)"
    title="删除 Agent"
    :description="deleteDescription"
    :pending="deleting"
    :error="deleteError"
    confirm-text="删除 Agent"
    pending-text="删除中"
    @update:open="(open) => { if (!open) closeDeleteDialog() }"
    @confirm="confirmDelete"
  >
    <p class="m-0">
      {{ deleteDescription }}
    </p>
  </ConfirmDeleteDialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Button, Input, Switch } from '@ai-reflow/ui'
import {
  BookOpen,
  Bot,
  CircleAlert,
  Cpu,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-vue-next'
import PageHeaderActions from '@/components/PageHeaderActions.vue'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import { notifySuccess } from '@/shared/toast'
import {
  archiveAgent,
  updateAgent,
  type AgentDto,
} from '../api'
import { useAgentWorkspace } from '../composables/useAgentWorkspace'
import {
  formatAgentDate,
  modelLabel,
  requestError,
} from '../utils'
import AgentCreateDialog from './AgentCreateDialog.vue'
import AgentEditDialog from './AgentEditDialog.vue'

const router = useRouter()
const {
  agents,
  models,
  loadingAgents,
  pageError,
  loadResources,
  openAgent,
} = useAgentWorkspace()

const searchQuery = ref('')
const createOpen = ref(false)
const editOpen = ref(false)
const editTarget = ref<AgentDto>()
const statusPending = ref<Set<string>>(new Set())
const deleteTarget = ref<AgentDto>()
const deleting = ref(false)
const deleteError = ref('')

const deleteDescription = computed(() => {
  const target = deleteTarget.value
  if (!target) return ''
  return `删除「${target.name}」后，Agent 将从列表移除；历史会话与运行记录会保留。`
})

const filteredAgents = computed(() => {
  const keyword = searchQuery.value.trim().toLowerCase()
  if (!keyword) return agents.value
  return agents.value.filter((agent) =>
    [
      agent.name,
      agent.description,
      modelLabel(models.value, agent.config.modelConnectionId),
    ]
      .join(' ')
      .toLowerCase()
      .includes(keyword),
  )
})

/**
 * 统计 Agent 可调用工具与插件方法数量。
 *
 * @param agent Agent 定义。
 * @returns 可调用能力数量。
 */
function pluginMethodCount(agent: AgentDto) {
  return (
    (agent.config.pluginMethods?.length ?? 0) +
    (agent.config.mcpTools?.length ?? 0)
  )
}

/**
 * 打开基础配置编辑弹窗。
 * @param agent 待编辑 Agent。
 */
function openEdit(agent: AgentDto) {
  editTarget.value = agent
  editOpen.value = true
}

/**
 * 把更新后的 Agent 写回列表。
 * @param updated 服务端返回的 Agent。
 */
function handleUpdated(updated: AgentDto) {
  replaceAgent(updated)
  if (editTarget.value?.id === updated.id) {
    editTarget.value = updated
  }
}

/**
 * 请求删除 Agent 并打开确认弹窗。
 * @param agent 待删除 Agent。
 */
function requestDelete(agent: AgentDto) {
  deleteTarget.value = agent
  deleteError.value = ''
}

/**
 * 关闭删除确认并清理错误。
 */
function closeDeleteDialog() {
  if (deleting.value) return
  deleteTarget.value = undefined
  deleteError.value = ''
}

/**
 * 归档 Agent；列表移除但保留历史会话。
 */
async function confirmDelete() {
  const target = deleteTarget.value
  if (!target || deleting.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await archiveAgent(target.id)
    agents.value = agents.value.filter((agent) => agent.id !== target.id)
    deleteTarget.value = undefined
    notifySuccess('Agent 已删除', target.name)
  } catch (error) {
    deleteError.value = requestError(error, 'Agent 删除失败。')
  } finally {
    deleting.value = false
  }
}

/**
 * 快捷切换 Agent 启用状态。
 * @param agent 当前 Agent。
 * @param enabled 开关目标状态。
 */
async function toggleStatus(agent: AgentDto, enabled: boolean) {
  if (statusPending.value.has(agent.id)) return
  const previousStatus = agent.status
  const nextStatus = enabled ? 'active' : 'draft'
  if (previousStatus === nextStatus) return

  setStatusPending(agent.id, true)
  pageError.value = ''
  replaceAgent({ ...agent, status: nextStatus })
  try {
    const updated = await updateAgent(agent.id, { status: nextStatus })
    replaceAgent(updated)
    notifySuccess(
      enabled ? 'Agent 已启用' : 'Agent 已停用',
      agent.name,
    )
  } catch (error) {
    replaceAgent({ ...agent, status: previousStatus })
    pageError.value = requestError(error, 'Agent 状态更新失败。')
  } finally {
    setStatusPending(agent.id, false)
  }
}

/**
 * 替换列表中的单个 Agent。
 * @param updated 更新后的 Agent。
 */
function replaceAgent(updated: AgentDto) {
  agents.value = agents.value.map((agent) =>
    agent.id === updated.id ? updated : agent,
  )
}

/**
 * 更新状态切换的 loading 集合。
 * @param agentId Agent ID。
 * @param pending 是否请求中。
 */
function setStatusPending(agentId: string, pending: boolean) {
  const next = new Set(statusPending.value)
  if (pending) next.add(agentId)
  else next.delete(agentId)
  statusPending.value = next
}

/**
 * 创建成功后直接进入工作台。
 *
 * @param agent 新创建的 Agent。
 */
async function handleCreated(agent: AgentDto) {
  await router.push(`/agents/${agent.id}`)
}
</script>

<style scoped>
.agent-table-row {
  transition: background-color 120ms ease;
}

.agent-table-row:hover {
  background: var(--surface-2);
}
</style>
