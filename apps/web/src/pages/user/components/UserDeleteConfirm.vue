<template>
  <AlertDialog :open="open" @update:open="emit('update:open', $event)">
    <AlertDialogContent class="w-[min(420px,calc(100vw-28px))]">
      <div class="flex items-start gap-3">
        <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger">
          <TriangleAlert :size="17" />
        </span>
        <div class="min-w-0 pt-0.5">
          <AlertDialogTitle class="m-0 text-[17px] font-700">删除用户</AlertDialogTitle>
          <AlertDialogDescription class="mb-0 mt-1.5 text-[12px] leading-[1.65] text-subtle">
            确定删除
            <strong class="font-600 text-ink">{{ user?.username ?? '该用户' }}</strong>
            <template v-if="user">（{{ user.userNo }}）</template>
            吗？删除后该账号将无法登录，并从用户列表中移除。
          </AlertDialogDescription>
        </div>
      </div>
      <p v-if="error" role="alert" class="m-0 text-[12px] text-danger">{{ error }}</p>
      <AlertDialogFooter class="mt-2">
        <AlertDialogCancel as-child>
          <Button variant="outline" :disabled="deleting">取消</Button>
        </AlertDialogCancel>
        <Button
          variant="destructive"
          data-testid="confirm-delete-user"
          :disabled="deleting || !user"
          @click="emit('confirm')"
        >
          <LoaderCircle v-if="deleting" :size="14" class="animate-spin" />
          <Trash2 v-else :size="14" />
          {{ deleting ? '删除中' : '确认删除' }}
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
import type { AuthUser } from '../api'

defineProps<{
  open: boolean
  user: AuthUser | null
  deleting: boolean
  error: string
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  confirm: []
}>()
</script>
