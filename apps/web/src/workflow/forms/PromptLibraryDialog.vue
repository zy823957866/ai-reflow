<template>
  <Dialog v-model:open="open">
    <DialogContent
      class="flex h-[min(680px,calc(100vh-48px))] w-[min(920px,calc(100vw-28px))] flex-col gap-0 overflow-hidden p-0"
    >
      <header class="shrink-0 border-b border-line px-4 py-3.5 pr-12">
        <DialogTitle class="m-0 text-[16px] font-700">提示词库</DialogTitle>
        <DialogDescription class="mb-0 mt-1 text-[12px] text-subtle">
          浏览内置模板和已保存的提示词，选择一个应用到当前节点。
        </DialogDescription>
      </header>

      <div class="flex min-h-0 flex-1 max-[720px]:flex-col">
        <aside class="flex w-[300px] shrink-0 flex-col border-r border-line max-[720px]:h-[230px] max-[720px]:w-full max-[720px]:border-b max-[720px]:border-r-0">
          <div class="border-b border-line p-3">
            <div class="flex h-8 items-center gap-1.5 rounded-[6px] border border-line bg-surface-2 px-2">
              <Search :size="13" class="shrink-0 text-subtle" />
              <Input
                v-model="keyword"
                class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] shadow-none"
                placeholder="搜索名称或描述"
              />
            </div>
          </div>
          <div class="min-h-0 flex-1 overflow-y-auto p-2">
            <button
              v-for="prompt in filteredPrompts"
              :key="prompt.id"
              type="button"
              class="mb-1.5 flex w-full min-w-0 flex-col gap-1 rounded-[6px] border px-2.5 py-2 text-left transition-colors last:mb-0"
              :class="selectedId === prompt.id
                ? 'border-primary/35 bg-primary-soft'
                : 'border-transparent hover:border-line hover:bg-surface-2'"
              @click="selectedId = prompt.id"
            >
              <span class="flex min-w-0 items-center gap-1.5">
                <strong class="min-w-0 flex-1 truncate text-[12px] font-600 text-ink">
                  {{ prompt.name }}
                </strong>
                <span
                  v-if="prompt.builtIn"
                  class="shrink-0 rounded-[3px] bg-surface-3 px-1 py-0.5 text-[10px] text-subtle"
                >
                  内置
                </span>
              </span>
              <span class="line-clamp-2 text-[11px] leading-[1.45] text-subtle">
                {{ prompt.description || '未填写描述' }}
              </span>
            </button>
            <div
              v-if="!filteredPrompts.length"
              class="flex h-24 items-center justify-center text-[12px] text-subtle"
            >
              没有匹配的提示词
            </div>
          </div>
        </aside>

        <section class="flex min-h-0 min-w-0 flex-1 flex-col">
          <template v-if="selectedPrompt">
            <div class="shrink-0 border-b border-line px-4 py-3">
              <h3 class="m-0 text-[13px] font-650 text-ink">
                {{ selectedPrompt.name }}
              </h3>
              <p class="mb-0 mt-1 text-[12px] leading-[1.55] text-subtle">
                {{ selectedPrompt.description || '未填写描述' }}
              </p>
            </div>
            <div class="min-h-0 flex-1 overflow-y-auto p-4">
              <pre class="m-0 whitespace-pre-wrap break-words rounded-[6px] border border-line bg-surface-2 p-3 font-sans text-[12px] leading-[1.7] text-muted">{{ selectedPrompt.content }}</pre>
            </div>
            <footer class="flex shrink-0 justify-end gap-2 border-t border-line px-4 py-3">
              <Button variant="outline" type="button" @click="open = false">
                取消
              </Button>
              <Button type="button" @click="applyPrompt">
                <Check :size="13" />
                使用此提示词
              </Button>
            </footer>
          </template>
          <div
            v-else
            class="flex flex-1 items-center justify-center text-[12px] text-subtle"
          >
            选择左侧提示词查看详情
          </div>
        </section>
      </div>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
} from '@ai-reflow/ui'
import {
  Check,
  Search,
} from 'lucide-vue-next'
import type { PromptLibraryItem } from './promptLibrary'

const props = defineProps<{
  prompts: PromptLibraryItem[]
}>()

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  select: [prompt: PromptLibraryItem]
}>()

const keyword = ref('')
const selectedId = ref('')

const filteredPrompts = computed(() => {
  const search = keyword.value.trim().toLowerCase()
  if (!search) return props.prompts
  return props.prompts.filter((prompt) =>
    `${prompt.name} ${prompt.description}`
      .toLowerCase()
      .includes(search),
  )
})

const selectedPrompt = computed(() =>
  props.prompts.find((prompt) => prompt.id === selectedId.value),
)

watch(open, (visible) => {
  if (!visible) return
  keyword.value = ''
  selectedId.value = props.prompts[0]?.id ?? ''
})

/**
 * 将当前选中的提示词回传给节点面板。
 */
function applyPrompt() {
  if (!selectedPrompt.value) return
  emit('select', selectedPrompt.value)
  open.value = false
}
</script>
