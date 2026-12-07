<template>
  <div class="space-y-2.5">
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-1.5">
        <Braces :size="13" class="shrink-0 text-subtle" />
        <strong class="text-[12px] font-600 text-ink">{{ title }}</strong>
        <span
          v-if="fieldCount"
          class="inline-flex h-5 shrink-0 items-center rounded-[4px] bg-[var(--surface-3)] px-1.5 text-[12px] text-subtle"
        >
          {{ fieldCount }}
        </span>
      </div>
      <Button
        v-if="trigger === 'icon'"
        variant="outline"
        size="icon-sm"
        class="h-7 w-7 shrink-0"
        title="配置"
        :disabled="disabled || !supported"
        @click="openEditor"
      >
        <Plus :size="13" />
      </Button>
      <Button
        v-else
        variant="outline"
        size="sm"
        class="h-8 shrink-0 gap-1.5 px-2.5 text-[12px]"
        :disabled="disabled || !supported"
        @click="openEditor"
      >
        <Settings2 :size="12" />
        配置
      </Button>
    </div>

    <div v-if="showPreview" class="overflow-hidden rounded-[7px] border border-line">
      <div class="flex items-center justify-between gap-2 border-b border-line bg-[var(--surface-2)] px-2.5 py-1.5">
        <span class="text-[12px] text-subtle">{{ previewLabel }}</span>
        <span class="shrink-0 text-[12px] text-subtle">
          {{ supported ? '只读预览' : '高级结构' }}
        </span>
      </div>
      <pre
        v-if="previewText"
        class="m-0 max-h-[260px] overflow-auto px-3 py-2.5 font-mono text-[12px] leading-[1.65] text-ink"
      ><code>{{ previewText }}</code></pre>
      <div
        v-else
        class="flex min-h-[92px] flex-col items-center justify-center gap-2 px-3 text-center text-[12px] text-subtle"
      >
        <Braces :size="18" />
        <span>{{ emptyText }}</span>
      </div>
    </div>

    <p
      v-if="showPreview && !supported"
      class="m-0 flex items-start gap-1.5 text-[12px] leading-[1.5] text-warning"
    >
      <CircleAlert :size="13" class="mt-0.5 shrink-0" />
      <span class="min-w-0 flex-1">
        当前结构包含高级定义，重新配置后将使用可视字段结构覆盖。
      </span>
    </p>
    <p
      v-else-if="showPreview"
      class="m-0 text-[12px] leading-[1.5] text-subtle"
    >
      {{ helpText }}
    </p>
  </div>

  <Dialog v-model:open="editorOpen">
    <DialogContent
      class="!flex !max-h-[calc(100vh-40px)] !w-[min(1120px,calc(100vw-28px))] !flex-col !gap-0 !overflow-hidden !p-0"
    >
      <DialogHeader class="shrink-0 border-b border-line px-4 py-3">
        <DialogTitle class="m-0 text-[15px] font-650 text-ink">
          {{ dialogTitle }}
        </DialogTitle>
        <DialogDescription class="mb-0 mt-1 text-[12px] leading-[1.6] text-subtle">
          {{ dialogDescription }}
        </DialogDescription>
      </DialogHeader>

      <div class="min-h-0 flex-1 overflow-auto p-4">
        <div class="schema-table min-w-[860px] overflow-hidden rounded-[6px] border border-border-strong bg-surface">
          <div class="schema-grid border-b border-border-strong bg-[var(--surface-2)] text-[12px] text-subtle">
            <span class="schema-head-cell">字段</span>
            <span class="schema-head-cell">类型</span>
            <span class="schema-head-cell">描述</span>
            <span class="schema-head-cell">默认值</span>
            <span class="schema-head-cell schema-head-cell--center">必填</span>
            <span class="schema-head-cell schema-head-cell--end">操作</span>
          </div>

          <div
            v-for="row in rows"
            :key="row.key"
            class="border-b border-line last:border-b-0"
          >
            <div
              v-if="row.kind === 'add'"
              class="flex items-center gap-2 bg-[var(--surface-2)] px-2.5 py-1.5"
              :style="{ paddingLeft: `${10 + row.depth * 14}px` }"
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
              class="schema-field-row"
            >
              <div class="schema-grid">
                <div
                  class="schema-cell"
                  :style="{ paddingLeft: `${6 + row.depth * 16}px` }"
                >
                  <Input
                    v-model="row.field.name"
                    class="schema-control schema-field-input h-7 min-w-0 px-2 font-mono text-[12px]"
                    placeholder="字段名"
                    :disabled="disabled"
                    @input="markDirty"
                  />
                </div>
                <div class="schema-cell">
                  <Select
                    :model-value="row.field.type"
                    class="min-w-0"
                    :disabled="disabled"
                    @update:model-value="changeType(row.field, $event)"
                  >
                    <SelectTrigger class="schema-control h-7 min-w-0 px-2 text-[12px]">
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
                <div class="schema-cell">
                  <Input
                    v-model="row.field.description"
                    class="schema-control h-7 min-w-0 px-2 text-[12px]"
                    placeholder="描述"
                    :disabled="disabled"
                    @input="markDirty"
                  />
                </div>
                <div class="schema-cell">
                  <Input
                    :model-value="defaultText(row.field)"
                    class="schema-control h-7 min-w-0 px-2 text-[12px]"
                    :placeholder="defaultPlaceholder(row.field)"
                    :disabled="disabled"
                    @update:model-value="updateDefaultValue(row.field, String($event))"
                  />
                </div>
                <div class="schema-cell justify-center">
                  <Checkbox
                    :model-value="row.field.required"
                    :disabled="disabled"
                    @update:model-value="toggleRequired(row.field, Boolean($event))"
                  />
                </div>
                <div class="schema-cell items-center justify-end gap-0.5">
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
                v-if="row.field.type === 'array'"
                class="schema-detail-row flex items-center gap-2"
                :style="{ paddingLeft: `${14 + row.depth * 16}px` }"
              >
                <span class="shrink-0 text-[12px] text-subtle">数组项类型</span>
                <Select
                  :model-value="row.field.item?.type ?? 'string'"
                  class="min-w-0"
                  :disabled="disabled"
                  @update:model-value="changeItemType(row.field, $event)"
                >
                  <SelectTrigger class="schema-control h-7 min-w-0 flex-1 px-2 text-[12px]">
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
            class="flex min-h-[110px] flex-col items-center justify-center gap-2 text-center text-[12px] text-subtle"
          >
            <Braces :size="18" />
            <span>{{ emptyEditorText }}</span>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          class="mt-2 h-8 w-full gap-1.5 text-[12px]"
          :disabled="disabled"
          @click="addRootField"
        >
          <Plus :size="12" />
          添加字段
        </Button>

        <p
          v-if="validationMessage"
          class="mb-0 mt-2 flex items-start gap-1.5 rounded-[6px] border border-[#efbfc1] bg-danger-soft px-2.5 py-2 text-[12px] leading-[1.5] text-danger"
        >
          <CircleAlert :size="13" class="mt-0.5 shrink-0" />
          <span class="min-w-0 flex-1">{{ validationMessage }}</span>
        </p>
      </div>

      <DialogFooter class="shrink-0 border-t border-line bg-[var(--surface-2)] px-4 py-3">
        <Button
          variant="outline"
          class="h-8 text-[12px]"
          :disabled="disabled"
          @click="editorOpen = false"
        >
          取消
        </Button>
        <Button
          class="h-8 gap-1.5 text-[12px]"
          :disabled="disabled"
          @click="saveDraft"
        >
          <Save :size="13" />
          保存
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ai-reflow/ui'
import {
  Braces,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Plus,
  Save,
  Settings2,
  Trash2,
} from 'lucide-vue-next'
import { clonePlain } from '@/shared/clone'
import {
  buildOutputSchemaValue,
  createOutputField,
  parseOutputSchema,
  renderZodSchema,
  type OutputFieldDraft,
  type OutputFieldType,
} from '@/pages/agents-page/utils'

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
  title?: string
  previewLabel?: string
  emptyText?: string
  helpText?: string
  dialogTitle?: string
  dialogDescription?: string
  emptyEditorText?: string
  showPreview?: boolean
  trigger?: 'button' | 'icon'
}>(), {
  disabled: false,
  title: '输出结构',
  previewLabel: 'Zod Schema',
  emptyText: '尚未配置输出结构',
  helpText: '输出结构仅可在这里打开配置弹框修改，保存时校验字段定义。',
  dialogTitle: '配置输出结构',
  dialogDescription: '定义字段名、类型、描述、默认值与必填规则，保存后更新 Schema。',
  emptyEditorText: '还没有输出字段',
  showPreview: true,
  trigger: 'button',
})

const emit = defineEmits<{
  'update:modelValue': [value: Record<string, unknown> | undefined]
}>()

const typeOptions: Array<{ value: OutputFieldType; label: string }> = [
  { value: 'string', label: '文本' },
  { value: 'number', label: '数字' },
  { value: 'integer', label: '整数' },
  { value: 'boolean', label: '布尔' },
  { value: 'object', label: '对象' },
  { value: 'array', label: '数组' },
]

const fields = ref<OutputFieldDraft[]>([])
const rootExtras = ref<Record<string, unknown>>({})
const supported = ref(true)
const editorOpen = ref(false)
const draftFields = ref<OutputFieldDraft[]>([])
const draftRootExtras = ref<Record<string, unknown>>({})
const expanded = ref(new Set<string>())
const validationMessage = ref('')

const rows = computed(() =>
  flattenRows(draftFields.value, 0, 'root'),
)

const fieldCount = computed(() => countFields(fields.value))

const previewText = computed(() => {
  if (!props.modelValue || !Object.keys(props.modelValue).length) return ''
  if (!supported.value) return JSON.stringify(props.modelValue, null, 2)
  return renderZodSchema(fields.value)
})

watch(
  () => props.modelValue,
  (value) => {
    const parsed = parseOutputSchema(value)
    if (!parsed.supported) {
      fields.value = []
      rootExtras.value = {}
      supported.value = false
      return
    }
    fields.value = parsed.fields
    rootExtras.value = parsed.rootExtras ?? {}
    supported.value = true
  },
  { immediate: true, deep: true },
)

/**
 * 打开配置弹框并复制当前字段快照。
 */
function openEditor() {
  if (!supported.value) return
  draftFields.value = clonePlain(fields.value)
  draftRootExtras.value = clonePlain(rootExtras.value)
  expanded.value = new Set(collectExpandableIds(draftFields.value))
  validationMessage.value = ''
  editorOpen.value = true
}

/**
 * 校验并保存字段快照；只有成功时才关闭弹框。
 */
function saveDraft() {
  validationMessage.value = ''
  try {
    const schema = buildOutputSchemaValue(
      draftFields.value,
      draftRootExtras.value,
    )
    fields.value = clonePlain(draftFields.value)
    rootExtras.value = clonePlain(draftRootExtras.value)
    emit('update:modelValue', schema)
    editorOpen.value = false
  } catch (error) {
    validationMessage.value =
      error instanceof Error ? error.message : '输出字段定义无效。'
  }
}

/**
 * 清除上一轮校验错误。
 */
function markDirty() {
  validationMessage.value = ''
}

/**
 * 增加顶层字段。
 */
function addRootField() {
  draftFields.value.push(createOutputField())
  markDirty()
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
  const owner = findField(draftFields.value, ownerId)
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
  markDirty()
}

/**
 * 切换字段类型并补齐嵌套结构。
 *
 * @param field 字段草稿。
 * @param value 新类型。
 */
function changeType(field: OutputFieldDraft, value: unknown) {
  field.type = String(value) as OutputFieldType
  if (field.type === 'object') {
    field.children ??= []
    expanded.value.add(field.id)
  }
  if (field.type === 'array') {
    field.item ??= { type: 'string' }
    if (field.item.type === 'object') {
      field.item.children ??= []
      expanded.value.add(field.id)
    }
  }
  markDirty()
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
  markDirty()
}

/**
 * 切换字段必填状态。
 *
 * @param field 字段草稿。
 * @param required 是否必填。
 */
function toggleRequired(field: OutputFieldDraft, required: boolean) {
  field.required = required
  markDirty()
}

/**
 * 把默认值转换为单元格文本。
 *
 * @param field 字段草稿。
 * @returns 可编辑文本。
 */
function defaultText(field: OutputFieldDraft) {
  const value = field.defaultValue
  if (value === undefined) return ''
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

/**
 * 根据字段类型返回默认值占位提示。
 *
 * @param field 字段草稿。
 * @returns 占位文案。
 */
function defaultPlaceholder(field: OutputFieldDraft) {
  return field.type === 'object' || field.type === 'array'
    ? 'JSON 默认值'
    : '无默认值'
}

/**
 * 将默认值文本按字段类型解析并写回草稿。
 *
 * @param field 字段草稿。
 * @param text 用户输入。
 */
function updateDefaultValue(field: OutputFieldDraft, text: string) {
  const trimmed = text.trim()
  if (!trimmed) {
    field.defaultValue = undefined
    markDirty()
    return
  }
  if (field.type === 'string') {
    field.defaultValue = text
  } else if (field.type === 'number' || field.type === 'integer') {
    const parsed = Number(trimmed)
    field.defaultValue = Number.isFinite(parsed) ? parsed : text
  } else if (field.type === 'boolean') {
    field.defaultValue = trimmed === 'true'
      ? true
      : trimmed === 'false'
        ? false
        : text
  } else {
    try {
      field.defaultValue = JSON.parse(trimmed)
    } catch {
      field.defaultValue = text
    }
  }
  markDirty()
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
  markDirty()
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
  markDirty()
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
  if (parentKey === 'root') return draftFields.value
  if (parentKey.endsWith('#item')) {
    const owner = findField(
      draftFields.value,
      parentKey.slice(0, -'#item'.length),
    )
    return owner?.item?.children
  }
  return findField(draftFields.value, parentKey)?.children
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
 * 统计全部字段数量。
 *
 * @param items 字段树。
 * @returns 字段数量。
 */
function countFields(items: OutputFieldDraft[]): number {
  return items.reduce(
    (total, item) =>
      total
      + 1
      + countFields(item.children ?? [])
      + countFields(item.item?.children ?? []),
    0,
  )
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
</script>

<style scoped>
.schema-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 92px minmax(0, 1.1fr) minmax(120px, 0.85fr) 44px 118px;
}

.schema-grid > * {
  min-width: 0;
}

.schema-grid > *:not(:last-child) {
  border-right: 1px solid var(--border);
}

.schema-head-cell {
  display: flex;
  min-width: 0;
  align-items: center;
  padding: 7px 8px;
}

.schema-head-cell--center {
  justify-content: center;
}

.schema-head-cell--end {
  justify-content: flex-end;
}

.schema-cell {
  display: flex;
  min-width: 0;
  align-items: center;
  padding: 6px;
}

.schema-detail-row {
  min-width: 0;
  padding-top: 5px;
  padding-right: 6px;
  padding-bottom: 6px;
  border-top: 1px dashed var(--border);
  background: color-mix(in srgb, var(--surface-2) 72%, transparent);
}

.schema-field-input {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

:deep(.schema-control) {
  max-width: 100%;
  border-color: transparent !important;
  background: transparent;
  outline: 0 !important;
  box-shadow: none;
  transition: border-color 0.15s, background 0.15s, box-shadow 0.15s;
}

:deep(.schema-control:hover:not(:disabled)) {
  border-color: transparent !important;
  background: var(--surface-2);
}

:deep(.schema-control:focus),
:deep(.schema-control:focus-visible),
:deep(.schema-control[data-state="open"]) {
  border-color: var(--primary) !important;
  background: var(--surface);
  outline: 0 !important;
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--primary) 24%, transparent);
}

:deep(.schema-control:disabled) {
  border-color: transparent !important;
  background: transparent;
}
</style>
