<template>
  <AlertDialog :open="open" @update:open="handleOpenChange">
    <AlertDialogContent class="w-[min(420px,calc(100vw-28px))]">
      <div class="flex items-start gap-3">
        <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger">
          <TriangleAlert :size="17" />
        </span>
        <div class="min-w-0 pt-0.5">
          <AlertDialogTitle class="m-0 text-[17px] font-700">
            {{ title }}
          </AlertDialogTitle>
          <AlertDialogDescription class="mb-0 mt-1.5 text-[12px] leading-[1.65] text-subtle">
            <slot>{{ description }}</slot>
          </AlertDialogDescription>
        </div>
      </div>
      <p v-if="error" role="alert" class="m-0 text-[12px] text-danger">
        {{ error }}
      </p>
      <AlertDialogFooter class="mt-2">
        <AlertDialogCancel as-child>
          <Button variant="outline" :disabled="pending">取消</Button>
        </AlertDialogCancel>
        <Button
          variant="destructive"
          :data-testid="confirmTestId"
          :disabled="pending"
          @click="emit('confirm')"
        >
          <LoaderCircle v-if="pending" :size="14" class="animate-spin" />
          <Trash2 v-else :size="14" />
          {{ pending ? pendingText : confirmText }}
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>

<script setup lang="ts">
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  Button,
} from '@ai-reflow/ui'
import { LoaderCircle, Trash2, TriangleAlert } from 'lucide-vue-next'

const props = withDefaults(defineProps<{
  open: boolean
  title: string
  description?: string
  pending?: boolean
  error?: string
  confirmText?: string
  pendingText?: string
  confirmTestId?: string
}>(), {
  description: '',
  pending: false,
  error: '',
  confirmText: '确认删除',
  pendingText: '删除中',
  confirmTestId: 'confirm-delete',
})

const emit = defineEmits<{
  'update:open': [open: boolean]
  confirm: []
}>()

/**
 * 操作进行中禁止通过遮罩、Esc 或取消按钮关闭弹窗。
 *
 * @param open 目标开关状态。
 */
function handleOpenChange(open: boolean) {
  if (!open && props.pending) return
  emit('update:open', open)
}
</script>
