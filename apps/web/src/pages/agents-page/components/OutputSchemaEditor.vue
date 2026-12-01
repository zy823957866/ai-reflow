<template>
  <div class="space-y-2.5">
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-1.5">
        <Braces :size="13" class="shrink-0 text-subtle" />
        <strong class="text-[12px] font-600 text-ink">输出结构</strong>
      </div>
      <div class="grid grid-cols-2 rounded-[6px] border border-line bg-[var(--surface-2)] p-0.5">
        <Button
          v-for="item in views"
          :key="item.value"
          variant="unstyled"
          type="button"
          class="h-7 rounded-[4px] border-0 px-2.5 text-[12px]"
          :class="view === item.value
            ? 'bg-surface font-600 text-ink shadow-sm'
            : 'bg-transparent text-subtle'"
          @click="switchView(item.value)"
        >
          {{ item.label }}
        </Button>
      </div>
    </div>

    <div
      v-if="advancedMessage && view === 'json'"
      class="flex items-start gap-2 rounded-[6px] border border-warning/30 bg-warning-soft px-2.5 py-2 text-[12px] leading-[1.5] text-warning"
    >
      <CircleAlert :size="13" class="mt-0.5 shrink-0" />
      <span class="min-w-0 flex-1">{{ advancedMessage }}</span>
    </div>

    <template v-if="view === 'fields'">
      <div class="overflow-hidden rounded-[7px] border border-line">
        <div class="grid grid-cols-[minmax(0,1fr)_92px_44px] gap-2 border-b border-line bg-[var(--surface-2)] px-2.5 py-2 text-[12px] text-subtle">
          <span>字段</span>
          <span>类型</span>
          <span class="text-center">必填</span>
        </div>

        <div
          v-for="row in rows"
          :key="row.key"
          class="border-b border-line last:border-b-0"
        >
          <div
            v-if="row.kind === 'add'"
            class="flex items-center gap-2 bg-[var(--surface-2)] px-2.5 py-1.5"
            :style="{ paddingLeft: `${10 + row.depth * 12}px` }"
          >
            <Button
              variant="link"
              size="xs"
              class="h-6 gap-1 px-0 text-[12px]"
              :disabled="disabled"
              @click="addChild(row.ownerId, row.target)"
            >
              <Plus :size="11" />
              {{ row.label }}
            </Button>
          </div>

          <div
            v-else
            class="px-2.5 py-2"
            :style="{ paddingLeft: `${10 + row.depth * 12}px` }"
          >
            <div class="grid grid-cols-[minmax(0,1fr)_92px_44px] items-center gap-2">
              <Input
                v-model="row.field.name"
                class="h-7 min-w-0 px-2 text-[12px]"
                placeholder="字段名"
                :disabled="disabled"
                @input="syncFields"
              />
              <Select
                :model-value="row.field.type"
                :disabled="disabled"
                @update:model-value="changeType(row.field, $event)"
              >
                <SelectTrigger class="h-7 px-2 text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="option in typeOptions"
                    :key="option.value"
                    :value="option.value"
                  >
                    {{ option.label }}
                  </SelectItem>
                </SelectContent>
              </Select>
              <div class="flex justify-center">
                <Checkbox
                  :model-value="row.field.required"
                  :disabled="disabled"
                  @update:model-value="toggleRequired(row.field, Boolean($event))"
                />
              </div>
            </div>

            <div class="mt-1.5 flex min-w-0 items-start gap-1.5">
              <Input
                v-model="row.field.description"
                class="h-7 min-w-0 flex-1 px-2 text-[12px]"
                placeholder="描述"
                :disabled="disabled"
                @input="syncFields"
              />
              <div class="flex shrink-0 items-center gap-0.5">
                <Button
                  v-if="isExpandable(row.field)"
                  variant="ghost"
                  size="icon-sm"
                  class="!h-7 !w-7 text-subtle"
                  :title="expanded.has(row.field.id) ? '收起子字段' : '展开子字段'"
                  :disabled="disabled"
                  @click="toggleExpanded(row.field.id)"
                >
                  <ChevronDown
                    :size="12"
                    class="transition-transform"
                    :class="expanded.has(row.field.id) ? 'rotate-180' : ''"
                  />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  class="!h-7 !w-7 text-subtle"
                  title="上移"
                  :disabled="disabled || row.index === 0"
                  @click="moveField(row.parentKey, row.index, -1)"
                >
                  <ChevronUp :size="12" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  class="!h-7 !w-7 text-subtle"
                  title="下移"
                  :disabled="disabled || row.index === row.siblingCount - 1"
                  @click="moveField(row.parentKey, row.index, 1)"
                >
                  <ChevronDown :size="12" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  class="!h-7 !w-7 text-subtle hover:text-danger"
                  title="删除字段"
                  :disabled="disabled"
                  @click="removeField(row.parentKey, row.index)"
                >
                  <Trash2 :size="12" />
                </Button>
              </div>
            </div>

            <div
              v-if="isExpandable(row.field)"
              class="mt-1 flex items-center gap-1 text-[12px] text-subtle"
            >
              <ListTree :size="11" />
              <span v-if="row.field.type === 'object'">
                {{ row.field.children?.length ?? 0 }} 个子字段
              </span>
              <span v-else>
                数组项：{{ itemTypeLabel(row.field.item?.type) }}
                · {{ row.field.item?.children?.length ?? 0 }} 个子字段
              </span>
            </div>

            <div
              v-if="row.field.type === 'array'"
              class="mt-1.5 flex items-center gap-2"
            >
              <span class="shrink-0 text-[12px] text-subtle">数组项类型</span>
              <Select
                :model-value="row.field.item?.type ?? 'string'"
                :disabled="disabled"
                @update:model-value="changeItemType(row.field, $event)"
              >
                <SelectTrigger class="h-7 min-w-0 flex-1 px-2 text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="option in typeOptions"
                    :key="option.value"
                    :value="option.value"
                  >
                    {{ option.label }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <div
          v-if="!rows.some((row) => row.kind === 'field')"
          class="flex min-h-[96px] flex-col items-center justify-center gap-2 text-center text-[12px] text-subtle"
        >
          <Braces :size="18" />
          <span>还没有输出字段</span>
        </div>
      </div>

      <Button
        variant="outline"
        size="sm"
        class="h-8 w-full gap-1.5 text-[12px]"
        :disabled="disabled"
        @click="addRootField"
      >
        <Plus :size="12" />
        添加字段
      </Button>
    </template>

    <template v-else>
      <Textarea
        v-model="jsonText"
        class="min-h-[210px] resize-y px-2.5 py-2 font-mono text-[12px] leading-[1.55]"
        spellcheck="false"
        :disabled="disabled"
        placeholder='{ "type": "object", "properties": {} }'
        @input="syncJson"
      />
    </template>

    <p
      v-if="validationMessage"
      class="m-0 flex items-start gap-1.5 text-[12px] leading-[1.5] text-danger"
    >
      <CircleAlert :size="13" class="mt-0.5 shrink-0" />
      <span class="min-w-0 flex-1">{{ validationMessage }}</span>
    </p>
    <p
      v-else
      class="m-0 text-[12px] leading-[1.5] text-subtle"
    >
      留空表示纯文本输出；对象和数组字段可继续展开编辑子字段。
    </p>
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
  Checkbox,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@ai-reflow/ui'
import {
  Braces,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  ListTree,
  Plus,
  Trash2,
} from 'lucide-vue-next'
import {
  buildOutputSchemaValue,
  createOutputField,
  parseOutputSchema,
  serializeOutputSchema,
  type OutputFieldDraft,
  type OutputFieldType,
} from '../utils'

type SchemaView = 'fields' | 'json'
type ParentKey = 'root' | string

interface FieldRow {
  kind: 'field'
  key: string
  field: OutputFieldDraft
  depth: number
  parentKey: ParentKey
  index: number
  siblingCount: number
}

interface AddRow {
  kind: 'add'
  key: string
  ownerId: string
  target: 'children' | 'itemChildren'
  depth: number
  label: string
}

const props = withDefaults(defineProps<{
  modelValue?: Record<string, unknown>
  disabled?: boolean
}>(), {
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: Record<string, unknown> | undefined]
  'validation-change': [message: string]
}>()

const views: Array<{ value: SchemaView; label: string }> = [
  { value: 'fields', label: '输出字段' },
  { value: 'json', label: 'JSON' },
]

const typeOptions: Array<{ value: OutputFieldType; label: string }> = [
  { value: 'string', label: '文本' },
  { value: 'number', label: '数字' },
  { value: 'integer', label: '整数' },
  { value: 'boolean', label: '布尔' },
  { value: 'object', label: '对象' },
  { value: 'array', label: '数组' },
]

const view = ref<SchemaView>('fields')
const fields = ref<OutputFieldDraft[]>([])
const rootExtras = ref<Record<string, unknown>>({})
const expanded = ref(new Set<string>())
const jsonText = ref('')
const advancedMessage = ref('')
const validationMessage = ref('')
let lastEmittedJson = ''

const rows = computed(() => flattenRows(fields.value, 0, 'root'))

watch(
  () => props.modelValue,
  (value) => {
    const json = value ? JSON.stringify(value) : ''
    if (json === lastEmittedJson) return
    applyModelValue(value)
  },
  { immediate: true },
)

/**
 * 从 Schema 重置字段与 JSON 视图。
 *
 * @param value 外部 Schema。
 */
function applyModelValue(value?: Record<string, unknown>) {
  const parsed = parseOutputSchema(value)
  if (!parsed.supported) {
    fields.value = []
    rootExtras.value = {}
    view.value = 'json'
    jsonText.value = value ? JSON.stringify(value, null, 2) : ''
    advancedMessage.value = '当前结构包含高级定义，请使用 JSON 编辑。'
    validationMessage.value = ''
    return
  }
  fields.value = parsed.fields
  rootExtras.value = parsed.rootExtras ?? {}
  expanded.value = new Set(collectExpandableIds(fields.value))
  view.value = 'fields'
  jsonText.value = value ? JSON.stringify(value, null, 2) : ''
  advancedMessage.value = ''
  validationMessage.value = ''
  lastEmittedJson = value ? JSON.stringify(value) : ''
}

/**
 * 把当前字段构造成 Schema 并同步到父组件。
 */
function syncFields() {
  validationMessage.value = ''
  try {
    const schema = buildOutputSchemaValue(
      fields.value,
      rootExtras.value,
    )
    if (!schema) {
      lastEmittedJson = ''
      jsonText.value = ''
      advancedMessage.value = ''
      emit('update:modelValue', undefined)
      emit('validation-change', '')
      return
    }
    const json = JSON.stringify(schema)
    lastEmittedJson = json
    jsonText.value = JSON.stringify(schema, null, 2)
    advancedMessage.value = ''
    emit('update:modelValue', schema)
    emit('validation-change', '')
  } catch (error) {
    const message =
      error instanceof Error ? error.message : '输出字段定义无效。'
    validationMessage.value = message
    emit('validation-change', message)
  }
}

/**
 * 解析并同步手工编辑的 JSON Schema。
 */
function syncJson() {
  validationMessage.value = ''
  const source = jsonText.value.trim()
  if (!source) {
    lastEmittedJson = ''
    advancedMessage.value = ''
    emit('update:modelValue', undefined)
    emit('validation-change', '')
    return
  }
  try {
    const value = JSON.parse(source) as unknown
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('输出 Schema 必须为 JSON 对象。')
    }
    const schema = value as Record<string, unknown>
    lastEmittedJson = JSON.stringify(schema)
    const parsed = parseOutputSchema(schema)
    if (parsed.supported) {
      fields.value = parsed.fields
      rootExtras.value = parsed.rootExtras ?? {}
      expanded.value = new Set(collectExpandableIds(fields.value))
      advancedMessage.value = ''
    } else {
      rootExtras.value = {}
      advancedMessage.value = '当前结构包含高级定义，请使用 JSON 编辑。'
    }
    emit('update:modelValue', schema)
    emit('validation-change', '')
  } catch (error) {
    const message =
      error instanceof Error ? error.message : '输出 Schema JSON 无法解析。'
    validationMessage.value = message
    emit('validation-change', message)
  }
}

/**
 * 在字段视图和 JSON 视图之间切换。
 *
 * @param next 目标视图。
 */
function switchView(next: SchemaView) {
  if (next === 'fields') {
    let source: Record<string, unknown> | undefined
    try {
      source = jsonText.value.trim()
        ? JSON.parse(jsonText.value) as Record<string, unknown>
        : undefined
    } catch {
      validationMessage.value = '输出 Schema JSON 无法解析。'
      emit('validation-change', validationMessage.value)
      return
    }
    const parsed = parseOutputSchema(source)
    if (!parsed.supported) {
      advancedMessage.value = '当前结构包含高级定义，请使用 JSON 编辑。'
      return
    }
    fields.value = parsed.fields
    rootExtras.value = parsed.rootExtras ?? {}
    expanded.value = new Set(collectExpandableIds(fields.value))
    advancedMessage.value = ''
  } else if (!validationMessage.value) {
    jsonText.value = serializeOutputSchema(
      fields.value,
      props.modelValue,
      rootExtras.value,
    )
  }
  view.value = next
}

/**
 * 增加顶层字段。
 */
function addRootField() {
  fields.value.push(createOutputField())
  syncFields()
}

/**
 * 给对象字段或对象数组项增加子字段。
 *
 * @param ownerId 拥有字段 ID。
 * @param target 子字段目标。
 */
function addChild(
  ownerId: string,
  target: 'children' | 'itemChildren',
) {
  const owner = findField(fields.value, ownerId)
  if (!owner) return
  const child = createOutputField()
  if (target === 'itemChildren') {
    if (!owner.item) return
    owner.item.children ??= []
    owner.item.children.push(child)
  } else {
    owner.children ??= []
    owner.children.push(child)
  }
  expanded.value.add(ownerId)
  syncFields()
}

/**
 * 切换字段类型并补齐嵌套结构。
 *
 * @param field 字段草稿。
 * @param value 新类型。
 */
function changeType(field: OutputFieldDraft, value: unknown) {
  const type = String(value) as OutputFieldType
  field.type = type
  if (type === 'object') {
    field.children ??= []
    expanded.value.add(field.id)
  }
  if (type === 'array') {
    field.item ??= { type: 'string' }
    if (field.item.type === 'object') {
      field.item.children ??= []
      expanded.value.add(field.id)
    }
  }
  syncFields()
}

/**
 * 切换数组项类型。
 *
 * @param field 数组字段。
 * @param value 新类型。
 */
function changeItemType(field: OutputFieldDraft, value: unknown) {
  const type = String(value) as OutputFieldType
  field.item ??= { type }
  field.item.type = type
  if (type === 'object') {
    field.item.children ??= []
    expanded.value.add(field.id)
  }
  syncFields()
}

/**
 * 切换字段必填状态。
 *
 * @param field 字段草稿。
 * @param required 是否必填。
 */
function toggleRequired(field: OutputFieldDraft, required: boolean) {
  field.required = required
  syncFields()
}

/**
 * 切换展开状态。
 *
 * @param id 字段 ID。
 */
function toggleExpanded(id: string) {
  if (expanded.value.has(id)) expanded.value.delete(id)
  else expanded.value.add(id)
}

/**
 * 删除同层字段。
 *
 * @param parentKey 父容器键。
 * @param index 字段索引。
 */
function removeField(parentKey: ParentKey, index: number) {
  const siblings = siblingFields(parentKey)
  if (!siblings) return
  siblings.splice(index, 1)
  syncFields()
}

/**
 * 上移或下移同层字段。
 *
 * @param parentKey 父容器键。
 * @param index 当前索引。
 * @param delta 移动方向。
 */
function moveField(parentKey: ParentKey, index: number, delta: number) {
  const siblings = siblingFields(parentKey)
  if (!siblings) return
  const target = index + delta
  if (target < 0 || target >= siblings.length) return
  const [field] = siblings.splice(index, 1)
  if (field) siblings.splice(target, 0, field)
  syncFields()
}

/**
 * 把字段树展开成可渲染行。
 *
 * @param items 当前层字段。
 * @param depth 缩进层级。
 * @param parentKey 父容器键。
 * @returns 渲染行。
 */
function flattenRows(
  items: OutputFieldDraft[],
  depth: number,
  parentKey: ParentKey,
): Array<FieldRow | AddRow> {
  return items.flatMap((field, index) => {
    const base: FieldRow = {
      kind: 'field',
      key: `field:${field.id}`,
      field,
      depth,
      parentKey,
      index,
      siblingCount: items.length,
    }
    if (!expanded.value.has(field.id)) return [base]
    if (field.type === 'object') {
      return [
        base,
        ...flattenRows(field.children ?? [], depth + 1, field.id),
        {
          kind: 'add' as const,
          key: `add:${field.id}:children`,
          ownerId: field.id,
          target: 'children' as const,
          depth: depth + 1,
          label: '添加子字段',
        },
      ]
    }
    if (field.type === 'array' && field.item?.type === 'object') {
      return [
        base,
        ...flattenRows(
          field.item.children ?? [],
          depth + 1,
          `${field.id}#item`,
        ),
        {
          kind: 'add' as const,
          key: `add:${field.id}:item`,
          ownerId: field.id,
          target: 'itemChildren' as const,
          depth: depth + 1,
          label: '添加数组项字段',
        },
      ]
    }
    return [base]
  })
}

/**
 * 获取指定父容器的字段数组。
 *
 * @param parentKey 父容器键。
 * @returns 字段数组或 undefined。
 */
function siblingFields(parentKey: ParentKey) {
  if (parentKey === 'root') return fields.value
  if (parentKey.endsWith('#item')) {
    const owner = findField(
      fields.value,
      parentKey.slice(0, -'#item'.length),
    )
    return owner?.item?.children
  }
  return findField(fields.value, parentKey)?.children
}

/**
 * 递归查找字段。
 *
 * @param items 字段树。
 * @param id 字段 ID。
 * @returns 字段或 undefined。
 */
function findField(
  items: OutputFieldDraft[],
  id: string,
): OutputFieldDraft | undefined {
  for (const item of items) {
    if (item.id === id) return item
    const child = findField(item.children ?? [], id)
    if (child) return child
    const itemChild = findField(item.item?.children ?? [], id)
    if (itemChild) return itemChild
  }
  return undefined
}

/**
 * 收集所有可展开字段 ID。
 *
 * @param items 字段树。
 * @returns 字段 ID。
 */
function collectExpandableIds(
  items: OutputFieldDraft[],
): string[] {
  return items.flatMap((item) => [
    ...(isExpandable(item) ? [item.id] : []),
    ...collectExpandableIds(item.children ?? []),
    ...collectExpandableIds(item.item?.children ?? []),
  ])
}

/**
 * 判断字段是否拥有可展开子结构。
 *
 * @param field 字段草稿。
 * @returns 是否可展开。
 */
function isExpandable(field: OutputFieldDraft) {
  return field.type === 'object'
    || (field.type === 'array' && field.item?.type === 'object')
}

/**
 * 获取字段类型展示名。
 *
 * @param type 字段类型。
 * @returns 中文类型标签。
 */
function itemTypeLabel(type?: OutputFieldType) {
  return typeOptions.find((item) => item.value === type)?.label ?? '文本'
}
</script>
