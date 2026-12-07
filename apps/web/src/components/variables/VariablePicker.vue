<template>
  <div class="variable-picker min-w-0">
    <Popover v-model:open="open">
      <div
        v-if="selected"
        class="flex h-30px min-w-0 items-center border border-line rounded-6px bg-surface pr-4px hover:border-border-strong"
      >
        <PopoverTrigger as-child>
          <Button
            type="button"
            variant="unstyled"
            class="flex h-full min-w-0 flex-1 justify-start items-center gap-5px border-0 bg-transparent px-7px text-left text-[12px]"
            :disabled="disabled"
            :title="selectedLabel"
          >
            <span class="min-w-0 truncate text-subtle">{{ selected.group.label }}</span>
            <span class="shrink-0 text-subtle">/</span>
            <span class="max-w-72px shrink-0 truncate font-500 text-[#2563EB]">{{ selected.option.label }}</span>
            <span class="shrink-0 text-subtle">{{ selected.option.type }}</span>
          </Button>
        </PopoverTrigger>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          class="!h-20px !w-20px shrink-0 text-subtle"
          title="清除变量"
          :disabled="disabled"
          @click="clear"
        >
          <X :size="12" />
        </Button>
      </div>
      <PopoverTrigger v-else as-child>
        <Button
          type="button"
          variant="outline"
          class="h-30px w-full justify-start gap-5px border-dashed px-7px text-[12px] text-subtle"
          :disabled="disabled"
        >
          <Braces :size="12" />
          <span>{{ placeholder }}</span>
          <ChevronDown :size="12" class="ml-auto" />
        </Button>
      </PopoverTrigger>
      <PopoverContent class="w-[320px] max-w-[calc(100vw-24px)] p-0" align="start">
        <VariableOptionsList
          :groups="groups"
          :selected-path="modelValue"
          :disabled="disabled"
          @select="select"
        />
      </PopoverContent>
    </Popover>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { Braces, ChevronDown, X } from 'lucide-vue-next'
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@ai-reflow/ui'
import VariableOptionsList from './VariableOptionsList.vue'
import {
  findVariable,
  type VariableGroup,
} from './types'

const props = withDefaults(defineProps<{
  groups: VariableGroup[]
  modelValue?: string
  placeholder?: string
  disabled?: boolean
}>(), {
  modelValue: '',
  placeholder: '选择变量',
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [path: string]
}>()

const open = ref(false)
const selected = computed(() => findVariable(props.groups, props.modelValue))
const selectedLabel = computed(() => {
  if (!selected.value) return ''
  const { group, option } = selected.value
  return `${group.label} / ${option.label} ${option.type}`
})

/**
 * 选择变量并关闭下拉框。
 * @param path 变量路径。
 */
function select(path: string) {
  emit('update:modelValue', path)
  open.value = false
}

/**
 * 清除当前变量。
 */
function clear() {
  emit('update:modelValue', '')
}
</script>
