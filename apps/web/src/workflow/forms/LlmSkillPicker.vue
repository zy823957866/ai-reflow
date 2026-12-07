<template>
  <div class="space-y-2">
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-1.5">
        <Sparkles :size="13" class="shrink-0 text-subtle" />
        <strong class="text-[12px] font-600 text-ink">技能</strong>
        <LoaderCircle
          v-if="loading"
          :size="12"
          class="shrink-0 animate-spin text-subtle"
        />
      </div>
      <span class="shrink-0 text-[12px] text-subtle">
        已添加 {{ modelValue.length }} 个
      </span>
    </div>

    <MultiSelectDropdown
      :model-value="modelValue"
      :groups="groups"
      :disabled="disabled || loading || !options.length"
      :placeholder="loading ? '正在读取技能' : '选择技能'"
      @update:model-value="updateValue"
    />

    <SelectedResourceList
      :items="selectedItems"
      :disabled="disabled"
      @remove="removeSkill"
    />

    <div
      v-if="!loading && !options.length"
      class="flex h-9 items-center justify-center rounded-[6px] border border-dashed border-border-strong text-[12px] text-subtle"
    >
      暂无已安装技能
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { LoaderCircle, Sparkles } from 'lucide-vue-next'
import MultiSelectDropdown from '@/pages/agents-page/components/MultiSelectDropdown.vue'
import SelectedResourceList from '@/pages/agents-page/components/SelectedResourceList.vue'
import type { SelectedResourceItem } from '@/pages/agents-page/utils'
import type { SelectOption } from '@/shared/types'

const props = withDefaults(defineProps<{
  modelValue: string[]
  options: SelectOption[]
  disabled?: boolean
  loading?: boolean
  max?: number
}>(), {
  disabled: false,
  loading: false,
  max: 5,
})

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
}>()

const groups = computed(() => [{
  id: 'skills',
  label: '已安装技能',
  options: props.options.map((option) => {
    const selected = props.modelValue.includes(option.value)
    const limitReached = !selected && props.modelValue.length >= props.max
    return {
      id: option.value,
      title: option.label,
      description: option.description || '为模型提供额外执行能力。',
      disabled: limitReached,
      unavailableReason: limitReached
        ? `最多选择 ${props.max} 个技能`
        : undefined,
    }
  }),
}])

const selectedItems = computed<SelectedResourceItem[]>(() =>
  props.modelValue.map((id) => {
    const option = props.options.find((item) => item.value === id)
    return {
      id,
      title: option?.label ?? id,
      description: option?.description
        ?? '技能当前不可用，配置已保留。',
    }
  }),
)

/**
 * 限制技能数量后同步选择。
 * @param value 新选择。
 */
function updateValue(value: string[]) {
  emit('update:modelValue', value.slice(0, props.max))
}

/**
 * 移除已选技能。
 * @param id 技能安装 ID。
 */
function removeSkill(id: string) {
  emit(
    'update:modelValue',
    props.modelValue.filter((item) => item !== id),
  )
}
</script>
