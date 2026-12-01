<template>
  <Select
    v-if="isSelect"
    :model-value="modelValue"
    :disabled="disabled"
    @update:model-value="emitValue"
  >
    <SelectTrigger
      :id="resolvedInputId"
      class="h-9 w-full text-[12px]"
      :aria-label="field.label || field.key"
    >
      <SelectValue :placeholder="selectPlaceholder" />
    </SelectTrigger>
    <SelectContent>
      <SelectItem
        v-for="option in field.options"
        :key="option.value"
        :value="option.value"
      >
        {{ option.label }}
      </SelectItem>
    </SelectContent>
  </Select>

  <div v-else class="relative">
    <Input
      :id="resolvedInputId"
      :model-value="modelValue"
      :type="isSecret && !revealed ? 'password' : 'text'"
      :class="['h-9 text-[12px]', isSecret ? 'pr-9 font-mono' : '']"
      :placeholder="inputPlaceholder"
      :disabled="disabled"
      autocomplete="off"
      spellcheck="false"
      maxlength="8192"
      @update:model-value="emitValue"
    />
    <Button
      v-if="isSecret"
      variant="ghost"
      size="icon-sm"
      type="button"
      class="absolute right-1 top-1 !h-7 !w-7 text-subtle"
      :title="revealed ? '隐藏密钥' : '显示密钥'"
      :aria-label="revealed ? '隐藏密钥' : '显示密钥'"
      :disabled="disabled"
      @click="revealed = !revealed"
    >
      <EyeOff v-if="revealed" :size="13" />
      <Eye v-else :size="13" />
    </Button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ai-reflow/ui'
import { Eye, EyeOff } from 'lucide-vue-next'

const props = defineProps<{
  modelValue: string
  field: {
    key: string
    label?: string
    type?: string
    required?: boolean
    options?: Array<{ label: string; value: string }>
    placeholder?: string
  }
  inputId?: string
  placeholder?: string
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const revealed = ref(false)
const isSecret = computed(() => props.field.type === 'secret-input')
const isSelect = computed(() =>
  props.field.type === 'select' && Boolean(props.field.options?.length),
)
const resolvedInputId = computed(() =>
  props.inputId || `plugin-credential-${props.field.key}`,
)
const inputPlaceholder = computed(() =>
  props.placeholder
  || props.field.placeholder
  || `输入 ${props.field.label || props.field.key}`,
)
const selectPlaceholder = computed(() =>
  props.placeholder || props.field.placeholder || '请选择',
)

function emitValue(value: unknown) {
  emit('update:modelValue', String(value ?? ''))
}
</script>
