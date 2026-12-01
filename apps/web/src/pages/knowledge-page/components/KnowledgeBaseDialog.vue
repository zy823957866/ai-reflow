<template>
  <Dialog :open="open" @update:open="$emit('update:open', $event)">
      <DialogContent class="w-[min(480px,calc(100vw-28px))]">
        <DialogTitle class="m-0 text-[17px] font-700">{{ knowledgeBase ? '编辑知识库' : '新建知识库' }}</DialogTitle>
        <form class="flex flex-col gap-3" @submit.prevent="submit">
          <div class="flex flex-col gap-1.5">
            <Label for="knowledge-base-name">名称</Label>
            <Input id="knowledge-base-name" v-model="name" placeholder="例如：售后政策中心" autofocus />
          </div>
          <div class="flex flex-col gap-1.5">
            <Label for="knowledge-base-description">描述</Label>
            <Textarea id="knowledge-base-description" v-model="description" rows="3" placeholder="说明文档范围与使用场景" />
          </div>
          <div
            v-if="!knowledgeBase"
            class="flex items-center justify-between gap-3 rounded-[6px] border border-line bg-[var(--surface-2)] px-3 py-2 text-[12px]"
          >
            <span class="shrink-0 text-subtle">本地向量化</span>
            <span class="min-w-0 truncate text-muted">
              <code class="font-mono text-ink">nomic-embed-text</code>
              <span class="mx-1 text-subtle">·</span>
              <strong class="font-600 text-ink">768</strong><span class="text-subtle"> 维</span>
            </span>
          </div>
          <DialogFooter class="mt-2">
            <DialogClose as-child><Button variant="outline">取消</Button></DialogClose>
            <Button type="submit" :disabled="!name.trim() || saving">
              {{ saving ? '保存中...' : knowledgeBase ? '保存修改' : '创建知识库' }}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import type { KnowledgeBaseItem } from '../types'

const props = defineProps<{
  open: boolean
  knowledgeBase?: KnowledgeBaseItem
  saving: boolean
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  submit: [value: { name: string; description: string }]
}>()

/** 表单字段：知识库名称 */
const name = ref('')
/** 表单字段：知识库描述 */
const description = ref('')

// 弹窗打开时回填当前知识库信息（新建则为空）
watch(
  () => [props.open, props.knowledgeBase] as const,
  ([open, knowledgeBase]) => {
    if (!open) return
    name.value = knowledgeBase?.name ?? ''
    description.value = knowledgeBase?.description ?? ''
  },
  { immediate: true },
)

/** 提交表单：去空白后把名称与描述抛给父组件 */
function submit() {
  if (!name.value.trim() || props.saving) return
  emit('submit', {
    name: name.value.trim(),
    description: description.value.trim(),
  })
}
</script>
