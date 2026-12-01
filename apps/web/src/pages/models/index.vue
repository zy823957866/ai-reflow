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
      <nav class="surface h-full min-h-0 w-full overflow-y-auto p-1.5 max-[900px]:h-auto max-[900px]:shrink-0 max-[900px]:overflow-visible max-[900px]:flex max-[900px]:items-center" aria-label="系统设置分区">
        <Button
          variant="unstyled"
          type="button"
          class="flex h-9 w-full items-center gap-2 rounded-[6px] bg-primary-soft px-2.5 text-left text-[12px] font-600 text-primary max-[900px]:w-auto"
          aria-current="page"
        >
          <Cpu :size="14" />
          模型连接
          <span class="ml-auto rounded-[4px] bg-surface px-1.5 py-0.5 text-[11px] font-500 tabular-nums text-primary max-[900px]:ml-1">
            {{ modelList.length }}
          </span>
        </Button>
      </nav>

      <div class="flex h-full min-h-0 min-w-0 flex-col gap-3 overflow-y-auto max-[900px]:h-auto max-[900px]:overflow-visible">
        <ModelConnectionList
          :models="modelList"
          :loading="loading"
          @create="openCreate"
          @test="testConnection"
          @edit="openEdit"
          @set-default="setDefault"
          @remove="removeConnection"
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
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Button } from '@ai-reflow/ui'
import { CircleAlert, Cpu, X } from 'lucide-vue-next'
import { notifyError } from '@/shared/toast'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import ModelConnectionDialog from './components/ModelConnectionDialog.vue'
import ModelConnectionList from './components/ModelConnectionList.vue'
import {
  createModelConnection,
  deleteModelConnection,
  listModelConnections,
  testModelConnection,
  updateModelConnection,
  type ModelConnectionFormValue,
  type ModelConnectionItem,
} from './api'
import { errorText } from './utils'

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
const deleteDescription = computed(() => {
  const connection = deletingConnection.value
  if (!connection) return '删除后该连接将从模型列表中移除。服务端会检查工作流、Agent 和会话引用。'
  return `确定删除“${connection.name}”吗？删除后该连接将从模型列表中移除，服务端会检查工作流、Agent 和会话引用。`
})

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
 * 进入新建模式并打开表单弹窗。
 */
function openCreate() {
  editingConnection.value = null
  dialogError.value = ''
  dialogOpen.value = true
}

/**
 * 进入编辑模式并打开表单弹窗。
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

onMounted(loadModels)
</script>
