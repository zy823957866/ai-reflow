<template>
  <div class="space-y-2">
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-1.5">
        <BookOpen :size="13" class="shrink-0 text-subtle" />
        <strong class="text-[12px] font-600 text-ink">知识检索</strong>
      </div>
      <span class="shrink-0 text-[12px] text-subtle">
        已选 {{ modelValue.length }} 个
      </span>
    </div>

    <MultiSelectDropdown
      :model-value="modelValue"
      :groups="groups"
      :disabled="disabled || !knowledgeBases.length"
      placeholder="选择知识库"
      @update:model-value="$emit('update:modelValue', $event)"
    />

    <SelectedResourceList
      :items="selectedItems"
      :disabled="disabled"
      @remove="removeKnowledge"
    />

    <div
      v-if="!knowledgeBases.length"
      class="flex h-9 items-center justify-center rounded-[6px] border border-dashed border-border-strong text-[12px] text-subtle"
    >
      暂无可用知识库
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { BookOpen } from 'lucide-vue-next'
import type { KnowledgeBaseDto } from '../api'
import type {
  AgentKnowledgeStatus,
  MultiSelectGroup,
  SelectedResourceItem,
} from '../utils'
import MultiSelectDropdown from './MultiSelectDropdown.vue'
import SelectedResourceList from './SelectedResourceList.vue'

const props = defineProps<{
  modelValue: string[]
  knowledgeBases: KnowledgeBaseDto[]
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
}>()

const groups = computed<MultiSelectGroup[]>(() => [{
  id: 'knowledge',
  label: '知识库',
  options: props.knowledgeBases.map((item) => ({
    id: item.id,
    title: item.name,
    description: [
      statusLabel(item.status),
      `${item.documents} 个文档`,
      `${item.chunks} 个切片`,
      item.description || '未填写说明',
    ].join(' · '),
  })),
}])

const selectedItems = computed<SelectedResourceItem[]>(() =>
  props.modelValue.flatMap((id) => {
    const item = props.knowledgeBases.find((base) => base.id === id)
    if (!item) return []
    return [{
      id,
      title: item.name,
      description: `${statusLabel(item.status)} · ${item.documents} 个文档 · ${item.chunks} 个切片`,
    }]
  }),
)

/**
 * 移除已选知识库。
 *
 * @param id 知识库 ID。
 */
function removeKnowledge(id: string) {
  emit(
    'update:modelValue',
    props.modelValue.filter((item) => item !== id),
  )
}

/**
 * 获取索引状态文案。
 *
 * @param status 索引状态。
 * @returns 状态文案。
 */
function statusLabel(status: AgentKnowledgeStatus) {
  return {
    ready: '就绪',
    indexing: '索引中',
    failed: '失败',
  }[status]
}
</script>
