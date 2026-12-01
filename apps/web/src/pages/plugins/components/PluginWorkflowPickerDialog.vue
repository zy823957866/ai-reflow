<template>
  <Dialog :open="open" @update:open="$emit('update:open', $event)">
    <DialogContent class="w-[min(540px,calc(100vw-32px))]" :show-close="false">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <DialogTitle class="text-[15px] font-700 text-ink">
            添加“{{ method?.name }}”到工作流
          </DialogTitle>
          <DialogDescription class="mt-1 block text-[12px] text-subtle">
            {{ entry?.name }} · 将在目标画布创建一个独立方法节点
          </DialogDescription>
        </div>
        <DialogClose as-child>
          <Button variant="ghost" size="icon" title="关闭工作流选择" aria-label="关闭工作流选择">
            <X :size="15" />
          </Button>
        </DialogClose>
      </div>

      <div class="mt-4 flex items-center gap-2 rounded-[7px] border border-line bg-[var(--surface-2)] p-2.5">
        <Search :size="14" class="shrink-0 text-subtle" />
        <Input
          v-model="search"
          class="h-7 border-0 bg-transparent px-0 text-[12px] shadow-none"
          placeholder="搜索工作流"
          aria-label="搜索工作流"
        />
      </div>

      <div class="mt-3 max-h-[320px] overflow-y-auto">
        <Button
          v-for="workflow in filteredWorkflows"
          :key="workflow.id"
          variant="unstyled"
          type="button"
          class="flex w-full items-center gap-3 rounded-[6px] border px-3 py-2.5 text-left"
          :class="selectedId === workflow.id
            ? 'border-[#c3bdf9] bg-primary-soft'
            : 'border-transparent hover:bg-[var(--surface-2)]'"
          @click="selectedId = workflow.id"
        >
          <span
            class="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px]"
            :class="selectedId === workflow.id
              ? 'bg-primary text-white'
              : 'bg-surface-3 text-subtle'"
          >
            <Workflow :size="15" />
          </span>
          <span class="min-w-0 flex-1">
            <strong class="block truncate text-[12px] text-ink">{{ workflow.name }}</strong>
            <small class="mt-0.5 block truncate text-[11px] text-subtle">
              {{ workflow.nodeCount }} 个节点 · {{ workflow.status }}
            </small>
          </span>
          <Check
            v-if="selectedId === workflow.id"
            :size="15"
            class="shrink-0 text-primary"
          />
        </Button>
        <div
          v-if="!filteredWorkflows.length"
          class="flex h-[120px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
        >
          <SearchX :size="20" />
          没有匹配的工作流
        </div>
      </div>

      <DialogFooter class="mt-4">
        <Button variant="outline" @click="$emit('update:open', false)">取消</Button>
        <Button :disabled="!selectedId || submitting" @click="confirm">
          <LoaderCircle v-if="submitting" :size="13" class="animate-spin" />
          <Plus v-else :size="13" />
          {{ submitting ? '正在添加' : '添加并打开工作流' }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Input,
} from '@ai-reflow/ui'
import {
  Check,
  LoaderCircle,
  Plus,
  Search,
  SearchX,
  Workflow,
  X,
} from 'lucide-vue-next'
import type {
  PluginEntry,
  PluginMethod,
  PluginWorkflow,
} from '../types'

const props = defineProps<{
  open: boolean
  entry?: PluginEntry
  method?: PluginMethod
  workflows: PluginWorkflow[]
  submitting?: boolean
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  confirm: [workflowId: string]
}>()

const search = ref('')
const selectedId = ref('')
const filteredWorkflows = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  if (!keyword) return props.workflows
  return props.workflows.filter(
    (workflow) =>
      workflow.name.toLowerCase().includes(keyword)
      || workflow.description.toLowerCase().includes(keyword),
  )
})

watch(
  () => props.open,
  (open) => {
    if (!open) return
    search.value = ''
    selectedId.value = props.workflows[0]?.id ?? ''
  },
  { immediate: true },
)

function confirm() {
  if (!selectedId.value || props.submitting) return
  emit('confirm', selectedId.value)
}
</script>
