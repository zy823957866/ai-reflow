<template>
  <main class="flex h-[calc(100vh-62px)] min-h-0 flex-col overflow-hidden px-4 pb-4 pt-4">
    <div v-if="actionError" class="mb-3 flex shrink-0 items-start gap-2 rounded-[7px] border border-[#efbfc1] bg-danger-soft px-3 py-2.5 text-[12px] leading-[1.5] text-danger">
      <CircleAlert :size="14" class="mt-0.5 shrink-0" />
      <span class="min-w-0 flex-1">{{ actionError }}</span>
      <Button variant="ghost" size="icon-sm" class="!h-6 !w-6 text-subtle" title="关闭错误提示" @click="actionError = ''">
        <X :size="12" />
      </Button>
    </div>

    <div class="grid min-h-0 flex-1 grid-cols-[196px_minmax(0,1fr)] items-stretch gap-4 max-[900px]:flex max-[900px]:flex-col max-[900px]:overflow-y-auto">
      <nav class="surface h-full min-h-0 w-full overflow-y-auto p-1.5 max-[900px]:h-auto max-[900px]:shrink-0 max-[900px]:overflow-visible max-[900px]:flex max-[900px]:items-center max-[900px]:gap-1" aria-label="系统设置分区">
        <Button
          v-for="section in sections"
          :key="section.value"
          variant="unstyled"
          type="button"
          class="flex h-9 w-full items-center gap-2 rounded-[6px] px-2.5 text-left text-[12px] max-[900px]:w-auto"
          :class="view === section.value
            ? 'bg-primary-soft font-600 text-primary'
            : 'bg-transparent font-500 text-muted hover:bg-[var(--surface-2)] hover:text-ink'"
          :aria-current="view === section.value ? 'page' : undefined"
          @click="switchView(section.value)"
        >
          <component :is="section.icon" :size="14" />
          {{ section.label }}
          <span
            class="ml-auto rounded-[4px] bg-surface px-1.5 py-0.5 text-[11px] font-500 tabular-nums max-[900px]:ml-1"
            :class="view === section.value ? 'text-primary' : 'text-subtle'"
          >
            {{ section.count }}
          </span>
        </Button>
      </nav>

      <div class="flex h-full min-h-0 min-w-0 flex-col gap-3 overflow-y-auto max-[900px]:h-auto max-[900px]:overflow-visible">
        <ModelConnectionList
          v-if="view === 'models'"
          :models="modelList"
          :loading="loading"
          @create="openCreate"
          @test="testConnection"
          @edit="openEdit"
          @set-default="setDefault"
          @remove="removeConnection"
        />
        <ManagedKeyList
          v-else
          :keys="keyList"
          :loading="keysLoading"
          :category="keyCategory"
          @create="openCreateKey"
          @edit="openEditKey"
          @remove="askRemoveKey"
          @update:category="keyCategory = $event"
        />
      </div>
    </div>
  </main>

  <ModelConnectionDialog
    v-model:open="dialogOpen"
    :connection="editingConnection"
    :submitting="saving"
    :error="dialogError"
    @submit="saveConnection"
  />

  <ConfirmDeleteDialog
    v-model:open="deleteDialogOpen"
    title="删除模型连接"
    :description="deleteDescription"
    :pending="deleting"
    :error="deleteError"
    confirm-test-id="confirm-delete-model-connection"
    @confirm="submitRemoveConnection"
  />

  <ManagedKeyDialog
    v-model:open="keyDialogOpen"
    :editing-key="editingKey"
    :submitting="savingKey"
    :error="keyDialogError"
    :category="keyCategory"
    @submit="saveKey"
  />

  <ConfirmDeleteDialog
    v-model:open="keyDeleteDialogOpen"
    title="删除密钥"
    :description="keyDeleteDescription"
    :pending="deletingKey"
    :error="keyDeleteError"
    confirm-text="删除密钥"
    pending-text="删除中"
    confirm-test-id="confirm-delete-managed-key"
    @confirm="submitRemoveKey"
  />
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Button } from '@ai-reflow/ui'
import { CircleAlert, Cpu, KeyRound, X } from 'lucide-vue-next'
import { notifyError, notifySuccess } from '@/shared/toast'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import ModelConnectionDialog from './components/ModelConnectionDialog.vue'
import ModelConnectionList from './components/ModelConnectionList.vue'
import ManagedKeyDialog from './components/ManagedKeyDialog.vue'
import ManagedKeyList from './components/ManagedKeyList.vue'
import {
  createModelConnection,
  deleteModelConnection,
  listModelConnections,
  testModelConnection,
  updateModelConnection,
  type ModelConnectionFormValue,
  type ModelConnectionItem,
} from './api'
import {
  createMcpKey,
  deleteMcpKey,
  listMcpKeys,
  updateMcpKey,
  type ManagedSecretCategory,
  type McpManagedKeyAuthType,
  type McpManagedKeyDto,
} from '@/services/reflowApi'
import { errorText } from './utils'

interface ManagedKeyFormValue {
  name: string
  category: ManagedSecretCategory
  authType?: McpManagedKeyAuthType
  key?: string
  headerName?: string
  envKey?: string
  description?: string
}

type SettingsView = 'models' | 'keys'

const route = useRoute()
const router = useRouter()
const view = ref<SettingsView>(route.query.section === 'keys' ? 'keys' : 'models')

const modelList = ref<ModelConnectionItem[]>([])
const loading = ref(false)
const saving = ref(false)
const actionError = ref('')
const dialogOpen = ref(false)
const dialogError = ref('')
const editingConnection = ref<ModelConnectionItem | null>(null)
const deleteDialogOpen = ref(false)
const deletingConnection = ref<ModelConnectionItem | null>(null)
const deleting = ref(false)
const deleteError = ref('')

const keyList = ref<McpManagedKeyDto[]>([])
const keyCategory = ref<ManagedSecretCategory>('mcp')
const keysLoading = ref(false)
const keyDialogOpen = ref(false)
const keyDialogError = ref('')
const editingKey = ref<McpManagedKeyDto | null>(null)
const savingKey = ref(false)
const keyDeleteDialogOpen = ref(false)
const deletingKeyTarget = ref<McpManagedKeyDto | null>(null)
const deletingKey = ref(false)
const keyDeleteError = ref('')

const sections = computed(() => [
  {
    value: 'models' as const,
    label: '模型连接',
    icon: Cpu,
    count: modelList.value.length,
  },
  {
    value: 'keys' as const,
    label: '密钥管理',
    icon: KeyRound,
    count: keyList.value.length,
  },
])

const deleteDescription = computed(() => {
  const connection = deletingConnection.value
  if (!connection) return '删除后该连接将从模型列表中移除。服务端会检查工作流、Agent 和会话引用。'
  return `确定删除“${connection.name}”吗？删除后该连接将从模型列表中移除，服务端会检查工作流、Agent 和会话引用。`
})

const keyDeleteDescription = computed(() => {
  const key = deletingKeyTarget.value
  if (!key) return '删除后该密钥将无法恢复。'
  if (key.category === 'env') {
    return `确定删除“${key.name}”吗？删除后依赖 ${key.envKey || '该变量'} 的服务端功能将无法读取密钥。`
  }
  return `确定删除“${key.name}”吗？正在被 MCP 连接使用的密钥不能删除，需要先在连接详情解除绑定。`
})

watch(
  () => route.query.section,
  (section) => {
    view.value = section === 'keys' ? 'keys' : 'models'
  },
)

/**
 * 切换系统设置分区并同步 URL。
 *
 * @param next 目标分区。
 */
function switchView(next: SettingsView) {
  view.value = next
  void router.replace({
    path: '/models',
    query: next === 'keys' ? { section: 'keys' } : {},
  })
}

/**
 * 加载模型连接列表。
 *
 * @param silent 为 true 时只刷新数据，不清空当前列表。
 */
async function loadModels(silent = false) {
  if (!silent) loading.value = true
  try {
    const items = await listModelConnections()
    modelList.value = items.map((item) => ({
      ...item,
      testing: modelList.value.find((existing) => existing.id === item.id)?.testing,
    }))
  } catch (error) {
    actionError.value = errorText(error)
  } finally {
    if (!silent) loading.value = false
  }
}

/**
 * 加载可复用的 MCP 密钥。
 */
async function loadKeys() {
  keysLoading.value = true
  try {
    keyList.value = await listMcpKeys()
  } catch (error) {
    actionError.value = errorText(error)
  } finally {
    keysLoading.value = false
  }
}

/**
 * 调用真实供应商 endpoint 测试单个模型连接。
 *
 * @param connection 模型连接。
 */
async function testConnection(connection: ModelConnectionItem) {
  if (connection.testing) return
  connection.testing = true
  try {
    const result = await testModelConnection({
      provider: connection.provider,
      id: connection.id,
    })
    connection.status = 'healthy'
    connection.latencyMs = result.latencyMs
  } catch (error) {
    connection.status = 'failed'
    notifyError({
      title: '连接测试失败',
      description: `${connection.name}：${errorText(error)}`,
      retry: () => testConnection(connection),
    })
  } finally {
    connection.testing = false
    await loadModels(true)
  }
}

/**
 * 将指定连接设为默认并持久化。
 *
 * @param connection 模型连接。
 */
async function setDefault(connection: ModelConnectionItem) {
  actionError.value = ''
  try {
    await updateModelConnection(
      { provider: connection.provider, id: connection.id },
      { isDefault: true },
    )
    await loadModels(true)
  } catch (error) {
    actionError.value = errorText(error)
  }
}

/**
 * 进入新建模型连接模式并打开表单弹窗。
 */
function openCreate() {
  editingConnection.value = null
  dialogError.value = ''
  dialogOpen.value = true
}

/**
 * 进入编辑模型连接模式并打开表单弹窗。
 *
 * @param connection 待编辑连接。
 */
function openEdit(connection: ModelConnectionItem) {
  editingConnection.value = connection
  dialogError.value = ''
  dialogOpen.value = true
}

/**
 * 创建或更新模型连接，保存后自动执行真实测试。
 *
 * @param input 表单提交值。
 */
async function saveConnection(input: ModelConnectionFormValue) {
  dialogError.value = ''
  actionError.value = ''
  saving.value = true
  try {
    const { clearApiKey, apiKey, ...fields } = input
    const editing = editingConnection.value
    const connection = editing
      ? await updateModelConnection(
          { provider: editing.provider, id: editing.id },
          {
            ...fields,
            ...(clearApiKey ? { clearApiKey: true } : apiKey ? { apiKey } : {}),
          },
        )
      : await createModelConnection({
          ...fields,
          ...(apiKey ? { apiKey } : {}),
        })
    dialogOpen.value = false
    await loadModels()
    try {
      await testModelConnection({
        provider: connection.provider,
        id: connection.id,
      })
    } catch (error) {
      notifyError({
        title: '连接已保存，但真实测试未通过',
        description: `${connection.name}：${errorText(error)}`,
        retry: () => testConnection(connection),
      })
    }
    await loadModels(true)
  } catch (error) {
    dialogError.value = errorText(error)
  } finally {
    saving.value = false
  }
}

/**
 * 打开删除模型连接确认弹窗。
 *
 * @param connection 模型连接。
 */
function removeConnection(connection: ModelConnectionItem) {
  if (connection.isDefault) {
    actionError.value = '默认模型连接不能直接删除，请先切换默认连接。'
    return
  }
  deletingConnection.value = connection
  deleteError.value = ''
  deleteDialogOpen.value = true
}

/**
 * 确认删除模型连接。
 */
async function submitRemoveConnection() {
  const connection = deletingConnection.value
  if (!connection || deleting.value) return
  deleteError.value = ''
  deleting.value = true
  actionError.value = ''
  try {
    await deleteModelConnection({
      provider: connection.provider,
      id: connection.id,
    })
    deleteDialogOpen.value = false
    deletingConnection.value = null
    await loadModels()
  } catch (error) {
    deleteError.value = errorText(error)
  } finally {
    deleting.value = false
  }
}

/**
 * 打开新增密钥弹窗。
 */
function openCreateKey() {
  editingKey.value = null
  keyDialogError.value = ''
  keyDialogOpen.value = true
}

/**
 * 打开编辑密钥弹窗。
 *
 * @param key 待编辑密钥。
 */
function openEditKey(key: McpManagedKeyDto) {
  editingKey.value = key
  keyDialogError.value = ''
  keyDialogOpen.value = true
}

/**
 * 创建或更新 MCP 密钥。
 *
 * @param input 密钥表单值。
 */
async function saveKey(input: ManagedKeyFormValue) {
  keyDialogError.value = ''
  actionError.value = ''
  savingKey.value = true
  const editing = editingKey.value
  try {
    if (editing) {
      if (editing.category === 'env') {
        await updateMcpKey(editing.id, {
          name: input.name,
          envKey: input.envKey ?? '',
          ...(input.key ? { key: input.key } : {}),
          description: input.description ?? '',
        })
      } else {
        const authType = input.authType ?? editing.authType
        await updateMcpKey(editing.id, {
          name: input.name,
          authType,
          ...(input.key ? { key: input.key } : {}),
          ...(authType === 'custom-header' && input.headerName
            ? { headerName: input.headerName }
            : {}),
          description: input.description ?? '',
        })
      }
    } else {
      await createMcpKey({
        name: input.name,
        category: input.category,
        ...(input.category === 'env'
          ? { envKey: input.envKey ?? '' }
          : {
              authType: input.authType ?? 'bearer',
              ...(input.headerName ? { headerName: input.headerName } : {}),
            }),
        key: input.key ?? '',
        description: input.description ?? '',
      })
    }
    keyDialogOpen.value = false
    notifySuccess(
      editing ? '密钥已更新' : '密钥已新增',
      input.name,
    )
    await loadKeys()
  } catch (error) {
    keyDialogError.value = errorText(error)
  } finally {
    savingKey.value = false
  }
}

/**
 * 打开删除密钥确认弹窗。
 *
 * @param key 待删除密钥。
 */
function askRemoveKey(key: McpManagedKeyDto) {
  deletingKeyTarget.value = key
  keyDeleteError.value = ''
  keyDeleteDialogOpen.value = true
}

/**
 * 确认删除 MCP 密钥。
 */
async function submitRemoveKey() {
  const key = deletingKeyTarget.value
  if (!key || deletingKey.value) return
  keyDeleteError.value = ''
  deletingKey.value = true
  actionError.value = ''
  try {
    await deleteMcpKey(key.id)
    keyDeleteDialogOpen.value = false
    deletingKeyTarget.value = null
    notifySuccess('密钥已删除', key.name)
    await loadKeys()
  } catch (error) {
    keyDeleteError.value = errorText(error)
  } finally {
    deletingKey.value = false
  }
}

onMounted(() => {
  void Promise.all([loadModels(), loadKeys()])
})
</script>
