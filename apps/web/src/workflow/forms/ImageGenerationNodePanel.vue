<template>
  <div class="image-generation-panel flex min-w-0 flex-col overflow-x-hidden">
    <section class="border-b border-line px-15px py-13px">
      <div class="flex flex-col gap-6px" data-field-key="modelConnectionId">
        <div class="flex items-center gap-5px">
          <Label>模型连接</Label>
          <span class="text-danger">*</span>
        </div>
        <Select
          :model-value="config.modelConnectionId"
          :disabled="disabled || !modelOptions.length"
          @update:model-value="selectConnection(String($event))"
        >
          <SelectTrigger class="h-35px px-10px text-[12px]">
            <SelectValue
              :placeholder="modelOptions.length ? '选择模型连接' : '暂无可用模型连接'"
            />
          </SelectTrigger>
          <SelectContent>
            <SelectItem
              v-for="option in modelOptions"
              :key="option.value"
              :value="option.value"
            >
              {{ option.label }}
            </SelectItem>
          </SelectContent>
        </Select>
        <p class="m-0 text-[11px] leading-[1.45] text-subtle">
          复用已保存的连接；仅支持 OpenAI 或兼容的自定义连接。
        </p>
        <p v-if="errorFor('modelConnectionId')" class="m-0 text-[12px] text-danger">
          {{ errorFor('modelConnectionId') }}
        </p>
      </div>

      <div class="mt-11px flex min-w-0 flex-col gap-6px" data-field-key="model">
        <div class="flex min-w-0 items-center gap-5px">
          <Label>图像模型</Label>
          <span class="text-danger">*</span>
          <span v-if="modelsLoading" class="truncate text-[11px] text-subtle">
            读取中…
          </span>
        </div>
        <Input
          class="h-32px px-8px font-mono text-[12px]"
          :list="modelListId"
          :model-value="config.model"
          :disabled="disabled"
          placeholder="例如 qwen-image-3.0-pro"
          @update:model-value="updateModel"
          @blur="$emit('flush')"
        />
        <datalist :id="modelListId">
          <option
            v-for="model in imageModelOptions"
            :key="model"
            :value="model"
          />
        </datalist>
        <div
          v-if="imageModelOptions.length"
          class="flex min-w-0 flex-wrap gap-4px"
        >
          <Button
            v-for="model in imageModelOptions.slice(0, 4)"
            :key="model"
            variant="outline"
            size="xs"
            type="button"
            class="max-w-full font-mono text-[10px]"
            :disabled="disabled"
            @click="selectModel(model)"
          >
            {{ model }}
          </Button>
        </div>
        <p class="m-0 text-[11px] leading-[1.45] text-subtle">
          {{ modelHint }}
        </p>
        <p v-if="errorFor('model')" class="m-0 text-[12px] text-danger">
          {{ errorFor('model') }}
        </p>
      </div>
    </section>

    <section class="border-b border-line px-15px py-13px">
      <div class="mb-9px flex items-center justify-between gap-8px">
        <div class="flex min-w-0 items-center gap-5px">
          <MessageSquareText :size="13" class="shrink-0 text-subtle" />
          <span class="text-[12px] font-600 text-muted">提示词</span>
        </div>
        <span class="shrink-0 text-[12px] text-subtle">支持变量</span>
      </div>
      <div class="flex min-w-0 flex-col gap-6px" data-field-key="prompt">
        <div class="flex items-center gap-5px">
          <Label>正向提示词</Label>
          <span class="text-danger">*</span>
        </div>
        <RichTextField
          :model-value="config.prompt"
          :groups="variableGroups"
          :disabled="disabled"
          :max-height="240"
          placeholder="描述画面主体、风格、构图与光线。"
          @update:model-value="updateField('prompt', $event)"
          @blur="$emit('flush')"
        />
        <p v-if="errorFor('prompt')" class="m-0 text-[12px] text-danger">
          {{ errorFor('prompt') }}
        </p>
      </div>
      <div class="mt-11px flex min-w-0 flex-col gap-6px" data-field-key="negativePrompt">
        <Label>负向提示词</Label>
        <RichTextField
          :model-value="config.negativePrompt"
          :groups="variableGroups"
          :disabled="disabled"
          :max-height="180"
          placeholder="描述不希望出现的元素，例如模糊、水印、畸形手指。"
          @update:model-value="updateField('negativePrompt', $event)"
          @blur="$emit('flush')"
        />
      </div>
    </section>

    <section class="border-b border-line px-15px py-13px">
      <div class="mb-9px flex items-center justify-between gap-8px">
        <div class="flex min-w-0 items-center gap-5px">
          <Images :size="13" class="shrink-0 text-subtle" />
          <span class="text-[12px] font-600 text-muted">参考图</span>
          <span class="truncate text-[11px] text-subtle">
            {{ config.referenceImages.length }} / 15
          </span>
        </div>
        <span class="shrink-0 text-[12px] text-subtle">单张 ≤ 20 MB</span>
      </div>

      <div class="flex min-w-0 flex-col gap-7px" data-field-key="referenceImages">
        <div
          v-for="(reference, index) in config.referenceImages"
          :key="reference.id"
          class="flex min-w-0 items-center gap-8px border border-line rounded-6px bg-surface px-8px py-7px"
        >
          <span class="flex h-34px w-34px shrink-0 items-center justify-center overflow-hidden rounded-5px bg-surface-3 text-subtle">
            <img
              v-if="referencePreview(reference)"
              :src="referencePreview(reference)"
              alt=""
              class="h-full w-full object-cover"
            />
            <Images v-else :size="14" />
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            type="button"
            class="order-last"
            title="移除参考图"
            :disabled="disabled"
            @click="removeReference(index)"
          >
            <X :size="13" />
          </Button>
          <div class="min-w-0 flex-1">
            <div class="flex min-w-0 items-center justify-between gap-6px">
              <span class="truncate text-[12px] font-600 text-ink">
                {{ reference.name || referenceLabel(reference) }}
              </span>
              <span class="shrink-0 rounded-3px bg-surface-3 px-4px py-1px text-[10px] text-subtle">
                {{ referenceLabel(reference) }}
              </span>
            </div>
            <p v-if="reference.source === 'upload'" class="mb-0 mt-4px truncate font-mono text-[10px] text-subtle">
              {{ reference.value }}
            </p>
            <VariableValueInput
              v-if="reference.source !== 'upload'"
              class="mt-6px"
              :model-value="reference.value"
              :groups="variableGroups"
              :disabled="disabled"
              :placeholder="reference.source === 'variable' ? '选择图片变量' : 'https://example.com/image.png'"
              @update:model-value="updateReference(index, $event)"
              @blur="$emit('flush')"
            />
          </div>
        </div>
        <p v-if="!config.referenceImages.length" class="m-0 rounded-6px bg-surface-2 px-9px py-10px text-center text-[11px] text-subtle">
          尚未添加参考图
        </p>
      </div>

      <input
        ref="fileInput"
        class="hidden"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        @change="onReferenceUpload"
      />
      <div class="mt-8px flex flex-wrap items-center gap-6px">
        <Button
          variant="outline"
          size="xs"
          type="button"
          :disabled="disabled || uploading || !services?.uploadFile"
          @click="fileInput?.click()"
        >
          <ImagePlus :size="12" />
          上传图片
        </Button>
        <Button
          variant="outline"
          size="xs"
          type="button"
          :disabled="disabled || atReferenceLimit"
          @click="addReference('url')"
        >
          <Link2 :size="12" />
          添加 URL
        </Button>
        <Button
          variant="outline"
          size="xs"
          type="button"
          :disabled="disabled || atReferenceLimit"
          @click="addReference('variable')"
        >
          <Braces :size="12" />
          添加变量
        </Button>
      </div>
      <p v-if="errorFor('referenceImages')" class="m-0 mt-6px text-[12px] text-danger">
        {{ errorFor('referenceImages') }}
      </p>
    </section>

    <section class="border-b border-line px-15px py-13px">
      <div class="mb-10px flex items-center gap-5px">
        <Settings2 :size="13" class="shrink-0 text-subtle" />
        <span class="text-[12px] font-600 text-muted">输出设置</span>
      </div>

      <div class="flex min-w-0 flex-col gap-6px" data-field-key="sizeMode">
        <Label>尺寸模式</Label>
        <div class="grid grid-cols-2 gap-2px rounded-6px border border-line bg-surface-2 p-2px">
          <Button
            v-for="mode in sizeModes"
            :key="mode.value"
            type="button"
            variant="unstyled"
            class="h-27px min-w-0 rounded-4px border-0 bg-transparent px-7px text-[12px] text-subtle"
            :class="config.sizeMode === mode.value ? 'bg-surface font-600 text-primary shadow-sm' : ''"
            :disabled="disabled"
            @click="updateField('sizeMode', mode.value, true)"
          >
            {{ mode.label }}
          </Button>
        </div>
      </div>

      <div v-if="config.sizeMode === 'ratio'" class="mt-10px flex min-w-0 flex-col gap-6px" data-field-key="aspectRatio">
        <Label>图片比例</Label>
        <div class="grid grid-cols-3 gap-2px rounded-6px border border-line bg-surface-2 p-2px">
          <Button
            v-for="ratio in aspectRatios"
            :key="ratio"
            type="button"
            variant="unstyled"
            class="h-27px min-w-0 rounded-4px border-0 bg-transparent px-4px font-mono text-[12px] text-subtle"
            :class="config.aspectRatio === ratio ? 'bg-surface font-600 text-primary shadow-sm' : ''"
            :disabled="disabled"
            @click="updateField('aspectRatio', ratio, true)"
          >
            {{ ratio }}
          </Button>
        </div>
      </div>

      <div v-else class="mt-10px grid gap-8px" style="grid-template-columns: repeat(2, minmax(0, 1fr))">
        <div class="flex min-w-0 flex-col gap-6px" data-field-key="width">
          <Label>宽度</Label>
          <Input
            class="h-32px px-8px font-mono text-[12px]"
            type="number"
            :model-value="String(config.width)"
            :min="64"
            :max="8192"
            :step="16"
            :disabled="disabled"
            @update:model-value="updateField('width', Number($event))"
            @blur="$emit('flush')"
          />
          <p v-if="errorFor('width')" class="m-0 text-[11px] text-danger">{{ errorFor('width') }}</p>
        </div>
        <div class="flex min-w-0 flex-col gap-6px" data-field-key="height">
          <Label>高度</Label>
          <Input
            class="h-32px px-8px font-mono text-[12px]"
            type="number"
            :model-value="String(config.height)"
            :min="64"
            :max="8192"
            :step="16"
            :disabled="disabled"
            @update:model-value="updateField('height', Number($event))"
            @blur="$emit('flush')"
          />
          <p v-if="errorFor('height')" class="m-0 text-[11px] text-danger">{{ errorFor('height') }}</p>
        </div>
      </div>

      <div class="mt-10px flex min-w-0 flex-col gap-6px" data-field-key="resolution">
        <Label>分辨率</Label>
        <div class="grid grid-cols-3 gap-2px rounded-6px border border-line bg-surface-2 p-2px">
          <Button
            v-for="item in resolutions"
            :key="item"
            type="button"
            variant="unstyled"
            class="h-27px min-w-0 rounded-4px border-0 bg-transparent px-4px font-mono text-[12px] text-subtle"
            :class="config.resolution === item ? 'bg-surface font-600 text-primary shadow-sm' : ''"
            :disabled="disabled"
            @click="updateField('resolution', item, true)"
          >
            {{ item }}
          </Button>
        </div>
      </div>

      <div class="mt-10px flex min-w-0 flex-col gap-6px" data-field-key="quality">
        <Label>质量</Label>
        <div class="grid grid-cols-4 gap-2px rounded-6px border border-line bg-surface-2 p-2px">
          <Button
            v-for="item in qualities"
            :key="item.value"
            type="button"
            variant="unstyled"
            class="h-27px min-w-0 rounded-4px border-0 bg-transparent px-2px text-[12px] text-subtle"
            :class="config.quality === item.value ? 'bg-surface font-600 text-primary shadow-sm' : ''"
            :disabled="disabled"
            @click="updateField('quality', item.value, true)"
          >
            {{ item.label }}
          </Button>
        </div>
      </div>

      <div class="mt-10px grid gap-8px" style="grid-template-columns: repeat(2, minmax(0, 1fr))">
        <div class="flex min-w-0 flex-col gap-6px" data-field-key="count">
          <Label>生成数量</Label>
          <Input
            class="h-32px px-8px font-mono text-[12px]"
            type="number"
            :model-value="String(config.count)"
            :min="1"
            :max="15"
            :step="1"
            :disabled="disabled"
            @update:model-value="updateField('count', Number($event))"
            @blur="$emit('flush')"
          />
          <p v-if="errorFor('count')" class="m-0 text-[11px] text-danger">{{ errorFor('count') }}</p>
        </div>
        <div class="flex min-w-0 flex-col gap-6px" data-field-key="seed">
          <Label>随机种子</Label>
          <Input
            class="h-32px px-8px font-mono text-[12px]"
            type="number"
            :model-value="config.seed === null ? '' : String(config.seed)"
            :min="0"
            :max="2147483647"
            :step="1"
            :disabled="disabled"
            placeholder="随机"
            @update:model-value="updateSeed"
            @blur="$emit('flush')"
          />
          <p v-if="errorFor('seed')" class="m-0 text-[11px] text-danger">{{ errorFor('seed') }}</p>
        </div>
      </div>

      <div class="mt-11px flex items-center justify-between gap-12px" data-field-key="watermark">
        <div class="min-w-0">
          <Label>水印</Label>
          <p class="mb-0 mt-3px text-[11px] leading-1.45 text-subtle">
            仅对支持水印参数的兼容连接生效。
          </p>
        </div>
        <Switch
          :model-value="config.watermark"
          :disabled="disabled"
          @update:model-value="updateField('watermark', Boolean($event), true)"
        />
      </div>
    </section>

    <section class="border-b border-line px-15px py-13px">
      <div class="mb-10px flex items-center gap-5px">
        <Timer :size="13" class="shrink-0 text-subtle" />
        <span class="text-[12px] font-600 text-muted">高级设置</span>
      </div>
      <div class="grid gap-8px" style="grid-template-columns: repeat(2, minmax(0, 1fr))">
        <div class="flex min-w-0 flex-col gap-6px" data-field-key="timeoutMs">
          <Label>超时（秒）</Label>
          <Input
            class="h-32px px-8px font-mono text-[12px]"
            type="number"
            :model-value="String(timeoutSeconds)"
            :min="1"
            :max="900"
            :step="1"
            :disabled="disabled"
            @update:model-value="updateTimeout"
            @blur="$emit('flush')"
          />
          <p v-if="errorFor('timeoutMs')" class="m-0 text-[11px] text-danger">{{ errorFor('timeoutMs') }}</p>
        </div>
        <div class="flex min-w-0 flex-col gap-6px" data-field-key="retryCount">
          <Label>失败重试</Label>
          <div class="grid grid-cols-2 gap-2px rounded-6px border border-line bg-surface-2 p-2px">
            <Button
              v-for="item in retryOptions"
              :key="item.value"
              type="button"
              variant="unstyled"
              class="h-27px min-w-0 rounded-4px border-0 bg-transparent px-4px text-[12px] text-subtle"
              :class="config.retryCount === item.value ? 'bg-surface font-600 text-primary shadow-sm' : ''"
              :disabled="disabled"
              @click="updateField('retryCount', item.value, true)"
            >
              {{ item.label }}
            </Button>
          </div>
          <p v-if="errorFor('retryCount')" class="m-0 text-[11px] text-danger">{{ errorFor('retryCount') }}</p>
        </div>
      </div>
    </section>

    <section class="px-15px py-13px">
      <div class="mb-9px flex items-center gap-5px">
        <ImageIcon :size="13" class="shrink-0 text-subtle" />
        <span class="text-[12px] font-600 text-muted">输出预览</span>
      </div>
      <div v-if="nodeRun?.error" class="rounded-6px bg-danger-soft p-9px text-danger">
        <strong class="font-mono text-[11px]">{{ nodeRun.error.code }}</strong>
        <p class="mb-0 mt-4px text-[11px] leading-1.45">{{ nodeRun.error.message }}</p>
      </div>
      <div
        v-else-if="outputImages.length"
        class="grid min-w-0 gap-8px"
        style="grid-template-columns: repeat(2, minmax(0, 1fr))"
      >
        <figure
          v-for="image in outputImages"
          :key="image.key"
          class="m-0 min-w-0 overflow-hidden border border-line rounded-6px bg-surface-2"
        >
          <img
            :src="image.url"
            :alt="image.name"
            class="block aspect-square w-full object-cover"
            loading="lazy"
          />
          <figcaption class="truncate px-7px py-5px text-[10px] text-subtle">
            {{ image.name }}{{ image.dimension ? ` · ${image.dimension}` : '' }}
          </figcaption>
        </figure>
      </div>
      <p v-else class="m-0 rounded-6px bg-surface-2 px-9px py-12px text-center text-[11px] text-subtle">
        运行节点后在这里查看生成图片。
      </p>
    </section>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  ref,
  watch,
} from 'vue'
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@ai-reflow/ui'
import {
  Braces,
  Image as ImageIcon,
  ImagePlus,
  Images,
  Link2,
  MessageSquareText,
  Settings2,
  Timer,
  X,
} from 'lucide-vue-next'
import VariableValueInput from '@/components/variables/VariableValueInput.vue'
import { buildWorkflowVariableGroups } from '@/components/variables'
import type {
  DesignerServices,
  NodeRun,
  SelectOption,
  WorkflowDefinition,
  WorkflowNode,
} from '@/shared/types'
import RichTextField from './RichTextField.vue'
import {
  chooseImageModel,
  isImageModelId,
  normalizeImageGenerationNodeConfig,
  validateImageGenerationNodeConfig,
  type ImageGenerationReference,
} from './imageGenerationNodeConfig'
import { visibleFieldError } from './validationErrors'

const MAX_REFERENCE_BYTES = 20 * 1024 * 1024
const MAX_REFERENCE_IMAGES = 15
const ACCEPTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

const props = withDefaults(defineProps<{
  node: WorkflowNode
  definition: WorkflowDefinition
  services?: DesignerServices
  disabled?: boolean
  errors?: Array<{ field?: string; message: string }>
  nodeRun?: NodeRun
}>(), {
  services: undefined,
  disabled: false,
  errors: () => [],
  nodeRun: undefined,
})

const emit = defineEmits<{
  'update-config': [
    nodeId: string,
    config: Record<string, unknown>,
    fieldKey: string,
  ]
  flush: []
}>()

const sizeModes = [
  { value: 'ratio', label: '比例' },
  { value: 'custom', label: '自定义' },
] as const
const aspectRatios = ['1:1', '4:3', '3:4', '16:9', '9:16'] as const
const resolutions = ['1K', '2K', '4K'] as const
const qualities = [
  { value: 'auto', label: '自动' },
  { value: 'low', label: '低' },
  { value: 'medium', label: '中' },
  { value: 'high', label: '高' },
] as const
const retryOptions = [
  { value: 0, label: '不重试' },
  { value: 1, label: '重试 1 次' },
] as const

const modelOptions = ref<SelectOption[]>([])
const connectionModels = ref<string[]>([])
const modelsLoading = ref(false)
const modelsError = ref('')
const uploading = ref(false)
const fileInput = ref<HTMLInputElement>()
let modelLoadToken = 0

const config = computed(() => normalizeImageGenerationNodeConfig(props.node.config))
const localErrors = computed(() =>
  validateImageGenerationNodeConfig(props.node.config),
)
const variableGroups = computed(() =>
  buildWorkflowVariableGroups(props.definition, props.node.id),
)
const timeoutSeconds = computed(() => Math.round(config.value.timeoutMs / 1000))
const modelListId = computed(() => `image-model-options-${props.node.id}`)
const imageModelOptions = computed(() =>
  connectionModels.value.filter(isImageModelId),
)
const modelHint = computed(() => {
  if (modelsLoading.value) return '正在读取该连接可用的图像模型。'
  if (modelsError.value) {
    return '模型列表读取失败，可直接填写供应商支持的图片模型 ID。'
  }
  if (imageModelOptions.value.length) {
    return `已发现 ${imageModelOptions.value.length} 个图像模型，可直接选择或手动修改。`
  }
  return '填写供应商实际支持的图片模型 ID。'
})
const atReferenceLimit = computed(
  () =>
    config.value.referenceImages.length >= MAX_REFERENCE_IMAGES
    || config.value.referenceImages.length + config.value.count > MAX_REFERENCE_IMAGES,
)
const outputImages = computed(() => {
  const output = props.nodeRun?.output
  if (!output || typeof output !== 'object' || Array.isArray(output)) return []
  const data = (output as Record<string, unknown>).data
  if (!Array.isArray(data)) return []
  return data.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return []
    const record = item as Record<string, unknown>
    if (typeof record.url !== 'string' || !record.url) return []
    const width = typeof record.width === 'number' ? record.width : undefined
    const height = typeof record.height === 'number' ? record.height : undefined
    return [{
      key: typeof record.id === 'string' ? record.id : `${record.url}-${index}`,
      url: imageSrc(record.url),
      name: typeof record.name === 'string' ? record.name : `图片 ${index + 1}`,
      dimension: width && height ? `${width}x${height}` : '',
    }]
  })
})

watch(
  () => props.services,
  async (services) => {
    if (!services?.loadModelOptions) return
    try {
      modelOptions.value = await services.loadModelOptions()
    } catch (error) {
      services.notify?.(
        'error',
        error instanceof Error ? error.message : '模型连接加载失败。',
      )
    }
  },
  { immediate: true },
)

watch(
  [() => props.services, () => config.value.modelConnectionId],
  ([services, connectionId]) => {
    void loadConnectionModels(services, connectionId)
  },
  { immediate: true },
)

/**
 * 切换连接时清空旧模型，随后从新连接自动推荐图像模型。
 * @param connectionId 新模型连接 ID。
 */
function selectConnection(connectionId: string) {
  if (props.disabled || connectionId === config.value.modelConnectionId) return
  emit('update-config', props.node.id, {
    ...props.node.config,
    modelConnectionId: connectionId,
    model: '',
  }, 'modelConnectionId')
  emit('flush')
}

/**
 * 写入用户手动输入或选择的图像模型。
 * @param value 模型标识。
 */
function updateModel(value: unknown) {
  updateField('model', String(value))
}

/**
 * 选择推荐模型并立即保存。
 * @param model 模型标识。
 */
function selectModel(model: string) {
  updateField('model', model, true)
}

/**
 * 读取连接可用模型，并优先回填默认图像模型。
 * @param services 设计器服务。
 * @param connectionId 当前模型连接 ID。
 */
async function loadConnectionModels(
  services: DesignerServices | undefined,
  connectionId: string,
) {
  const token = ++modelLoadToken
  connectionModels.value = []
  modelsError.value = ''
  if (!connectionId || !services?.loadConnectionModels) return
  modelsLoading.value = true
  try {
    const result = await services.loadConnectionModels(connectionId)
    if (token !== modelLoadToken) return
    connectionModels.value = result.models
    if (config.value.model) return
    const recommended = chooseImageModel(
      result.models,
      result.defaultModel ?? '',
    )
    if (recommended) updateField('model', recommended, true)
  } catch (error) {
    if (token !== modelLoadToken) return
    modelsError.value = error instanceof Error ? error.message : '模型列表读取失败。'
  } finally {
    if (token === modelLoadToken) modelsLoading.value = false
  }
}

/**
 * 更新图像生成节点配置字段。
 * @param key 字段键。
 * @param value 新值。
 * @param flushNow 是否立即提交草稿。
 */
function updateField(key: string, value: unknown, flushNow = false) {
  if (props.disabled) return
  emit('update-config', props.node.id, {
    ...props.node.config,
    [key]: value,
  }, key)
  if (flushNow) emit('flush')
}

/**
 * 新增一条 URL 或变量参考图。
 * @param source 参考图来源。
 */
function addReference(source: 'url' | 'variable') {
  if (atReferenceLimit.value) {
    notify('warn', '参考图数量与生成数量合计不能超过 15。')
    return
  }
  updateField('referenceImages', [
    ...config.value.referenceImages,
    {
      id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      source,
      value: '',
    },
  ], true)
}

/**
 * 更新参考图地址。
 * @param index 参考图下标。
 * @param value 新地址或变量。
 */
function updateReference(index: number, value: unknown) {
  updateField(
    'referenceImages',
    config.value.referenceImages.map((reference, current) =>
      current === index ? { ...reference, value: String(value) } : reference
    ),
  )
}

/**
 * 移除参考图。
 * @param index 参考图下标。
 */
function removeReference(index: number) {
  updateField(
    'referenceImages',
    config.value.referenceImages.filter((_, current) => current !== index),
    true,
  )
}

/**
 * 校验并上传本地参考图。
 * @param event 文件输入事件。
 */
async function onReferenceUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
    notify('error', '仅支持 PNG、JPEG、WebP 或 GIF 图片。')
    return
  }
  if (file.size > MAX_REFERENCE_BYTES) {
    notify('error', '单张参考图不能超过 20 MB。')
    return
  }
  if (atReferenceLimit.value) {
    notify('warn', '参考图数量与生成数量合计不能超过 15。')
    return
  }
  if (!props.services?.uploadFile) {
    notify('error', '当前环境未接入文件上传。')
    return
  }
  uploading.value = true
  try {
    const uploaded = await props.services.uploadFile(file)
    const url = uploaded.url || `/api/files/${uploaded.id}`
    updateField('referenceImages', [
      ...config.value.referenceImages,
      {
        id: `ref_${uploaded.id}`,
        source: 'upload',
        value: url,
        url,
        name: uploaded.name,
        mime: uploaded.mime,
        size: uploaded.size,
      },
    ], true)
  } catch (error) {
    notify(
      'error',
      error instanceof Error ? error.message : '参考图上传失败。',
    )
  } finally {
    uploading.value = false
  }
}

/**
 * 将超时秒数写回毫秒配置。
 * @param value 输入秒数。
 */
function updateTimeout(value: unknown) {
  const seconds = Number(value)
  if (!Number.isFinite(seconds)) return
  updateField('timeoutMs', Math.round(seconds * 1000))
}

/**
 * 把空种子写为 null。
 * @param value 输入值。
 */
function updateSeed(value: unknown) {
  const text = String(value ?? '').trim()
  updateField('seed', text ? Number(text) : null)
}

/**
 * 读取字段校验错误。
 * @param field 字段键。
 * @returns 首条错误文本。
 */
function errorFor(field: string) {
  return visibleFieldError(props.errors, field) || localErrors.value[field] || ''
}

/**
 * 生成参考图缩略图地址。
 * @param reference 参考图配置。
 * @returns 可展示地址或空字符串。
 */
function referencePreview(reference: ImageGenerationReference) {
  if (reference.source === 'variable') return ''
  const value = reference.source === 'upload'
    ? reference.url || reference.value
    : reference.value
  return imageSrc(value)
}

/**
 * 参考图来源标签。
 * @param reference 参考图配置。
 * @returns 中文来源标签。
 */
function referenceLabel(reference: ImageGenerationReference) {
  if (reference.source === 'upload') return '上传'
  if (reference.source === 'variable') return '变量'
  return 'URL'
}

/**
 * 只允许同源受控地址、HTTPS 与 data 图片用于预览。
 * @param value 原始地址。
 * @returns 可安全放入 img 的地址。
 */
function imageSrc(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('/api/files/')) return trimmed
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:image/')) {
    return trimmed
  }
  return ''
}

function notify(level: 'info' | 'warn' | 'error', message: string) {
  props.services?.notify?.(level, message)
}
</script>
