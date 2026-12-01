<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent class="w-[min(440px,calc(100vw-28px))]">
      <DialogTitle class="m-0 text-[17px] font-700">{{ title }}</DialogTitle>
      <DialogDescription class="mb-4 mt-1.5 text-[12px] leading-[1.6] text-subtle">
        {{ description }}
      </DialogDescription>
      <form class="flex flex-col gap-3" @submit.prevent="submit">
        <div class="flex flex-col gap-1.5">
          <Label for="user-form-username">用户姓名</Label>
          <Input
            id="user-form-username"
            v-model="form.username"
            data-testid="user-form-username"
            placeholder="例如 zhangsan"
            autocomplete="off"
            :disabled="submitting"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <Label for="user-form-no">工号</Label>
          <Input
            id="user-form-no"
            v-model="form.userNo"
            data-testid="user-form-no"
            placeholder="例如 E1001"
            autocomplete="off"
            :disabled="submitting"
          />
        </div>
        <div v-if="mode === 'create'" class="flex flex-col gap-1.5">
          <Label for="user-form-password">密码</Label>
          <div class="relative">
            <Input
              id="user-form-password"
              v-model="form.password"
              data-testid="user-form-password"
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
              data-testid="user-form-password-toggle"
              @click="passwordVisible = !passwordVisible"
            >
              <EyeOff v-if="passwordVisible" :size="15" />
              <Eye v-else :size="15" />
            </Button>
          </div>
        </div>
        <div class="flex flex-col gap-1.5">
          <Label for="user-form-role">角色</Label>
          <Select :model-value="form.role" disabled>
            <SelectTrigger id="user-form-role" data-testid="user-form-role" aria-label="角色">
              <SelectValue placeholder="选择角色" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="admin">管理员</SelectItem>
              <SelectItem value="member">成员</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div class="flex items-center justify-between rounded-[6px] border border-line px-3 py-2.5">
          <div>
            <div class="text-[12px] font-600">账号状态</div>
            <div class="mt-0.5 text-[11px] text-subtle">
              {{ statusHint }}
            </div>
          </div>
          <Switch
            :model-value="form.status"
            :disabled="submitting || lockStatus"
            data-testid="user-form-status"
            aria-label="用户账号状态"
            @update:model-value="form.status = $event"
          />
        </div>
        <p v-if="displayError" role="alert" class="text-[12px] text-danger">{{ displayError }}</p>
        <DialogFooter class="mt-2">
          <DialogClose as-child>
            <Button variant="outline" type="button" :disabled="submitting">取消</Button>
          </DialogClose>
          <Button type="submit" :disabled="submitting || (mode === 'edit' && !user)">
            <LoaderCircle v-if="submitting" :size="14" class="animate-spin" />
            {{ submitLabel }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@ai-reflow/ui'
import { Eye, EyeOff, LoaderCircle } from 'lucide-vue-next'
import type { AuthRole, AuthUser } from '../api'
import { USER_CREATE_DEFAULTS, statusForSwitch } from '../utils'

const props = defineProps<{
  open: boolean
  mode: 'create' | 'edit'
  user: AuthUser | null
  submitting: boolean
  error: string
  lockStatus: boolean
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  submit: [value: {
    username: string
    userNo: string
    status: 0 | 1
    password?: string
  }]
}>()

const form = reactive({
  username: '',
  userNo: '',
  password: USER_CREATE_DEFAULTS.password,
  role: USER_CREATE_DEFAULTS.role as AuthRole,
  status: true,
})
const passwordVisible = ref(false)
const localError = ref('')

const isEdit = computed(() => props.mode === 'edit')
const title = computed(() => isEdit.value ? '编辑用户' : '新增用户')
const description = computed(() =>
  isEdit.value
    ? '角色不可修改，账号信息保存后立即生效。'
    : '新账号固定为成员角色，默认密码为 123456。',
)
const submitLabel = computed(() => {
  if (props.submitting) return isEdit.value ? '保存中' : '创建中'
  return isEdit.value ? '保存修改' : '创建用户'
})
const statusHint = computed(() => {
  if (props.lockStatus) return '当前登录账号不能停用'
  if (isEdit.value) return form.status ? '该账号可以正常登录' : '该账号暂时无法登录'
  return form.status ? '创建后即可登录' : '创建后暂不允许登录'
})
const displayError = computed(() => localError.value || props.error)

watch(
  () => [props.open, props.mode, props.user] as const,
  ([open, mode, user]) => {
    if (!open) return
    form.username = mode === 'edit' ? user?.username ?? '' : ''
    form.userNo = mode === 'edit' ? user?.userNo ?? '' : ''
    form.password = USER_CREATE_DEFAULTS.password
    form.role = mode === 'edit' ? user?.role ?? USER_CREATE_DEFAULTS.role : USER_CREATE_DEFAULTS.role
    form.status = mode === 'edit' ? user?.status === 1 : USER_CREATE_DEFAULTS.status === 1
    passwordVisible.value = false
    localError.value = ''
  },
  { immediate: true },
)

/**
 * 校验表单并把新增或编辑参数交给页面。
 */
function submit() {
  localError.value = ''
  const username = form.username.trim()
  const userNo = form.userNo.trim()
  if (!username) {
    localError.value = '请输入用户名。'
    return
  }
  if (!userNo) {
    localError.value = '请输入工号。'
    return
  }
  if (!isEdit.value && (form.password.length < 6 || form.password.length > 16)) {
    localError.value = '密码长度必须为 6 至 16 位。'
    return
  }
  emit('submit', {
    username,
    userNo,
    status: statusForSwitch(form.status),
    ...(isEdit.value ? {} : { password: form.password }),
  })
}
</script>
