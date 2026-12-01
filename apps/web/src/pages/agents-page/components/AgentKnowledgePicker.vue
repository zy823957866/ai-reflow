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

    <div
      v-if="knowledgeBases.length"
      class="max-h-[190px] overflow-y-auto rounded-[7px] border border-line"
    >
      <label
        v-for="item in knowledgeBases"
        :key="item.id"
        class="flex cursor-pointer items-start gap-2.5 border-b border-line px-2.5 py-2.5 last:border-b-0"
        :class="isSelected(item.id) ? 'bg-primary-soft/45' : 'bg-surface hover:bg-[var(--surface-2)]'"
      >
        <Checkbox
          :model-value="isSelected(item.id)"
          class="mt-0.5 shrink-0"
          :disabled="disabled"
          @update:model-value="toggle(item.id, Boolean($event))"
        />
        <span class="min-w-0 flex-1">
          <span class="flex min-w-0 items-center gap-1.5">
            <strong class="truncate text-[12px] font-600 text-ink">{{ item.name }}</strong>
            <span
              class="inline-flex h-5 shrink-0 items-center rounded-[4px] px-1.5 text-[12px]"
              :class="statusClass(item.status)"
            >
              {{ statusLabel(item.status) }}
            </span>
          </span>
          <span
            class="mt-0.5 block truncate text-[12px] text-subtle"
            :title="item.description || '未填写说明'"
          >
            {{ item.description || '未填写说明' }}
          </span>
          <span class="mt-0.5 block text-[12px] text-subtle">
            {{ item.documents }} 个文档 · {{ item.chunks }} 个切片
          </span>
        </span>
      </label>
    </div>

    <div
      v-else
      class="flex h-16 items-center justify-center rounded-[7px] border border-dashed border-border-strong text-[12px] text-subtle"
    >
      暂无可用知识库
    </div>
  </div>
</template>

<script setup lang="ts">
import { Checkbox } from '@ai-reflow/ui'
import { BookOpen } from 'lucide-vue-next'
import type { KnowledgeBaseDto } from '../api'
import type { AgentKnowledgeStatus } from '../utils'

const props = defineProps<{
  modelValue: string[]
  knowledgeBases: KnowledgeBaseDto[]
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
}>()

/**
 * 判断知识库是否已挂载。
 *
 * @param id 知识库 ID。
 * @returns 是否选中。
 */
function isSelected(id: string) {
  return props.modelValue.includes(id)
}

/**
 * 切换知识库选择。
 *
 * @param id 知识库 ID。
 * @param selected 是否选中。
 */
function toggle(id: string, selected: boolean) {
  if (props.disabled) return
  const next = new Set(props.modelValue)
  if (selected) next.add(id)
  else next.delete(id)
  emit('update:modelValue', [...next])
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

/**
 * 获取索引状态视觉样式。
 *
 * @param status 索引状态。
 * @returns 样式类。
 */
function statusClass(status: AgentKnowledgeStatus) {
  return {
    ready: 'bg-success-soft text-success',
    indexing: 'bg-warning-soft text-warning',
    failed: 'bg-danger-soft text-danger',
  }[status]
}
</script>
