<template>
  <div class="json-field flex flex-col gap-5px">
    <div class="overflow-hidden border border-line rounded-7px bg-surface-2">
      <div class="flex h-29px items-center justify-between border-b border-line px-9px font-mono text-[12px] text-subtle">
        <span>{{ languageLabel }}</span>
        <Button
          type="button"
          variant="link"
          size="xs"
          class="text-subtle"
          :disabled="disabled"
          @click="format"
        >
          格式化
        </Button>
      </div>
      <Textarea
        v-model="text"
        class="min-h-88px w-full resize-y border-0 rounded-0 bg-transparent p-9px font-mono text-[12px] leading-1.6 text-muted"
        spellcheck="false"
        :placeholder="placeholder"
        :disabled="disabled"
        @input="handleInput"
      />
    </div>
    <span v-if="invalid" class="text-[12px] leading-1.45 text-danger">JSON 格式有误</span>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { Button, Textarea } from '@ai-reflow/ui'

const props = withDefaults(defineProps<{
  modelValue?: unknown
  disabled?: boolean
  placeholder?: string
  languageLabel?: string
}>(), {
  disabled: false,
  placeholder: '{}',
  languageLabel: 'JSON',
})

const emit = defineEmits<{
  'update:modelValue': [value: unknown]
}>()

const text = ref(toText(props.modelValue))
const invalid = ref(false)
let lastEmitted = serialize(props.modelValue)

watch(
  () => props.modelValue,
  (value) => {
    const serialized = serialize(value)
    if (serialized === lastEmitted) return
    text.value = toText(value)
    invalid.value = false
    lastEmitted = serialized
  },
  { deep: true },
)

function toText(value: unknown) {
  if (typeof value === 'string') return value
  if (value === undefined) return ''
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function serialize(value: unknown) {
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function handleInput() {
  const trimmed = text.value.trim()
  if (!trimmed) {
    invalid.value = false
    lastEmitted = serialize(undefined)
    emit('update:modelValue', undefined)
    return
  }
  try {
    const value = JSON.parse(trimmed)
    invalid.value = false
    lastEmitted = serialize(value)
    emit('update:modelValue', value)
  } catch {
    invalid.value = true
  }
}

function format() {
  try {
    text.value = JSON.stringify(JSON.parse(text.value), null, 2)
    invalid.value = false
  } catch {
    invalid.value = true
  }
}
</script>
