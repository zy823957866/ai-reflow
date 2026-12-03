<template>
  <div class="space-y-2">
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-1.5">
        <Server :size="13" class="shrink-0 text-subtle" />
        <strong class="text-[12px] font-600 text-ink">MCP 工具</strong>
        <LoaderCircle
          v-if="loading"
          :size="12"
          class="shrink-0 animate-spin text-subtle"
        />
      </div>
      <span class="shrink-0 text-[12px] text-subtle">
        已添加 {{ modelValue.length }} 个
      </span>
    </div>

    <MultiSelectDropdown
      :model-value="selectedIds"
      :groups="groups"
      :disabled="disabled || loading || !availableTools.length"
      :placeholder="loading ? '正在读取 MCP 工具' : '选择 MCP 工具'"
      @update:model-value="updateSelectedIds"
    />

    <SelectedResourceList
      :items="selectedItems"
      :disabled="disabled"
      @remove="removeTool"
    />

    <div
      v-if="!loading && !availableTools.length"
      class="flex h-9 items-center justify-center rounded-[6px] border border-dashed border-border-strong text-[12px] text-subtle"
    >
      暂无可用 MCP 工具
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  LoaderCircle,
  Server,
} from 'lucide-vue-next'
import { notifyError } from '@/shared/toast'
import {
  listMcpServers,
  listMcpTools,
  type AgentMcpToolConfig,
  type McpServerDto,
  type McpToolDto,
} from '../api'
import type {
  MultiSelectGroup,
  SelectedResourceItem,
} from '../utils'
import MultiSelectDropdown from './MultiSelectDropdown.vue'
import SelectedResourceList from './SelectedResourceList.vue'

interface ServerTools {
  server: McpServerDto
  tools: McpToolDto[]
}

const MAX_MCP_TOOLS = 20
let cachedServerTools: ServerTools[] | undefined
let pendingServerTools: Promise<ServerTools[]> | undefined
let loadErrorNotified = false

const props = withDefaults(defineProps<{
  modelValue: AgentMcpToolConfig[]
  disabled?: boolean
}>(), {
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: AgentMcpToolConfig[]]
}>()

const serverTools = ref<ServerTools[]>([])
const loading = ref(false)

const availableTools = computed(() =>
  serverTools.value.flatMap(({ server, tools }) =>
    tools.map((tool) => ({ server, tool })),
  ),
)

const selectedIds = computed(() =>
  props.modelValue.map(configKey),
)

const groups = computed<MultiSelectGroup[]>(() => {
  const selectedKeys = new Set(selectedIds.value)
  const selectedNames = new Set(
    props.modelValue.map((item) => item.toolName),
  )
  return serverTools.value.map(({ server, tools }) => ({
    id: server.id,
    label: server.name,
    options: tools.map((tool) => {
      const id = makeKey(server.id, tool.name)
      const selected = selectedKeys.has(id)
      const duplicate = !selected && selectedNames.has(tool.name)
      const overLimit =
        !selected && props.modelValue.length >= MAX_MCP_TOOLS
      return {
        id,
        title: tool.title || tool.name,
        description: tool.description || '调用该 MCP 工具。',
        disabled: duplicate || overLimit,
        unavailableReason: duplicate
          ? '已选择同名工具，运行时名称不能重复'
          : overLimit
            ? `最多选择 ${MAX_MCP_TOOLS} 个 MCP 工具`
            : undefined,
      }
    }),
  }))
})

const selectedItems = computed<SelectedResourceItem[]>(() =>
  props.modelValue.map((selected) => {
    const match = availableTools.value.find(
      ({ server, tool }) =>
        server.id === selected.serverId
        && tool.name === selected.toolName,
    )
    return {
      id: configKey(selected),
      title: match
        ? `${match.server.name} · ${match.tool.title || match.tool.name}`
        : `${selected.serverId} · ${selected.toolName}`,
      description: match
        ? match.tool.description || '调用该 MCP 工具。'
        : selected.description || 'MCP 工具当前不可用，配置已保留',
    }
  }),
)

onMounted(loadTools)

/**
 * 加载 MCP 连接及其工具缓存。
 */
async function loadTools() {
  if (cachedServerTools) {
    serverTools.value = cachedServerTools
    return
  }
  loading.value = true
  try {
    pendingServerTools ??= fetchServerTools()
    const results = await pendingServerTools
    cachedServerTools = results
    serverTools.value = results
  } catch (cause) {
    if (!loadErrorNotified) {
      loadErrorNotified = true
      notifyError({
        title: 'MCP 工具加载失败',
        description:
          cause instanceof Error && cause.message
            ? cause.message
            : 'MCP 工具加载失败。',
      })
    }
  } finally {
    loading.value = false
  }
}

/**
 * 读取 MCP 连接及工具缓存。
 *
 * @returns 包含工具的服务商列表。
 */
async function fetchServerTools() {
  const servers = await listMcpServers()
  const results = await Promise.all(
    servers.map(async (server) => {
      try {
        return {
          server,
          tools: await listMcpTools(server.id),
        }
      } catch {
        return { server, tools: [] }
      }
    }),
  )
  return results.filter((item) => item.tools.length)
}

/**
 * 生成已选 MCP 工具唯一键。
 *
 * @param item 已选配置。
 * @returns 稳定键。
 */
function configKey(
  item: Pick<AgentMcpToolConfig, 'serverId' | 'toolName'>,
) {
  return makeKey(item.serverId, item.toolName)
}

/**
 * 拼接服务商与工具标识。
 *
 * @param serverId MCP Server ID。
 * @param toolName 工具名。
 * @returns 稳定键。
 */
function makeKey(serverId: string, toolName: string) {
  return `${serverId}::${toolName}`
}

/**
 * 根据下拉框结果同步已选 MCP 工具。
 *
 * @param ids 新选择键。
 */
function updateSelectedIds(ids: string[]) {
  const existing = new Map(
    props.modelValue.map((item) => [configKey(item), item]),
  )
  const next = ids.flatMap((id) => {
    const previous = existing.get(id)
    if (previous) return [previous]
    const match = availableTools.value.find(
      ({ server, tool }) => makeKey(server.id, tool.name) === id,
    )
    if (!match) return []
    return [{
      serverId: match.server.id,
      toolName: match.tool.name,
      description: match.tool.description,
      parameters: match.tool.schema,
    } satisfies AgentMcpToolConfig]
  })
  emit('update:modelValue', next)
}

/**
 * 移除一个已选 MCP 工具。
 *
 * @param id 工具唯一键。
 */
function removeTool(id: string) {
  emit(
    'update:modelValue',
    props.modelValue.filter((item) => configKey(item) !== id),
  )
}
</script>
