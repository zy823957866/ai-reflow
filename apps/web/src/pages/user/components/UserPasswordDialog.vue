<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent class="w-[min(420px,calc(100vw-28px))]">
      <DialogTitle class="m-0 text-[17px] font-700">修改密码</DialogTitle>
      <DialogDescription class="mb-4 mt-1.5 text-[12px] leading-[1.6] text-subtle">
        为
        <strong class="font-600 text-ink">{{ user?.username ?? '该用户' }}</strong>
        <template v-if="user">（{{ user.userNo }}）</template>
        设置新的登录密码。
      </DialogDescription>
      <form class="flex flex-col gap-3" @submit.prevent="submit">
        <div class="flex flex-col gap-1.5">
          <Label for="user-password-new">新密码</Label>
          <div class="relative">
            <Input
              id="user-password-new"
              v-model="password"
              data-testid="user-password-new"
              placeholder="6 至 16 位新密码"
              :type="passwordVisible ? 'text' : 'password'"
              minlength="6"
              maxlength="16"
              autocomplete="new-password"
              class="pr-10"
              :disabled="submitting"
            />
            <Button
              variant="unstyled"
              type="button"
              class="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[5px] text-subtle transition-colors hover:bg-[var(--surface-3)] hover:text-ink"
              :aria-label="passwordVisible ? '隐藏密码' : '显示密码'"
              @click="passwordVisible = !passwordVisible"
            >
              <EyeOff v-if="passwordVisible" :size="15" />
              <Eye v-else :size="15" />
            </Button>
          </div>
        </div>
        <div class="flex flex-col gap-1.5">
          <Label for="user-password-confirm">确认新密码</Label>
          <div class="relative">
            <Input
              id="user-password-confirm"
              v-model="confirmation"
              data-testid="user-password-confirm"
              placeholder="请再次输入新密码"
              :type="confirmationVisible ? 'text' : 'password'"
              minlength="6"
              maxlength="16"
              autocomplete="new-password"
              class="pr-10"
              :disabled="submitting"
            />
            <Button
              variant="unstyled"
              type="button"
              class="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[5px] text-subtle transition-colors hover:bg-[var(--surface-3)] hover:text-ink"
              :aria-label="confirmationVisible ? '隐藏确认密码' : '显示确认密码'"
              @click="confirmationVisible = !confirmationVisible"
            >
              <EyeOff v-if="confirmationVisible" :size="15" />
              <Eye v-else :size="15" />
            </Button>
          </div>
        </div>
        <p v-if="displayError" role="alert" class="text-[12px] text-danger">{{ displayError }}</p>
        <DialogFooter class="mt-2">
          <DialogClose as-child>
            <Button variant="outline" type="button" :disabled="submitting">取消</Button>
          </DialogClose>
          <Button type="submit" :disabled="submitting || !user">
            <LoaderCircle v-if="submitting" :size="14" class="animate-spin" />
            {{ submitting ? '保存中' : '保存密码' }}
          </Button>
        </DialogFooter>
      </form>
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
  Label,
} from '@ai-reflow/ui'
import { Eye, EyeOff, LoaderCircle } from 'lucide-vue-next'
import type { AuthUser } from '../api'

const props = defineProps<{
  open: boolean
  user: AuthUser | null
  submitting: boolean
  error: string
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  submit: [password: string]
}>()

const password = ref('')
const confirmation = ref('')
const passwordVisible = ref(false)
const confirmationVisible = ref(false)
const localError = ref('')
const displayError = computed(() => localError.value || props.error)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    password.value = ''
    confirmation.value = ''
    passwordVisible.value = false
    confirmationVisible.value = false
    localError.value = ''
  },
  { immediate: true },
)

/**
 * 校验新密码并交给页面提交。
 */
function submit() {
  localError.value = ''
  if (!password.value.trim()) {
    localError.value = '请输入新密码。'
    return
  }
  if (password.value.length < 6 || password.value.length > 16) {
    localError.value = '密码长度必须为 6 至 16 位。'
    return
  }
  if (password.value !== confirmation.value) {
    localError.value = '两次输入的密码不一致。'
    return
  }
  emit('submit', password.value)
}
</script>
