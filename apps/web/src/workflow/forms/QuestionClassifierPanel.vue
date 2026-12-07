<template>
  <div class="question-classifier-panel flex flex-col">
    <section class="border-b border-line px-15px py-13px">
      <div class="flex flex-col gap-6px" data-field-key="modelConnectionId">
        <div class="flex items-center gap-5px">
          <Label>模型</Label>
          <span class="text-danger">*</span>
          <span
            v-if="isFieldModified('modelConnectionId')"
            class="rounded-3px bg-success-soft px-4px py-1px text-[10px] font-600 text-success"
          >
            已修改
          </span>
        </div>
        <Select
          :model-value="String(config.modelConnectionId ?? '')"
          :disabled="disabled || !modelOptions.length"
          @update:model-value="updateField('modelConnectionId', String($event), true)"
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
        <p v-if="errorFor('modelConnectionId')" class="m-0 text-[12px] text-danger">
          {{ errorFor('modelConnectionId') }}
        </p>
      </div>
    </section>

    <section class="border-b border-line px-15px py-13px">
      <div class="mb-2.5 flex items-center justify-between gap-8px">
        <div class="flex min-w-0 items-center gap-5px">
          <MessageSquareText :size="13" class="shrink-0 text-subtle" />
          <span class="text-[12px] font-600 text-muted">输入参数</span>
          <span class="truncate text-[11px] text-subtle">1 个输入参数</span>
        </div>
        <span class="shrink-0 text-[12px] text-subtle">支持变量</span>
      </div>

      <div
        class="min-w-0 border border-line rounded-6px bg-surface px-8px py-7px"
        :class="isFieldModified('input') ? 'param-card--modified' : ''"
        data-field-key="input"
      >
        <div class="flex min-w-0 items-center justify-between gap-8px">
          <div class="flex min-w-0 items-center gap-5px">
            <span class="truncate font-mono text-[12px] font-600 text-ink">文本</span>
            <span class="text-danger">*</span>
            <span class="shrink-0 rounded-3px bg-surface-3 px-4px py-1px font-mono text-[10px] text-subtle">
              {{ inputType }}
            </span>
          </div>
          <div class="flex shrink-0 items-center gap-4px">
            <span
              v-if="isFieldModified('input')"
              class="rounded-3px bg-success-soft px-4px py-1px text-[10px] font-600 text-success"
            >
              已修改
            </span>
          </div>
        </div>
        <VariableValueInput
          class="mt-7px"
          :model-value="config.input"
          :groups="variableGroups"
          :disabled="disabled"
          placeholder="选择待分类的问题变量"
          @update:model-value="updateField('input', $event)"
          @blur="$emit('flush')"
        />
      </div>
    </section>

    <section class="border-b border-line px-15px py-13px">
      <div class="mb-2.5 flex items-center justify-between gap-8px">
        <div class="flex min-w-0 items-center gap-5px">
          <Braces :size="13" class="shrink-0 text-subtle" />
          <span class="text-[12px] font-600 text-muted">问题类别</span>
          <span class="text-danger">*</span>
          <span
            v-if="classesModified"
            class="rounded-3px bg-success-soft px-4px py-1px text-[10px] font-600 text-success"
          >
            已修改
          </span>
        </div>
        <span class="shrink-0 text-[11px] text-subtle">{{ classes.length }} 个分支</span>
      </div>

      <div
        class="category-editor overflow-hidden border border-line rounded-8px bg-surface"
        data-field-key="classes"
      >
        <div class="flex h-8 items-center justify-between border-b border-line bg-surface-2 px-8px">
          <span class="text-[11px] font-500 text-muted">类别定义</span>
          <span class="font-mono text-[10px] text-subtle">1 - 32</span>
        </div>

        <div
          v-for="(item, index) in classes"
          :key="item.id"
          class="category-row border-b border-line p-8px last:border-b-0"
        >
          <div class="flex min-w-0 items-center gap-5px">
            <span class="inline-flex h-20px w-20px shrink-0 items-center justify-center rounded-4px bg-surface-3 font-mono text-[11px] text-subtle">
              {{ index + 1 }}
            </span>
            <Input
              class="h-31px min-w-0 flex-1 px-8px text-[12px] font-500"
              :model-value="item.label"
              placeholder="类别名称"
              :disabled="disabled"
              @update:model-value="updateClass(index, { label: String($event) })"
              @blur="$emit('flush')"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              class="!h-24px !w-24px shrink-0 text-subtle hover:text-danger"
              title="删除类别"
              :disabled="disabled || classes.length <= 1"
              @click="removeClass(index)"
            >
              <Trash2 :size="12" />
            </Button>
          </div>
          <div class="mt-5px flex min-w-0 items-center gap-5px pl-25px">
            <span class="shrink-0 text-[10px] text-subtle">ID</span>
            <span class="min-w-0 truncate font-mono text-[10px] text-subtle">{{ item.id }}</span>
          </div>
          <RichTextField
            class="mt-5px"
            :model-value="item.description"
            :groups="variableGroups"
            placeholder="补充类别边界，帮助模型稳定判断"
            :disabled="disabled"
            @update:model-value="updateClass(index, { description: String($event) })"
            @blur="$emit('flush')"
          />
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          class="h-32px w-full gap-4px rounded-0 text-[11px] text-subtle"
          :disabled="disabled || classes.length >= 32"
          @click="addClass"
        >
          <Plus :size="12" />
          添加类别
        </Button>
      </div>
      <p class="mb-0 ml-0 mr-0 mt-6px text-[11px] leading-1.5 text-subtle">
        类别名称会同步生成对应的输出分支，类别 ID 保持不变。
      </p>
      <p v-if="errorFor('classes')" class="m-0 mt-5px text-[12px] text-danger">
        {{ errorFor('classes') }}
      </p>
    </section>

    <section class="border-b border-line px-15px py-13px">
      <div class="grid gap-10px" style="grid-template-columns: repeat(2, minmax(0, 1fr))">
        <div class="flex min-w-0 flex-col gap-6px" data-field-key="temperature">
          <div class="flex items-center gap-4px">
            <Label>温度</Label>
            <span
              v-if="isFieldModified('temperature')"
              class="rounded-3px bg-success-soft px-4px py-1px text-[10px] font-600 text-success"
            >
              已修改
            </span>
          </div>
          <Input
            class="h-32px px-8px font-mono text-[12px]"
            type="number"
            :model-value="String(config.temperature ?? 0)"
            :min="0"
            :max="2"
            :step="0.1"
            :disabled="disabled"
            @update:model-value="updateField('temperature', Number($event))"
            @blur="$emit('flush')"
          />
          <span class="text-[10px] text-subtle">0 - 2</span>
        </div>

        <div class="flex min-w-0 flex-col gap-6px" data-field-key="confidenceThreshold">
          <div class="flex items-center gap-4px">
            <Label>置信度阈值</Label>
            <span
              v-if="isFieldModified('confidenceThreshold')"
              class="rounded-3px bg-success-soft px-4px py-1px text-[10px] font-600 text-success"
            >
              已修改
            </span>
          </div>
          <Input
            class="h-32px px-8px font-mono text-[12px]"
            type="number"
            :model-value="String(config.confidenceThreshold ?? 0.7)"
            :min="0"
            :max="1"
            :step="0.05"
            :disabled="disabled"
            @update:model-value="updateField('confidenceThreshold', Number($event))"
            @blur="$emit('flush')"
          />
          <span class="text-[10px] text-subtle">低于阈值进入兜底</span>
        </div>
      </div>
      <p v-if="errorFor('confidenceThreshold')" class="m-0 mt-5px text-[12px] text-danger">
        {{ errorFor('confidenceThreshold') }}
      </p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  Braces,
  MessageSquareText,
  Plus,
  Trash2,
} from 'lucide-vue-next'
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ai-reflow/ui'
import VariableValueInput from '@/components/variables/VariableValueInput.vue'
import { buildWorkflowVariableGroups } from '@/components/variables'
import {
  extractVariablePath,
  findVariable,
} from '@/components/variables/types'
import { getDefaultNodeConfig } from '@/shared/registry'
import type {
  SelectOption,
  WorkflowDefinition,
  WorkflowNode,
} from '@/shared/types'
import { isNodeParamModified } from './nodeParamState'
import RichTextField from './RichTextField.vue'
import { visibleFieldError } from './validationErrors'

interface ClassDraft {
  id: string
  label: string
  description: string
}

const props = withDefaults(defineProps<{
  node: WorkflowNode
  definition: WorkflowDefinition
  modelOptions?: SelectOption[]
  disabled?: boolean
  errors?: Array<{ field?: string; message: string }>
}>(), {
  modelOptions: () => [],
  disabled: false,
  errors: () => [],
})

const emit = defineEmits<{
  'update-config': [
    nodeId: string,
    config: Record<string, unknown>,
    fieldKey: string,
  ]
  flush: []
}>()

const defaultConfig = getDefaultNodeConfig('question-classifier')
const config = computed<Record<string, unknown>>(() => ({
  ...defaultConfig,
  ...props.node.config,
}))
const variableGroups = computed(() =>
  buildWorkflowVariableGroups(props.definition, props.node.id),
)
const inputPath = computed(() => extractVariablePath(config.value.input))
const inputType = computed(() =>
  findVariable(variableGroups.value, inputPath.value)?.option.type ?? 'string',
)
const classes = computed<ClassDraft[]>(() => normalizeClasses(config.value.classes))
const classesModified = computed(() =>
  !sameValue(classes.value, normalizeClasses(defaultConfig.classes)),
)

/**
 * 把持久化类别归一化为可编辑草稿，同时保留既有 ID。
 *
 * @param value 节点配置中的类别数组。
 * @returns 类别草稿。
 */
function normalizeClasses(value: unknown): ClassDraft[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === 'object' && !Array.isArray(item),
    )
    .map((item, index) => ({
      id: String(item.id ?? `class_${index + 1}`).trim(),
      label: String(item.label ?? item.id ?? `类别 ${index + 1}`),
      description: String(item.description ?? ''),
    }))
    .filter((item) => item.id)
}

/**
 * 更新单个配置字段并保留完整节点配置。
 *
 * @param key 字段键。
 * @param value 新值。
 * @param flush 是否立即持久化。
 */
function updateField(key: string, value: unknown, flush = false) {
  if (props.disabled) return
  emit('update-config', props.node.id, {
    ...props.node.config,
    [key]: value,
  }, key)
  if (flush) emit('flush')
}

/**
 * 更新指定类别的可编辑字段。
 *
 * @param index 类别索引。
 * @param patch 待更新字段。
 */
function updateClass(index: number, patch: Partial<Pick<ClassDraft, 'label' | 'description'>>) {
  const next = classes.value.map((item, itemIndex) =>
    itemIndex === index ? { ...item, ...patch } : item,
  )
  updateField('classes', next)
}

/**
 * 追加一个具有稳定且唯一 ID 的类别。
 */
function addClass() {
  if (classes.value.length >= 32) return
  const used = new Set(classes.value.map((item) => item.id))
  let sequence = classes.value.length + 1
  while (used.has(`class_${sequence}`)) sequence += 1
  updateField('classes', [
    ...classes.value,
    {
      id: `class_${sequence}`,
      label: `类别 ${sequence}`,
      description: '',
    },
  ], true)
}

/**
 * 删除指定类别。
 *
 * @param index 类别索引。
 */
function removeClass(index: number) {
  if (classes.value.length <= 1) return
  updateField(
    'classes',
    classes.value.filter((_, itemIndex) => itemIndex !== index),
    true,
  )
}

/**
 * 返回字段校验错误。
 *
 * @param key 字段键。
 * @returns 错误文案。
 */
function errorFor(key: string) {
  return visibleFieldError(props.errors, key)
}

/**
 * 判断字段是否偏离默认配置。
 *
 * @param key 字段键。
 * @returns 是否已修改。
 */
function isFieldModified(key: string) {
  return isNodeParamModified(config.value[key], defaultConfig[key])
}

/**
 * 深度比较两个普通值。
 *
 * @param left 左值。
 * @param right 右值。
 * @returns 是否相同。
 */
function sameValue(left: unknown, right: unknown) {
  try {
    return JSON.stringify(left) === JSON.stringify(right)
  } catch {
    return false
  }
}
</script>

<style scoped>
.category-row {
  background: var(--surface);
}

.category-editor :deep(textarea) {
  background: var(--surface-2);
}

.param-card--modified {
  border-color: color-mix(in srgb, var(--primary) 24%, var(--line));
}
</style>
