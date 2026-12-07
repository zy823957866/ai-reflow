<template>
  <Dialog v-model:open="open">
    <DialogContent class="w-[min(860px,calc(100vw-28px))]">
      <DialogTitle class="m-0 text-[17px] font-700">AI 优化提示词</DialogTitle>
      <DialogDescription class="mb-4 mt-1.5 text-[12px] leading-[1.6] text-subtle">
        对比原始提示词和模型优化结果，确认后再替换当前内容。
      </DialogDescription>

      <div class="grid min-h-0 grid-cols-2 gap-3 max-[760px]:grid-cols-1">
        <section class="flex min-w-0 flex-col gap-1.5">
          <span class="text-[12px] font-600 text-muted">原始提示词</span>
          <pre class="m-0 h-[min(360px,42vh)] overflow-y-auto whitespace-pre-wrap break-words rounded-[6px] border border-line bg-surface-2 p-3 font-sans text-[12px] leading-[1.65] text-muted">{{ original }}</pre>
        </section>
        <section class="flex min-w-0 flex-col gap-1.5">
          <span class="flex items-center gap-1.5 text-[12px] font-600 text-muted">
            优化结果
            <LoaderCircle
              v-if="loading"
              :size="12"
              class="animate-spin text-primary"
            />
          </span>
          <div class="h-[min(360px,42vh)] overflow-y-auto rounded-[6px] border border-line bg-surface p-3">
            <div
              v-if="loading"
              class="flex h-full items-center justify-center gap-2 text-[12px] text-subtle"
            >
              <LoaderCircle :size="14" class="animate-spin" />
              正在优化提示词
            </div>
            <p v-else-if="errorMessage" class="m-0 text-[12px] leading-[1.6] text-danger">
              {{ errorMessage }}
            </p>
            <pre
              v-else
              class="m-0 whitespace-pre-wrap break-words font-sans text-[12px] leading-[1.65] text-muted"
            >{{ optimized }}</pre>
          </div>
        </section>
      </div>

      <div class="mt-4 flex items-center justify-end gap-2">
        <Button variant="outline" type="button" :disabled="loading" @click="open = false">
          取消
        </Button>
        <Button
          type="button"
          :disabled="loading || !optimized.trim()"
          @click="apply"
        >
          <WandSparkles :size="13" />
          替换当前提示词
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ai-reflow/ui'
import {
  LoaderCircle,
  WandSparkles,
} from 'lucide-vue-next'

defineProps<{
  original: string
  optimized: string
  loading: boolean
  errorMessage: string
}>()

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  apply: []
}>()

/**
 * 将优化结果应用到当前系统提示词。
 */
function apply() {
  emit('apply')
  open.value = false
}
</script>
