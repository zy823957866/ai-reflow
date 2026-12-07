<template>
  <div class="plugin-node-panel flex flex-col">
    <section class="plugin-method-section border-b border-line px-15px pb-13px pt-12px" data-field-key="pluginMethod">
      <div class="flex items-center gap-5px text-[12px] text-muted">
        <span>插件方法</span>
        <span class="text-danger">*</span>
      </div>
      <Popover v-model:open="pickerOpen">
        <PopoverTrigger as-child>
          <Button
            type="button"
            variant="outline"
            class="plugin-method-trigger mt-7px flex h-35px w-full items-center justify-between gap-6px px-10px text-[12px]"
            :disabled="disabled || !groups.length"
          >
            <span v-if="selectedGroup && selectedMethodLabel" class="flex min-w-0 items-center gap-4px">
              <span class="truncate text-subtle">{{ selectedGroup.name }}</span>
              <span class="shrink-0 text-subtle">/</span>
              <span class="truncate font-600 text-ink">{{ selectedMethodLabel }}</span>
            </span>
            <span v-else class="text-subtle">
              {{ groups.length ? '选择插件与方法' : '尚未安装可调用的插件' }}
            </span>
            <ChevronDown :size="14" class="shrink-0 text-subtle" />
          </Button>
        </PopoverTrigger>
        <PopoverContent class="w-[320px] max-w-[calc(100vw-24px)] p-0" align="start">
          <div class="plugin-cascade">
            <div class="plugin-cascade-column">
              <Button
                v-for="group in groups"
                :key="group.entryId"
                type="button"
                variant="unstyled"
                class="plugin-cascade-option"
                :class="{ 'plugin-cascade-option--active': activeGroup?.entryId === group.entryId }"
                @click="activeEntryId = group.entryId"
              >
                <span class="min-w-0 flex-1 truncate">{{ group.name }}</span>
                <ChevronRight :size="12" class="shrink-0 text-subtle" />
              </Button>
            </div>
            <div class="plugin-cascade-column">
              <p class="plugin-cascade-title">{{ activeGroup?.name ?? '插件' }}</p>
              <Button
                v-for="method in activeGroup?.methods ?? []"
                :key="method.value"
                type="button"
                variant="unstyled"
                class="plugin-cascade-option"
                :class="{ 'plugin-cascade-option--active': selectedMethodValue === method.value }"
                @click="chooseMethod(method.value)"
              >
                <span class="min-w-0 flex-1 truncate">{{ method.label }}</span>
                <Check v-if="selectedMethodValue === method.value" :size="13" class="shrink-0 text-primary" />
              </Button>
            </div>
          </div>
        </PopoverContent>
      </Popover>
      <p v-if="registration" class="plugin-method-description mb-0 ml-0 mr-0 mt-8px rounded-6px bg-surface-2 px-8px py-6px text-[12px] leading-[1.55] text-subtle">
        {{ registration.manifest.description }}
      </p>
      <p v-else-if="!groups.length" class="plugin-method-description mb-0 ml-0 mr-0 mt-8px rounded-6px bg-surface-2 px-8px py-6px text-[12px] leading-[1.55] text-subtle">
        请先在插件市场安装并启用插件。
      </p>
    </section>

    <section v-if="registration && fields.length" class="plugin-params-section px-15px py-13px">
      <div class="mb-2.5 flex items-center justify-between gap-8px">
        <div class="flex min-w-0 items-center gap-5px">
          <SlidersHorizontal :size="13" class="text-subtle" />
          <span class="text-[12px] font-600 text-muted">基础配置</span>
          <span class="truncate text-[11px] text-subtle">{{ parameterSummary }}</span>
        </div>
        <div class="flex shrink-0 items-center gap-6px">
          <span
            v-if="modifiedCount"
            class="rounded-3px bg-success-soft px-4px py-1px text-[10px] font-600 text-success"
          >
            {{ modifiedCount }} 项已修改
          </span>
          <span class="text-[12px] text-subtle">支持变量</span>
        </div>
      </div>

      <div class="flex flex-col gap-3">
        <div
          v-for="field in fields"
          :key="field.key"
          class="min-w-0 border border-line rounded-6px bg-surface px-8px py-7px"
          :class="isModified(field) ? 'param-card--modified' : ''"
          :data-field-key="field.key"
        >
          <div class="flex min-w-0 items-center justify-between gap-8px">
            <div class="flex min-w-0 items-center gap-5px">
              <span class="truncate text-[12px] font-600 text-ink">{{ field.label }}</span>
              <span v-if="field.required" class="text-danger">*</span>
              <span class="shrink-0 rounded-3px bg-surface-3 px-4px py-1px font-mono text-[10px] text-subtle">
                {{ typeLabel(field) }}
              </span>
            </div>
            <div class="flex shrink-0 items-center gap-4px">
              <span
                v-if="isModified(field)"
                class="rounded-3px bg-success-soft px-4px py-1px text-[10px] font-600 text-success"
              >
                已修改
              </span>
            </div>
          </div>

          <Select
            v-if="field.widget === 'select'"
            class="mt-7px"
            :model-value="selectValue(field.key)"
            :disabled="disabled"
            @update:model-value="updateSelect(field.key, $event)"
          >
            <SelectTrigger class="h-30px px-7px text-[12px]">
              <SelectValue :placeholder="field.placeholder || '请选择'" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="option in field.options ?? []"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </SelectItem>
            </SelectContent>
          </Select>

          <div v-else-if="field.widget === 'boolean'" class="mt-7px flex h-30px items-center">
            <Switch
              :model-value="Boolean(value(field.key))"
              :disabled="disabled"
              @update:model-value="updateField(field.key, $event)"
            />
          </div>

          <Textarea
            v-else-if="field.widget === 'json' || field.widget === 'schema'"
            class="mt-7px min-h-64px resize-y px-8px py-7px font-mono text-[12px] leading-1.55"
            spellcheck="false"
            :model-value="jsonText(field.key)"
            :disabled="disabled"
            @update:model-value="updateJson(field.key, String($event))"
            @blur="$emit('flush')"
          />

          <VariableValueInput
            v-else
            class="mt-7px"
            :model-value="value(field.key)"
            :groups="variableGroups"
            :disabled="disabled"
            :placeholder="placeholderFor(field)"
            @update:model-value="updateField(field.key, $event)"
            @blur="$emit('flush')"
          />

          <p v-if="field.help" class="mb-0 ml-0 mr-0 mt-5px text-[11px] leading-[1.45] text-subtle">
            {{ field.help }}
          </p>
          <p v-if="errorFor(field.key)" class="mb-0 ml-0 mr-0 mt-4px text-[12px] leading-[1.45] text-danger">
            {{ errorFor(field.key) }}
          </p>
        </div>
      </div>
    </section>

    <div v-else-if="registration" class="plugin-params-empty px-15px py-20px text-center text-[12px] leading-[1.55] text-subtle">
      该方法没有参数。
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  Check,
  ChevronDown,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-vue-next'
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Switch,
  Textarea,
} from '@ai-reflow/ui'
import VariableValueInput from '@/components/variables/VariableValueInput.vue'
import { buildWorkflowVariableGroups } from '@/components/variables/buildWorkflowVariables'
import { isPluginParamModified } from './pluginNodeParams'
import { visibleFieldError } from './validationErrors'
import type {
  ManifestField,
  NodeRegistration,
  WorkflowDefinition,
  WorkflowNode,
} from '@/shared/types'

interface PluginMethodGroupView {
  entryId: string
  name: string
  methods: Array<{ value: string; label: string }>
}

const props = defineProps<{
  node: WorkflowNode
  definition: WorkflowDefinition
  registration?: NodeRegistration
  groups: PluginMethodGroupView[]
  fields: ManifestField[]
  disabled: boolean
  errors: Array<{ field?: string; message: string }>
}>()

const emit = defineEmits<{
  'select-method': [value: unknown]
  'update-field': [key: string, value: unknown]
  flush: []
}>()

const variableGroups = computed(() =>
  buildWorkflowVariableGroups(props.definition, props.node.id),
)
const selectedMethodValue = computed(
  () => props.registration?.manifest.type ?? '',
)
const pickerOpen = ref(false)
const activeEntryId = ref('')
const selectedGroup = computed(() =>
  props.groups.find(
    (group) => group.entryId === props.registration?.manifest.pluginEntryId,
  ),
)
const activeGroup = computed(() =>
  props.groups.find((group) => group.entryId === activeEntryId.value)
  ?? props.groups[0],
)
const selectedMethodLabel = computed(() => {
  const group = selectedGroup.value
  if (!group) return ''
  return group.methods.find(
    (method) => method.value === selectedMethodValue.value,
  )?.label ?? props.registration?.manifest.displayName ?? ''
})
const parameterSummary = computed(() => {
  return `${props.fields.length} 个参数`
})
const modifiedCount = computed(
  () => props.fields.filter((field) => isModified(field)).length,
)

watch(pickerOpen, (open) => {
  if (!open) return
  activeEntryId.value = props.registration?.manifest.pluginEntryId
    || props.groups[0]?.entryId
    || ''
})

/**
 * 选择插件方法并关闭级联面板。
 * @param value 方法节点类型。
 */
function chooseMethod(value: string) {
  emit('select-method', value)
  pickerOpen.value = false
}

/**
 * 判断参数是否已偏离方法默认值。
 * @param field 参数定义。
 * @returns 是否已修改。
 */
function isModified(field: ManifestField) {
  return isPluginParamModified(value(field.key), field.defaultValue)
}

/**
 * 读取节点配置中的字段值。
 * @param key 字段键。
 * @returns 当前值。
 */
function value(key: string) {
  return props.node.config[key]
}

/**
 * 将字段值转换为下拉框可用的字符串。
 * @param key 字段键。
 * @returns 下拉值。
 */
function selectValue(key: string) {
  const current = value(key)
  return current === null || current === undefined ? '' : String(current)
}

/**
 * 根据控件类型展示参数类型标签。
 * @param field 参数定义。
 * @returns string、number、boolean 或 object。
 */
function typeLabel(field: ManifestField) {
  if (field.widget === 'number') return 'number'
  if (field.widget === 'boolean') return 'boolean'
  if (field.widget === 'json' || field.widget === 'schema') return 'object'
  return 'string'
}

/**
 * 生成参数输入占位文案。
 * @param field 参数定义。
 * @returns 占位文案。
 */
function placeholderFor(field: ManifestField) {
  return field.placeholder || '输入参数值，或选择变量'
}

/**
 * 写入字段值。
 * @param key 字段键。
 * @param next 新值。
 */
function updateField(key: string, next: unknown) {
  if (props.disabled) return
  emit('update-field', key, next)
}

/**
 * 更新下拉字段并立即持久化。
 * @param key 字段键。
 * @param next 新选项值。
 */
function updateSelect(key: string, next: unknown) {
  updateField(key, next)
  emit('flush')
}

/**
 * 序列化 JSON 参数用于编辑。
 * @param key 字段键。
 * @returns JSON 文本。
 */
function jsonText(key: string) {
  const current = value(key)
  if (typeof current === 'string') return current
  try {
    return JSON.stringify(current ?? {}, null, 2)
  } catch {
    return '{}'
  }
}

/**
 * 解析 JSON 参数并写回配置。
 * @param key 字段键。
 * @param text 用户编辑文本。
 */
function updateJson(key: string, text: string) {
  try {
    updateField(key, JSON.parse(text))
  } catch {
    updateField(key, text)
  }
}

/**
 * 查找字段校验错误。
 * @param key 字段键。
 * @returns 错误文案。
 */
function errorFor(key: string) {
  return visibleFieldError(props.errors, key)
}
</script>

<style scoped>
.plugin-cascade {
  display: grid;
  max-height: 268px;
  grid-template-columns: 118px minmax(0, 1fr);
}

.plugin-cascade-column {
  min-width: 0;
  overflow-y: auto;
  padding: 4px;
  scrollbar-width: thin;
}

.plugin-cascade-column + .plugin-cascade-column {
  border-left: 1px solid var(--border);
}

.plugin-cascade-option {
  display: flex;
  width: 100%;
  height: 32px;
  align-items: center;
  gap: 4px;
  padding: 0 7px;
  border-radius: 5px;
  color: var(--ink-2);
  font-size: 12px;
  text-align: left;
}

.plugin-cascade-option:hover:not(:disabled) {
  background: var(--surface-2);
}

.plugin-cascade-option--active {
  background: var(--surface-3);
  color: var(--ink);
  font-weight: 600;
}

.plugin-cascade-title {
  margin: 3px 6px 5px;
  color: var(--ink-3);
  font-size: 11px;
}
</style>
