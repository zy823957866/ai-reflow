<template>
  <WorkflowDesigner
    ref="designerRef"
    :workflow-id="workflowId"
    mode="edit"
    :port="openapiPort"
    :services="designerServices"
    :on-dirty-change="onDirtyChange"
    :on-saved="onSaved"
    :initial-workspace="initialWorkspace"
    :on-validation-change="onValidationChange"
    :on-node-selected="onNodeSelected"
    @leave="leaveEditor"
  />
  <LeaveConfirmDialog
    :open="leaveDialogOpen"
    @update:open="onLeaveDialogOpenChange"
    @confirm="settleLeave(true)"
  />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import LeaveConfirmDialog from '@/components/LeaveConfirmDialog.vue'
import WorkflowDesigner from '@/workflow/WorkflowDesigner.vue'
import { openapiPort } from '@/workflow/api/openapiPort'
import { apiGet, apiUpload } from '@/api/client'
import {
  discoverModelConnection,
  listAgents,
  listPluginMethodsCompat,
  listSkillInstalls,
} from '@/services/reflowApi'
import { syncPluginMethodNodes } from '@/workflow/plugins/pluginNodes'
import { toMcpToolOptions } from '@/workflow/forms/mcpToolParameters'
import { workflowCallParametersFromDefinition } from '@/workflow/forms/workflowCallParameters'
import type {
  DesignerServices,
  McpToolOption,
  SaveResult,
  SelectOption,
  ValidationResult,
  WorkflowCallParameter,
  WorkflowDraft,
  WorkflowDesignerHandle,
} from '@/shared/types'

interface ModelConnectionOption {
  id: string
  name: string
  provider: string
  enabled: boolean
  model: string
}

interface KnowledgeBaseOption {
  id: string
  name: string
  documents: number
}

interface McpServerOption {
  id: string
  name: string
  status: string
  enabled?: boolean
}

interface McpToolResponse {
  name: string
  title?: string
  enabled: boolean
  schema?: Record<string, unknown>
}

interface WorkflowOption {
  id: string
  name: string
}

const route = useRoute()
const router = useRouter()
const designerRef = ref<WorkflowDesignerHandle>()
const dirty = ref(false)
const validating = ref(false)
const leaveDialogOpen = ref(false)
const workflowId = computed(() => String(route.params.id))
const initialWorkspace = computed<'arrange' | 'test'>(() =>
  route.query.mode === 'test' ? 'test' : 'arrange',
)
let leaveResolver: ((confirmed: boolean) => void) | null = null
let bypassLeaveGuard = false

const designerServices: DesignerServices = {
  async loadModelOptions(): Promise<SelectOption[]> {
    const connections = await apiGet<ModelConnectionOption[]>(
      '/api/model-connections/model_setting',
    )
    return connections
      .filter((item) => item.enabled)
      .map((item) => ({
        value: item.id,
        label: `${item.name} · ${item.provider}`,
      }))
  },
  async loadConnectionModels(connectionId: string) {
    const connections = await apiGet<ModelConnectionOption[]>(
      '/api/model-connections/model_setting',
    )
    const connection = connections.find((item) => item.id === connectionId)
    if (!connection) throw new Error('模型连接不存在。')
    const result = await discoverModelConnection({
      provider: connection.provider,
      id: connection.id,
    })
    return {
      models: result.models,
      defaultModel: connection.model,
    }
  },
  async loadAgentOptions(): Promise<SelectOption[]> {
    const agents = await listAgents()
    return agents
      .filter((agent) => agent.status === 'active')
      .map((agent) => ({
        value: agent.id,
        label: agent.name,
        description: agent.description || '未填写说明',
      }))
  },
  async loadKnowledgeOptions(): Promise<SelectOption[]> {
    const knowledge = await apiGet<KnowledgeBaseOption[]>('/api/knowledge-bases')
    return knowledge.map((item) => ({
      value: item.id,
      label: item.name,
      description: `${item.documents} 个文档`,
    }))
  },
  async loadMcpServers(): Promise<SelectOption[]> {
    const servers = await apiGet<McpServerOption[]>('/api/mcp/servers')
    return servers
      .filter((server) => server.enabled !== false && server.status === 'healthy')
      .map((server) => ({ value: server.id, label: server.name }))
  },
  async loadMcpTools(serverId: string): Promise<McpToolOption[]> {
    const tools = await apiGet<McpToolResponse[]>(
      `/api/mcp/servers/${serverId}/tools`,
    )
    return toMcpToolOptions(tools)
  },
  async loadWorkflowOptions(): Promise<SelectOption[]> {
    const workflows = await apiGet<WorkflowOption[]>('/api/workflows', { limit: 200 })
    return workflows.map((workflow) => ({
      value: workflow.id,
      label: workflow.name,
    }))
  },
  async loadWorkflowVersions(workflowId: string) {
    const versions = await apiGet<Array<{
      id: string
      version: number
    }>>(`/api/workflows/${workflowId}/versions`)
    return versions.map((version) => ({
      value: String(version.version),
      label: `v${version.version}`,
      version: version.version,
      versionId: version.id,
    }))
  },
  async loadWorkflowParameters(
    workflowId: string,
    version?: number,
  ): Promise<WorkflowCallParameter[]> {
    const versions = await apiGet<Array<{
      id: string
      version: number
      definition: WorkflowDraft['definition']
    }>>(`/api/workflows/${workflowId}/versions`)
    const selected = version === undefined
      ? versions[0]
      : versions.find((item) => item.version === version)
    if (selected) {
      return workflowCallParametersFromDefinition(selected.definition)
    }
    const draft = await apiGet<WorkflowDraft>(`/api/workflows/${workflowId}`)
    return workflowCallParametersFromDefinition(draft.definition)
  },
  async loadSkillOptions(): Promise<SelectOption[]> {
    const installs = await listSkillInstalls()
    return installs
      .filter((install) => install.enabled)
      .map((install) => ({
        value: install.installId,
        label: `${install.name} · v${install.version}`,
        description: install.audit.status,
      }))
  },
  async uploadFile(file) {
    const form = new FormData()
    form.append('file', file)
    return apiUpload<{
      id: string
      name: string
      mime: string
      size: number
      url?: string
    }>('/api/files', form)
  },
  async confirm(message) {
    return window.confirm(message)
  },
  notify(level, message) {
    if (level === 'error') console.warn(message)
  },
}

/**
 * 同步设计器未保存状态。
 * @param next 是否存在未保存修改。
 */
function onDirtyChange(next: boolean) {
  dirty.value = next
}

/**
 * 处理设计器保存结果。
 * @param _result 保存结果，页面层当前仅用于状态边界。
 */
function onSaved(_result: SaveResult) {
  dirty.value = false
}

/**
 * 接收设计器实时校验结果。
 * @param _result 校验结果，页面层当前仅用于状态边界。
 */
function onValidationChange(_result: ValidationResult) {
  validating.value = false
}

/**
 * 接收画布节点选中事件。
 * @param _nodeId 当前节点 ID。
 */
function onNodeSelected(_nodeId: string | null) {
  // The shell remains intentionally thin; selection belongs to the designer.
}

/**
 * 打开两步离开确认弹框。
 * @returns 用户是否在第二次确认中同意离开。
 */
function requestLeaveConfirmation() {
  leaveDialogOpen.value = true
  return new Promise<boolean>((resolve) => {
    leaveResolver = resolve
  })
}

/**
 * 结束离开确认并回传结果。
 * @param confirmed 是否确认离开。
 */
function settleLeave(confirmed: boolean) {
  leaveDialogOpen.value = false
  const resolve = leaveResolver
  leaveResolver = null
  resolve?.(confirmed)
}

/**
 * 同步弹框开关；通过取消按钮或遮挡层关闭时按不离开处理。
 * @param open 目标开关状态。
 */
function onLeaveDialogOpenChange(open: boolean) {
  leaveDialogOpen.value = open
  if (!open) settleLeave(false)
}

/** 在未保存保护通过后返回工作流列表。 */
async function leaveEditor() {
  if (dirty.value) {
    const confirmed = await requestLeaveConfirmation()
    if (!confirmed) return
    try {
      await designerRef.value?.flushSave()
    } catch {
      return
    }
  }
  bypassLeaveGuard = true
  try {
    await router.push('/')
  } finally {
    bypassLeaveGuard = false
  }
}

onBeforeRouteLeave(async () => {
  if (!dirty.value || bypassLeaveGuard) return true
  const confirmed = await requestLeaveConfirmation()
  if (!confirmed) return false
  try {
    await designerRef.value?.flushSave()
  } catch {
    return false
  }
  return true
})

onBeforeUnmount(() => {
  designerRef.value?.destroy()
})

onMounted(async () => {
  try {
    syncPluginMethodNodes(await listPluginMethodsCompat())
  } catch (error) {
    console.warn('插件方法加载失败', error)
  }
})
</script>
