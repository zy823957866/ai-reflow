<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent class="w-[min(620px,calc(100vw-28px))]">
      <DialogTitle class="m-0 text-[17px] font-700">{{ title }}</DialogTitle>
      <DialogDescription class="mb-[13px] mt-1.5 text-[12px] leading-[1.6] text-subtle">
        API Key 使用 AES-256-GCM 加密保存，仅编辑表单回显与服务端调用时解密。
      </DialogDescription>

      <form class="flex flex-col gap-[11px]" @submit.prevent="submit">
        <div class="grid grid-cols-2 gap-[9px] max-[620px]:grid-cols-1">
          <div class="flex flex-col gap-[7px]">
            <Label for="model-connection-name">名称</Label>
            <Input
              id="model-connection-name"
              v-model="form.name"
              placeholder="例如：OpenAI 生产"
              :disabled="submitting"
            />
          </div>
          <div class="flex flex-col gap-[7px]">
            <Label>Provider</Label>
            <Select v-model="form.provider">
              <SelectTrigger aria-label="Provider" :disabled="submitting">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="provider in MODEL_PROVIDERS" :key="provider" :value="provider">
                  {{ providerLabel(provider) }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div class="flex flex-col gap-[7px]">
          <div class="flex items-center justify-between gap-2">
            <Label for="model-connection-api-key">API Key</Label>
            <span v-if="isEdit && connection?.hasApiKey" class="text-[11px] text-success">已保存</span>
          </div>
          <div class="flex gap-1.5">
            <Input
              id="model-connection-api-key"
              v-model="form.apiKey"
              :type="showApiKey ? 'text' : 'password'"
              :disabled="submitting || clearApiKey || apiKeyLoading"
              :placeholder="apiKeyPlaceholder"
              autocomplete="off"
            />
            <Button
              variant="outline"
              size="icon"
              type="button"
              class="shrink-0"
              :disabled="apiKeyLoading"
              :title="showApiKey ? '隐藏 API Key' : '显示 API Key'"
              @click="showApiKey = !showApiKey"
            >
              <EyeOff v-if="showApiKey" :size="14" />
              <Eye v-else :size="14" />
            </Button>
          </div>
          <label v-if="isEdit && connection?.hasApiKey" class="flex w-fit cursor-pointer items-center gap-1.5 text-[12px] text-muted">
            <Checkbox v-model="clearApiKey" :disabled="submitting" />
            删除已保存的 API Key
          </label>
          <span class="text-[11px] leading-[1.55] text-subtle">{{ apiKeyHint }}</span>
        </div>

        <div class="flex flex-col gap-[7px]">
          <Label for="model-connection-base-url">Base URL（可选）</Label>
          <Input
            id="model-connection-base-url"
            v-model="form.baseUrl"
            placeholder="留空使用 provider 默认地址"
            :disabled="submitting"
          />
        </div>

        <div class="grid grid-cols-2 gap-[9px] max-[620px]:grid-cols-1">
          <div class="flex flex-col gap-[7px]">
            <Label for="model-connection-model">默认模型</Label>
            <div class="flex gap-1.5" @focusout="handleModelFocusOut">
              <div ref="modelFieldRef" class="relative min-w-0 flex-1">
                <Input
                  id="model-connection-model"
                  v-model="form.model"
                  placeholder="gpt-4.1-mini"
                  :disabled="submitting"
                  role="combobox"
                  aria-autocomplete="list"
                  :aria-expanded="modelOptionsOpen"
                  aria-controls="model-option-list"
                  @focus="openModelOptions"
                  @input="handleModelInput"
                  @keydown="handleModelKeydown"
                />
                <ul
                  v-if="modelOptionsOpen"
                  id="model-option-list"
                  role="listbox"
                  class="absolute inset-x-0 z-[90] max-h-[220px] overflow-y-auto rounded-[7px] border border-line bg-surface p-1 shadow-[0_12px_32px_rgba(20,24,38,0.14)]"
                  :class="modelOptionsPlacement === 'top' ? 'bottom-[calc(100%+4px)]' : 'top-[calc(100%+4px)]'"
                >
                  <li v-if="!filteredModelOptions.length" class="px-2 py-2 text-[12px] text-subtle">
                    没有匹配的模型
                  </li>
                  <li v-for="(option, index) in filteredModelOptions" :key="option">
                    <Button
                      variant="unstyled"
                      type="button"
                      role="option"
                      :aria-selected="option === form.model"
                      class="flex w-full items-center rounded-[5px] px-2 py-1.5 text-left font-mono text-[12px] text-ink"
                      :class="index === activeModelIndex ? 'bg-[var(--surface-2)]' : 'hover:bg-[var(--surface-2)]'"
                      @mousedown.prevent="selectModel(option)"
                    >
                      <span class="truncate">{{ option }}</span>
                      <Check v-if="option === form.model" :size="12" class="ml-auto shrink-0 text-primary" />
                    </Button>
                  </li>
                </ul>
              </div>
              <Button
                variant="outline"
                size="icon"
                type="button"
                class="shrink-0"
                :disabled="submitting || fetchingModels"
                :title="fetchingModels ? '正在拉取模型…' : '拉取供应商可用模型'"
                aria-label="拉取供应商可用模型"
                @click="fetchModels"
              >
                <LoaderCircle v-if="fetchingModels" :size="14" class="animate-spin" />
                <RefreshCw v-else :size="14" />
              </Button>
            </div>
            <span v-if="modelFetchHint" class="text-[11px] leading-[1.55] text-subtle">{{ modelFetchHint }}</span>
          </div>
          <div class="flex flex-col gap-[7px]">
            <Label for="model-connection-context">上下文窗口</Label>
            <Input
              id="model-connection-context"
              v-model.number="form.contextWindow"
              type="number"
              min="0"
              step="1024"
              :disabled="submitting"
            />
          </div>
        </div>

        <div v-if="displayError" role="alert" class="flex items-center gap-1.5 rounded-[6px] bg-danger-soft p-2 text-[12px] text-danger">
          <CircleAlert :size="14" /> {{ displayError }}
        </div>
      </form>

      <DialogFooter class="mt-5">
        <DialogClose as-child>
          <Button variant="outline" type="button" :disabled="submitting">取消</Button>
        </DialogClose>
        <Button :disabled="submitting" @click="submit">{{ submitLabel }}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  Button,
  Checkbox,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ai-reflow/ui'
import { Check, CircleAlert, Eye, EyeOff, LoaderCircle, RefreshCw } from 'lucide-vue-next'
import {
  discoverModelConnection,
  revealModelConnectionApiKey,
  type ModelConnectionFormValue,
  type ModelConnectionItem,
} from '../api'
import {
  MODEL_CONNECTION_DEFAULTS,
  MODEL_PROVIDERS,
  errorText,
  providerLabel,
} from '../utils'

const props = defineProps<{
  open: boolean
  connection: ModelConnectionItem | null
  submitting: boolean
  error: string
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  submit: [value: ModelConnectionFormValue]
}>()

const form = reactive({
  name: '',
  provider: MODEL_CONNECTION_DEFAULTS.provider as string,
  baseUrl: '',
  model: MODEL_CONNECTION_DEFAULTS.model as string,
  contextWindow: MODEL_CONNECTION_DEFAULTS.contextWindow as number,
  apiKey: '',
})
const showApiKey = ref(false)
const clearApiKey = ref(false)
const apiKeyLoading = ref(false)
const localError = ref('')
const modelOptions = ref<string[]>([])
const modelOptionsOpen = ref(false)
const modelOptionsShowAll = ref(false)
const modelOptionsPlacement = ref<'bottom' | 'top'>('bottom')
const modelFieldRef = ref<HTMLElement | null>(null)
const fetchingModels = ref(false)
const modelFetchHint = ref('')
const activeModelIndex = ref(-1)
let apiKeyLoadId = 0
let originalApiKey = ''

const isEdit = computed(() => Boolean(props.connection))
const title = computed(() => (isEdit.value ? '编辑模型连接' : '新增模型连接'))
const displayError = computed(() => localError.value || props.error)
const apiKeyPlaceholder = computed(() => {
  if (!isEdit.value) return 'sk-…'
  if (apiKeyLoading.value) return '正在读取已保存的 API Key…'
  return props.connection?.hasApiKey ? '留空保留现有 API Key' : '输入新的 API Key'
})
const apiKeyHint = computed(() => {
  if (clearApiKey.value) return '保存后将删除已加密的 API Key，并回退服务端环境变量。'
  if (isEdit.value && props.connection?.hasApiKey) return '可直接修改；清空输入不会删除密钥，删除请勾选下方选项。'
  return '留空时回退服务端环境变量 AI_REFLOW_MODEL_API_KEY / OPENAI_API_KEY。'
})
const submitLabel = computed(() => {
  if (props.submitting) return '保存中…'
  return isEdit.value ? '保存并测试' : '创建并测试'
})
const filteredModelOptions = computed(() => {
  const keyword = modelOptionsShowAll.value ? '' : form.model.trim().toLowerCase()
  const options = keyword
    ? modelOptions.value.filter((option) => option.toLowerCase().includes(keyword))
    : modelOptions.value
  return options
})

watch(
  () => [props.open, props.connection] as const,
  ([open, connection]) => {
    if (!open) return
    form.name = connection?.name ?? ''
    form.provider = connection?.provider ?? MODEL_CONNECTION_DEFAULTS.provider
    form.baseUrl = connection && connection.baseUrl !== 'provider default' ? connection.baseUrl : ''
    form.model = connection?.model ?? MODEL_CONNECTION_DEFAULTS.model
    form.contextWindow = connection?.contextWindow ?? MODEL_CONNECTION_DEFAULTS.contextWindow
    form.apiKey = ''
    showApiKey.value = false
    clearApiKey.value = false
    localError.value = ''
    modelOptions.value = []
    modelOptionsOpen.value = false
    modelOptionsShowAll.value = false
    modelFetchHint.value = ''
    activeModelIndex.value = -1
    void loadStoredApiKey(connection)
  },
  { immediate: true },
)

/**
 * 编辑时读取已保存的 API Key 并回显到表单。
 *
 * @param connection 当前编辑连接；新建或外部凭据时不读取。
 */
async function loadStoredApiKey(connection: ModelConnectionItem | null) {
  const loadId = ++apiKeyLoadId
  originalApiKey = ''
  form.apiKey = ''
  apiKeyLoading.value = false
  if (!connection?.hasApiKey || connection.secretRef) return
  apiKeyLoading.value = true
  try {
    const result = await revealModelConnectionApiKey({
      provider: connection.provider,
      id: connection.id,
    })
    if (loadId !== apiKeyLoadId || !props.open) return
    originalApiKey = result.apiKey ?? ''
    form.apiKey = originalApiKey
  } catch (error) {
    if (loadId !== apiKeyLoadId || !props.open) return
    localError.value = `API Key 读取失败：${errorText(error)}`
  } finally {
    if (loadId === apiKeyLoadId) apiKeyLoading.value = false
  }
}

/**
 * 根据弹窗剩余空间决定模型下拉向上还是向下展开。
 */
function placeModelOptions() {
  const field = modelFieldRef.value
  const input = field?.querySelector('input')
  const dialog = field?.closest<HTMLElement>('[role="dialog"]')
  if (!field || !input || !dialog) return
  const inputRect = input.getBoundingClientRect()
  const dialogRect = dialog.getBoundingClientRect()
  const spaceBelow = dialogRect.bottom - inputRect.bottom
  const spaceAbove = inputRect.top - dialogRect.top
  modelOptionsPlacement.value =
    spaceBelow < 236 && spaceAbove > spaceBelow ? 'top' : 'bottom'
}

/**
 * 展开已拉取的模型选项。
 */
function openModelOptions() {
  if (!modelOptions.value.length) return
  modelOptionsShowAll.value = true
  placeModelOptions()
  modelOptionsOpen.value = true
  const selectedIndex = filteredModelOptions.value.findIndex(
    (option) => option === form.model,
  )
  activeModelIndex.value = Math.max(0, selectedIndex)
}

/**
 * 输入模型名时保持下拉可见并重置键盘高亮。
 */
function handleModelInput() {
  modelFetchHint.value = ''
  modelOptionsShowAll.value = false
  activeModelIndex.value = 0
  modelOptionsOpen.value = modelOptions.value.length > 0
}

/**
 * 支持方向键、回车和 Esc 操作模型下拉。
 *
 * @param event 输入框键盘事件。
 */
function handleModelKeydown(event: KeyboardEvent) {
  const options = filteredModelOptions.value
  if (event.key === 'ArrowDown') {
    if (!options.length) return
    event.preventDefault()
    if (!modelOptionsOpen.value) placeModelOptions()
    modelOptionsOpen.value = true
    activeModelIndex.value = Math.min(activeModelIndex.value + 1, options.length - 1)
    return
  }
  if (event.key === 'ArrowUp') {
    if (!options.length) return
    event.preventDefault()
    if (!modelOptionsOpen.value) placeModelOptions()
    modelOptionsOpen.value = true
    activeModelIndex.value = Math.max(activeModelIndex.value - 1, 0)
    return
  }
  if (event.key === 'Enter' && modelOptionsOpen.value && activeModelIndex.value >= 0) {
    event.preventDefault()
    selectModel(options[activeModelIndex.value])
    return
  }
  if (event.key === 'Escape') {
    modelOptionsOpen.value = false
  }
}

/**
 * 焦点离开模型选择区域时收起下拉。
 *
 * @param event 焦点移出事件。
 */
function handleModelFocusOut(event: FocusEvent) {
  const container = event.currentTarget as HTMLElement
  const next = event.relatedTarget
  if (next instanceof Node && container.contains(next)) return
  modelOptionsOpen.value = false
}

/**
 * 选中下拉中的模型。
 *
 * @param option 模型标识。
 */
function selectModel(option: string) {
  form.model = option
  modelOptionsOpen.value = false
  activeModelIndex.value = -1
}

/**
 * 使用当前表单中的 Provider、Base URL 与 API Key 拉取模型列表。
 */
async function fetchModels() {
  if (fetchingModels.value) return
  const provider = form.provider
  const baseUrl = form.baseUrl.trim() || null
  const apiKey = form.apiKey.trim() || undefined
  const id =
    props.connection &&
    props.connection.provider === provider &&
    !clearApiKey.value
      ? props.connection.id
      : undefined
  fetchingModels.value = true
  modelFetchHint.value = ''
  localError.value = ''
  try {
    const result = await discoverModelConnection({
      provider,
      ...(id ? { id } : {}),
      ...(baseUrl ? { baseUrl } : {}),
      ...(apiKey ? { apiKey } : {}),
    })
    if (form.provider !== provider) return
    modelOptions.value = result.models
    modelOptionsShowAll.value = true
    placeModelOptions()
    modelOptionsOpen.value = true
    const selectedIndex = result.models.findIndex((option) => option === form.model)
    activeModelIndex.value = Math.max(0, selectedIndex)
    modelFetchHint.value = `已获取 ${result.models.length} 个可用模型`
  } catch (error) {
    modelOptions.value = []
    modelOptionsOpen.value = false
    localError.value = errorText(error)
  } finally {
    fetchingModels.value = false
  }
}

/**
 * 校验表单并把新增或编辑参数交给页面。
 */
function submit() {
  localError.value = ''
  if (!form.name.trim() || !form.model.trim()) {
    localError.value = '名称与默认模型必填。'
    return
  }
  const apiKey = form.apiKey.trim()
  emit('submit', {
    name: form.name.trim(),
    provider: form.provider,
    baseUrl: form.baseUrl.trim() || null,
    defaultModel: form.model.trim(),
    contextWindow: form.contextWindow,
    ...(clearApiKey.value
      ? { clearApiKey: true }
      : apiKey && apiKey !== originalApiKey
        ? { apiKey }
        : {}),
  })
}
</script>
