<template>
  <div class="space-y-2">
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-1.5">
        <BookOpen :size="13" class="shrink-0 text-subtle" />
        <strong class="text-[12px] font-600 text-ink">知识库</strong>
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
      :placeholder="loading ? '正在读取知识库' : '选择知识库'"
      @update:model-value="$emit('update:modelValue', $event)"
    />

    <SelectedResourceList
      :items="selectedItems"
      :disabled="disabled"
      @remove="removeKnowledge"
    />

    <div
      v-if="!loading && !options.length"
      class="flex h-9 items-center justify-center rounded-[6px] border border-dashed border-border-strong text-[12px] text-subtle"
    >
      暂无可用知识库
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { BookOpen, LoaderCircle } from 'lucide-vue-next'
import MultiSelectDropdown from '@/pages/agents-page/components/MultiSelectDropdown.vue'
import SelectedResourceList from '@/pages/agents-page/components/SelectedResourceList.vue'
import type { SelectedResourceItem } from '@/pages/agents-page/utils'
import type { SelectOption } from '@/shared/types'

const props = withDefaults(defineProps<{
  modelValue: string[]
  options: SelectOption[]
  disabled?: boolean
  loading?: boolean
}>(), {
  disabled: false,
  loading: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
}>()

const groups = computed(() => [{
  id: 'knowledge',
  label: '知识库',
  options: props.options.map((option) => ({
    id: option.value,
    title: option.label,
    description: option.description || '用于补充本轮回答的知识范围。',
  })),
}])

const selectedItems = computed<SelectedResourceItem[]>(() =>
  props.modelValue.map((id) => {
    const option = props.options.find((item) => item.value === id)
    return {
      id,
      title: option?.label ?? id,
      description: option?.description
        ?? '知识库当前不可用，配置已保留。',
    }
  }),
)

/**
 * 移除已选知识库。
 * @param id 知识库 ID。
 */
function removeKnowledge(id: string) {
  emit(
    'update:modelValue',
    props.modelValue.filter((item) => item !== id),
  )
}
</script>
