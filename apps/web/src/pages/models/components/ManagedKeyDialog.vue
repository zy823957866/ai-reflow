<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent class="flex max-h-[86vh] w-[min(520px,calc(100vw-28px))] flex-col gap-0 overflow-hidden p-0">
      <header class="border-b border-line px-5 py-4">
        <DialogTitle class="m-0 text-[17px] font-700 text-ink">
          {{ editing ? '编辑密钥' : '新增密钥' }}
        </DialogTitle>
        <DialogDescription class="mb-0 mt-1 text-[12px] leading-[1.6] text-subtle">
          {{ category === 'env'
            ? 'ENV 密钥按变量名供服务端功能读取，保存后列表只展示末四位。'
            : editing
              ? '已保存密钥会在此回显；点击右侧眼睛查看或直接修改。'
              : '密钥使用 AES-256-GCM 加密保存，保存后列表只展示末四位。' }}
        </DialogDescription>
      </header>

      <div class="min-h-0 flex-1 overflow-y-auto p-5">
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
            <Label for="managed-key-name">密钥名称</Label>
            <Input
              id="managed-key-name"
              v-model="form.name"
              autocomplete="off"
              placeholder="例如：GitHub 生产 Token"
            />
          </div>

          <div v-if="category === 'env'" class="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
            <Label for="managed-key-env-key">环境变量名</Label>
            <Input
              id="managed-key-env-key"
              v-model="form.envKey"
              class="font-mono"
              autocomplete="off"
              placeholder="GITHUB_TOKEN"
            />
            <span class="text-[11px] leading-[1.5] text-subtle">
              仅支持大写字母、数字和下划线，且必须以字母或下划线开头。
            </span>
          </div>

          <div v-else class="flex min-w-0 flex-col gap-1.5">
            <Label for="managed-key-auth">认证方式</Label>
            <Select v-model="form.authType">
              <SelectTrigger id="managed-key-auth" class="w-full text-[12px]" aria-label="认证方式">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="bearer">Bearer Token</SelectItem>
                <SelectItem value="api-key">API Key</SelectItem>
                <SelectItem value="custom-header">自定义 Header</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div v-if="category === 'mcp' && form.authType === 'custom-header'" class="flex min-w-0 flex-col gap-1.5">
            <Label for="managed-key-header">Header 名称</Label>
            <Input
              id="managed-key-header"
              v-model="form.headerName"
              autocomplete="off"
              placeholder="X-API-Key"
            />
          </div>

          <div class="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
            <Label for="managed-key-value">密钥值</Label>
            <div class="flex gap-1.5">
              <Input
                id="managed-key-value"
                v-model="form.key"
                :type="showKey ? 'text' : 'password'"
                :disabled="submitting || keyLoading"
                autocomplete="off"
                :placeholder="keyLoading
                  ? '正在读取已保存的密钥…'
                  : (editing ? '已读取密钥，可直接修改' : '请输入密钥值')"
              />
              <Button
                variant="outline"
                size="icon"
                type="button"
                class="shrink-0"
                :disabled="keyLoading"
                :title="showKey ? '隐藏密钥' : '显示密钥'"
                :aria-label="showKey ? '隐藏密钥' : '显示密钥'"
                @click="showKey = !showKey"
              >
                <EyeOff v-if="showKey" :size="14" />
                <Eye v-else :size="14" />
              </Button>
            </div>
          </div>

          <div class="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
            <Label for="managed-key-description">用途说明</Label>
            <Textarea
              id="managed-key-description"
              v-model="form.description"
              class="min-h-[72px] resize-y text-[12px]"
              rows="3"
              :placeholder="category === 'env'
                ? '可选，例如：GitHub API 技能导入'
                : '可选，例如：GitHub MCP 生产环境'"
            />
          </div>
        </div>

        <div
          v-if="error || keyLoadError || validationError"
          class="mt-4 flex items-start gap-2 rounded-[6px] bg-danger-soft px-3 py-2.5 text-[12px] leading-[1.6] text-danger"
        >
          <CircleAlert :size="14" class="mt-0.5 shrink-0" />
          {{ validationError || keyLoadError || error }}
        </div>
      </div>

      <footer class="flex justify-end gap-2 border-t border-line bg-[var(--surface-2)] px-5 py-3">
        <Button variant="outline" :disabled="submitting" @click="emit('update:open', false)">
          取消
        </Button>
        <Button :disabled="submitting || keyLoading" @click="submit">
          <LoaderCircle v-if="submitting" :size="14" class="animate-spin" />
          <KeyRound v-else :size="14" />
          {{ submitting ? '保存中' : '保存密钥' }}
        </Button>
      </footer>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@ai-reflow/ui'
import { CircleAlert, Eye, EyeOff, KeyRound, LoaderCircle } from 'lucide-vue-next'
import { revealMcpKey } from '@/services/reflowApi'
import { errorText } from '../utils'
import type {
  ManagedSecretCategory,
  McpManagedKeyAuthType,
  McpManagedKeyDto,
} from '@/services/reflowApi'

export interface ManagedKeyFormValue {
  name: string
  category: ManagedSecretCategory
  authType?: McpManagedKeyAuthType
  key?: string
  headerName?: string
  envKey?: string
  description?: string
}

const props = defineProps<{
  open: boolean
  editingKey: McpManagedKeyDto | null
  submitting: boolean
  error: string
  category: ManagedSecretCategory
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  submit: [value: ManagedKeyFormValue]
}>()

const editing = computed(() => Boolean(props.editingKey))
const category = computed(() =>
  props.editingKey?.category ?? props.category,
)
const validationError = ref('')
const keyLoadError = ref('')
const keyLoading = ref(false)
const showKey = ref(false)
const form = reactive({
  name: '',
  authType: 'bearer' as McpManagedKeyAuthType,
  key: '',
  headerName: '',
  envKey: '',
  description: '',
})
let keyLoadId = 0
let originalKey = ''

watch(
  () => [props.open, props.editingKey] as const,
  ([open, key]) => {
    if (!open) {
      keyLoadId += 1
      originalKey = ''
      form.key = ''
      showKey.value = false
      keyLoading.value = false
      keyLoadError.value = ''
      return
    }
    form.name = key?.name ?? ''
    form.authType = key?.authType ?? 'bearer'
    form.key = ''
    form.headerName = key?.headerName ?? ''
    form.envKey = key?.envKey ?? ''
    form.description = key?.description ?? ''
    showKey.value = false
    validationError.value = ''
    void loadStoredKey(key)
  },
  { immediate: true },
)

/**
 * 编辑时按需读取已保存的 MCP 密钥并回显到表单。
 *
 * @param key 当前编辑密钥；新建时为空。
 */
async function loadStoredKey(key: McpManagedKeyDto | null) {
  const loadId = ++keyLoadId
  originalKey = ''
  keyLoadError.value = ''
  keyLoading.value = false
  if (!key) return

  keyLoading.value = true
  try {
    const result = await revealMcpKey(key.id)
    if (loadId !== keyLoadId || !props.open) return
    originalKey = result.key ?? ''
    form.key = originalKey
  } catch (error) {
    if (loadId !== keyLoadId || !props.open) return
    keyLoadError.value = `密钥读取失败：${errorText(error)}`
  } finally {
    if (loadId === keyLoadId) keyLoading.value = false
  }
}

function submit() {
  validationError.value = ''
  const name = form.name.trim()
  const envKey = form.envKey.trim()
  if (!name) {
    validationError.value = '请填写密钥名称。'
    return
  }
  if (category.value === 'env') {
    if (!envKey) {
      validationError.value = '请填写环境变量名。'
      return
    }
    if (!/^[A-Z_][A-Z0-9_]*$/.test(envKey)) {
      validationError.value = '环境变量名只能使用大写字母、数字和下划线，且必须以字母或下划线开头。'
      return
    }
  } else {
    if (form.authType === 'custom-header' && !form.headerName.trim()) {
      validationError.value = '自定义 Header 认证需要填写 Header 名称。'
      return
    }
  }
  if (!editing.value && !form.key) {
    validationError.value = '请填写密钥值。'
    return
  }
  const keyChanged = form.key !== originalKey
  const authChanged = category.value === 'mcp' && editing.value && (
    form.authType !== props.editingKey?.authType
    || (
      form.authType === 'custom-header'
      && form.headerName.trim() !== (props.editingKey?.headerName ?? '')
    )
  )
  if (
    editing.value
    && authChanged
    && !keyChanged
  ) {
    validationError.value = '切换认证方式或 Header 名称时，请重新填写密钥值。'
    return
  }
  emit('submit', {
    name,
    category: category.value,
    ...(category.value === 'mcp'
      ? {
          authType: form.authType,
          headerName: form.authType === 'custom-header'
            ? form.headerName.trim()
            : undefined,
        }
      : { envKey }),
    key: editing.value
      ? (keyChanged ? form.key : undefined)
      : form.key,
    description: form.description.trim(),
  })
}
</script>
