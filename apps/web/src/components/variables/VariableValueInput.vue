<template>
  <div class="variable-value-input min-w-0">
    <VariablePicker
      v-if="resolvedVariable"
      :groups="groups"
      :model-value="variablePath"
      :disabled="disabled"
      @update:model-value="selectVariable"
    />
    <div v-else class="flex min-w-0 items-center gap-4px">
      <Input
        class="h-30px min-w-0 flex-1 px-7px font-mono text-[12px]"
        :model-value="literalText"
        :placeholder="placeholder"
        :disabled="disabled"
        @update:model-value="updateLiteral(String($event))"
        @blur="$emit('blur')"
      />
      <Popover v-model:open="open">
        <PopoverTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="!h-24px !w-24px shrink-0 text-primary"
            title="插入变量"
            :disabled="disabled"
          >
            <Braces :size="12" />
          </Button>
        </PopoverTrigger>
        <PopoverContent class="w-[320px] max-w-[calc(100vw-24px)] p-0" align="start">
          <VariableOptionsList
            :groups="groups"
            :disabled="disabled"
            @select="selectVariable"
          />
        </PopoverContent>
      </Popover>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { Braces } from 'lucide-vue-next'
import {
  Button,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@ai-reflow/ui'
import VariableOptionsList from './VariableOptionsList.vue'
import VariablePicker from './VariablePicker.vue'
import {
  extractVariablePath,
  findVariable,
  toVariableExpression,
  type VariableGroup,
} from './types'

const props = withDefaults(defineProps<{
  modelValue?: unknown
  groups: VariableGroup[]
  placeholder?: string
  disabled?: boolean
}>(), {
  placeholder: '参数值',
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: unknown]
  blur: []
}>()

const open = ref(false)
const variablePath = computed(() => extractVariablePath(props.modelValue))
const resolvedVariable = computed(() =>
  findVariable(props.groups, variablePath.value),
)
const literalText = computed(() => {
  const value = props.modelValue
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
})

/**
 * 将选中的变量路径写入字段。
 * @param path 变量路径。
 */
function selectVariable(path: string) {
  emit(
    'update:modelValue',
    path ? toVariableExpression(path) : '',
  )
  open.value = false
}

/**
 * 将文本解析为字面量并写入字段。
 * @param text 输入文本。
 */
function updateLiteral(text: string) {
  if (!text) {
    emit('update:modelValue', '')
    return
  }
  try {
    const parsed: unknown = JSON.parse(text)
    emit(
      'update:modelValue',
      typeof parsed === 'string' && !text.startsWith('"')
        ? text
        : parsed,
    )
  } catch {
    emit('update:modelValue', text)
  }
}
</script>
