<template>
  <AlertDialog :open="open" @update:open="handleOpenChange">
    <AlertDialogContent class="w-[min(420px,calc(100vw-28px))]">
      <div class="flex items-start gap-3">
        <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning">
          <TriangleAlert :size="17" />
        </span>
        <div class="min-w-0 pt-0.5">
          <AlertDialogTitle class="m-0 text-[17px] font-700">离开编辑器</AlertDialogTitle>
          <AlertDialogDescription class="mb-0 mt-1.5 text-[12px] leading-[1.65] text-subtle">
            当前草稿还有未保存修改，是否保存后离开？
          </AlertDialogDescription>
        </div>
      </div>

      <div
        v-if="step === 2"
        class="mt-3 rounded-7px border border-line bg-surface-2 px-10px py-8px text-[12px] leading-1.6 text-muted"
      >
        再次确认后将保存草稿并离开当前页面。
      </div>

      <AlertDialogFooter class="mt-3">
        <template v-if="step === 1">
          <Button
            variant="outline"
            data-testid="leave-cancel"
            @click="handleOpenChange(false)"
          >
            取消
          </Button>
          <Button data-testid="leave-next" @click="step = 2">
            保存并离开
          </Button>
        </template>
        <template v-else>
          <Button
            variant="outline"
            data-testid="leave-back"
            @click="step = 1"
          >
            返回编辑
          </Button>
          <Button data-testid="leave-confirm" @click="confirmLeave">
            确认离开
          </Button>
        </template>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  Button,
} from '@ai-reflow/ui'
import { TriangleAlert } from 'lucide-vue-next'

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  confirm: []
}>()

const step = ref<1 | 2>(1)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    step.value = 1
  },
)

/**
 * 关闭弹框时同步父组件状态，遮挡层与 Esc 不会绕过两次确认。
 * @param open 目标开关状态。
 */
function handleOpenChange(open: boolean) {
  emit('update:open', open)
}

function confirmLeave() {
  emit('confirm')
  emit('update:open', false)
}
</script>
