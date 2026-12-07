<template>
  <Dialog v-model:open="open">
    <DialogContent class="w-[min(560px,calc(100vw-28px))]">
      <DialogTitle class="m-0 text-[17px] font-700">加入提示词库</DialogTitle>
      <DialogDescription class="mb-4 mt-1.5 text-[12px] leading-[1.6] text-subtle">
        保存后可在大模型节点的提示词库中直接复用。
      </DialogDescription>

      <form class="flex flex-col gap-3.5" @submit.prevent="submit">
        <div class="flex flex-col gap-1.5">
          <Label for="prompt-library-name">提示词名称</Label>
          <Input
            id="prompt-library-name"
            v-model="name"
            maxlength="80"
            placeholder="例如：售后回复规范"
            autofocus
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <Label for="prompt-library-description">提示词描述</Label>
          <Textarea
            id="prompt-library-description"
            v-model="description"
            class="min-h-[72px] resize-y px-2.5 py-2 text-[12px] leading-[1.6]"
            maxlength="240"
            placeholder="简要说明这个提示词的用途和适用场景。"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <Label>提示词内容</Label>
          <pre class="prompt-preview m-0 max-h-[300px] overflow-y-auto overscroll-contain whitespace-pre-wrap break-words rounded-[6px] border border-line bg-surface-2 p-2.5 font-sans text-[12px] leading-[1.65] text-muted">{{ prompt }}</pre>
        </div>
        <p v-if="errorMessage" class="m-0 text-[12px] text-danger">
          {{ errorMessage }}
        </p>
        <div class="flex justify-end gap-2 pt-1">
          <Button variant="outline" type="button" @click="open = false">
            取消
          </Button>
          <Button type="submit">
            <BookPlus :size="13" />
            保存到提示词库
          </Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  Label,
  Textarea,
} from '@ai-reflow/ui'
import { BookPlus } from 'lucide-vue-next'
import { addPromptToLibrary } from './promptLibrary'
import { notifyError, notifySuccess } from '@/shared/toast'

const props = defineProps<{
  prompt: string
  suggestedName: string
}>()

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  saved: []
}>()

const name = ref('')
const description = ref('')
const errorMessage = ref('')

watch(open, (visible) => {
  if (!visible) return
  name.value = props.suggestedName
  description.value = ''
  errorMessage.value = ''
})

/**
 * 保存当前提示词到浏览器本地提示词库。
 */
function submit() {
  errorMessage.value = ''
  try {
    addPromptToLibrary({
      name: name.value,
      description: description.value,
      content: props.prompt,
    })
    notifySuccess('已加入提示词库', name.value.trim() || '未命名提示词')
    open.value = false
    emit('saved')
  } catch (error) {
    errorMessage.value = error instanceof Error
      ? error.message
      : '提示词保存失败。'
    notifyError({
      title: '提示词保存失败',
      description: errorMessage.value,
    })
  }
}
</script>

<style scoped>
.prompt-preview {
  scrollbar-color: color-mix(in srgb, var(--ink-3) 48%, transparent) transparent;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
}

.prompt-preview::-webkit-scrollbar {
  width: 8px;
}

.prompt-preview::-webkit-scrollbar-thumb {
  border: 2px solid transparent;
  border-radius: 8px;
  background: color-mix(in srgb, var(--ink-3) 48%, transparent);
  background-clip: padding-box;
}
</style>
