<template>
  <PageHeaderActions>
    <Button @click="openCreate">
      <Plus :size="14" />
      新增用户
    </Button>
  </PageHeaderActions>

  <main class="px-7 pb-16 pt-[26px] max-md:px-4">
    <section class="mb-[18px] flex items-end justify-between gap-[22px] max-md:flex-col max-md:items-start">
      <div>
        <h1 class="m-0 text-[27px] font-[730]">用户管理</h1>
        <p class="mb-0 mt-[7px] text-[12px] leading-[1.55] text-subtle">
          管理成员账号与登录状态，每个用户拥有独立的工作流和知识库。
        </p>
      </div>
      <div class="flex items-center gap-2 text-[12px] text-subtle">
        <RefreshCw :size="13" :class="loading ? 'animate-spin' : ''" />
        {{ loading ? '正在同步' : '账号数据来自服务端' }}
      </div>
    </section>

    <section class="surface mb-3 grid grid-cols-1 gap-px overflow-hidden bg-line sm:grid-cols-3">
      <div class="flex min-h-[78px] flex-col justify-center gap-[7px] bg-surface px-4 py-[13px]">
        <span class="text-[12px] text-subtle">全部账号</span>
        <strong class="text-[19px] tabular-nums">{{ users.length }}</strong>
      </div>
      <div class="flex min-h-[78px] flex-col justify-center gap-[7px] bg-surface px-4 py-[13px]">
        <span class="text-[12px] text-subtle">已启用</span>
        <strong class="text-[19px] tabular-nums text-success">{{ enabledCount }}</strong>
      </div>
      <div class="flex min-h-[78px] flex-col justify-center gap-[7px] bg-surface px-4 py-[13px]">
        <span class="text-[12px] text-subtle">已停用</span>
        <strong class="text-[19px] tabular-nums" :class="disabledCount ? 'text-danger' : ''">{{ disabledCount }}</strong>
      </div>
    </section>

    <div
      v-if="actionError"
      class="mb-3 flex items-start gap-2 rounded-[7px] border border-[#efbfc1] bg-danger-soft px-3 py-2.5 text-[12px] leading-[1.5] text-danger"
    >
      <CircleAlert :size="14" class="mt-0.5 shrink-0" />
      <span class="min-w-0 flex-1">{{ actionError }}</span>
      <Button variant="ghost" size="icon-sm" class="!h-6 !w-6 text-subtle" title="关闭错误提示" @click="actionError = ''">
        <X :size="12" />
      </Button>
    </div>

    <section class="surface overflow-hidden">
      <div class="flex min-h-[48px] items-center justify-between gap-3 border-b border-line px-4">
        <div class="flex min-w-0 items-center gap-2">
          <strong class="text-[12px]">成员账号</strong>
          <span class="text-[12px] text-subtle">{{ users.length }} 人</span>
        </div>
        <Button variant="link" size="xs" class="gap-[5px] text-[12px]" :disabled="loading" @click="loadUsers">
          <RefreshCw :size="12" :class="loading ? 'animate-spin' : ''" />
          刷新
        </Button>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full min-w-[760px] border-collapse text-left">
          <thead>
            <tr class="border-b border-line bg-surface-2 text-[12px] text-subtle">
              <th class="px-4 py-3 font-550">用户名</th>
              <th class="px-4 py-3 font-550">工号</th>
              <th class="px-4 py-3 font-550">角色</th>
              <th class="px-4 py-3 font-550">状态</th>
              <th class="px-4 py-3 font-550">创建时间</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="user in users"
              :key="user.id"
              class="border-b border-line/70 last:border-b-0 hover:bg-[#fafbfd]"
            >
              <td class="px-4 py-3">
                <div class="flex min-w-0 items-center gap-2.5">
                  <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] bg-primary-soft text-[12px] font-650 text-primary">
                    {{ user.username.slice(0, 1).toUpperCase() }}
                  </span>
                  <div class="min-w-0">
                    <div class="truncate text-[12px] font-600 text-ink">{{ user.username }}</div>
                    <div v-if="isCurrentUser(user)" class="mt-0.5 text-[11px] text-subtle">当前账号</div>
                  </div>
                </div>
              </td>
              <td class="px-4 py-3">
                <span class="font-mono text-[12px] text-muted">{{ user.userNo }}</span>
              </td>
              <td class="px-4 py-3">
                <span
                  class="inline-flex h-6 items-center rounded-[5px] px-2 text-[11px] font-600"
                  :class="user.role === 'admin' ? 'bg-primary-soft text-primary' : 'bg-surface-3 text-muted'"
                >
                  {{ userRoleLabel(user.role) }}
                </span>
              </td>
              <td class="px-4 py-3">
                <div class="flex items-center gap-2.5">
                  <Switch
                    :model-value="user.status === 1"
                    :disabled="isCurrentUser(user) || toggling.has(user.id)"
                    :data-testid="`user-status-${user.username}`"
                    :aria-label="`${user.username} 账号状态`"
                    @update:model-value="toggleStatus(user, Boolean($event))"
                  />
                  <span class="w-8 text-[12px]" :class="user.status === 1 ? 'text-success' : 'text-subtle'">
                    {{ user.status === 1 ? '启用' : '停用' }}
                  </span>
                </div>
              </td>
              <td class="px-4 py-3">
                <span class="text-[12px] text-muted">{{ formatUserDate(user.createdAt) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="!loading && !users.length" class="flex flex-col items-center justify-center gap-2 px-4 py-14 text-center">
        <UsersRound :size="24" class="text-subtle" />
        <strong class="text-[13px]">还没有用户</strong>
        <span class="text-[12px] text-subtle">点击右上角新增第一个成员账号。</span>
      </div>
    </section>
  </main>

  <Dialog v-model:open="createOpen">
    <DialogContent class="w-[min(440px,calc(100vw-28px))]">
      <DialogTitle class="m-0 text-[17px] font-700">新增用户</DialogTitle>
      <DialogDescription class="mb-4 mt-1.5 text-[12px] leading-[1.6] text-subtle">
        新账号固定为成员角色，默认密码为 123456。
      </DialogDescription>
      <form class="flex flex-col gap-3" @submit.prevent="submitCreate">
        <div class="flex flex-col gap-1.5">
          <Label for="create-user-username">用户名</Label>
          <Input
            id="create-user-username"
            v-model="createForm.username"
            data-testid="create-user-username"
            placeholder="例如 zhangsan"
            autocomplete="off"
            :disabled="creating"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <Label for="create-user-no">工号</Label>
          <Input
            id="create-user-no"
            v-model="createForm.userNo"
            data-testid="create-user-no"
            placeholder="例如 E1001"
            autocomplete="off"
            :disabled="creating"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <Label for="create-user-password">密码</Label>
          <Input
            id="create-user-password"
            v-model="createForm.password"
            data-testid="create-user-password"
            type="password"
            minlength="6"
            maxlength="16"
            autocomplete="new-password"
            :disabled="creating"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <Label for="create-user-role">角色</Label>
          <Input
            id="create-user-role"
            data-testid="create-user-role"
            model-value="成员"
            disabled
          />
        </div>
        <div class="flex items-center justify-between rounded-[6px] border border-line px-3 py-2.5">
          <div>
            <div class="text-[12px] font-600">账号状态</div>
            <div class="mt-0.5 text-[11px] text-subtle">{{ createForm.status ? '创建后即可登录' : '创建后暂不允许登录' }}</div>
          </div>
          <Switch
            :model-value="createForm.status"
            data-testid="create-user-status"
            aria-label="新用户账号状态"
            @update:model-value="createForm.status = $event"
          />
        </div>
        <p v-if="createError" role="alert" class="text-[12px] text-danger">{{ createError }}</p>
        <DialogFooter class="mt-2">
          <DialogClose as-child>
            <Button variant="outline" type="button" :disabled="creating">取消</Button>
          </DialogClose>
          <Button type="submit" :disabled="creating">
            <LoaderCircle v-if="creating" :size="14" class="animate-spin" />
            {{ creating ? '创建中' : '创建用户' }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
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
  Switch,
} from '@ai-reflow/ui'
import {
  CircleAlert,
  LoaderCircle,
  Plus,
  RefreshCw,
  UsersRound,
  X,
} from 'lucide-vue-next'
import PageHeaderActions from '@/components/PageHeaderActions.vue'
import {
  createUser,
  listUsers,
  updateUserStatus,
  type AuthUser,
} from '@/services/reflowApi'
import { notifySuccess } from '@/shared/toast'
import { useAuthStore } from '@/stores'
import {
  USER_CREATE_DEFAULTS,
  canToggleUser,
  formatUserDate,
  statusForSwitch,
  userRoleLabel,
} from './usersPage'

const auth = useAuthStore()
const users = ref<AuthUser[]>([])
const loading = ref(false)
const actionError = ref('')
const createOpen = ref(false)
const creating = ref(false)
const createError = ref('')
const toggling = ref(new Set<string>())
const createForm = reactive({
  username: '',
  userNo: '',
  password: USER_CREATE_DEFAULTS.password,
  status: true,
})

const enabledCount = computed(() => users.value.filter((user) => user.status === 1).length)
const disabledCount = computed(() => users.value.length - enabledCount.value)

function isCurrentUser(user: AuthUser) {
  return auth.user?.id === user.id
}

function errorMessage(error: unknown) {
  return error instanceof Error && error.message
    ? error.message
    : '操作失败，请稍后重试。'
}

async function loadUsers() {
  loading.value = true
  actionError.value = ''
  try {
    users.value = await listUsers()
  } catch (error) {
    actionError.value = errorMessage(error)
  } finally {
    loading.value = false
  }
}

function openCreate() {
  createError.value = ''
  createForm.username = ''
  createForm.userNo = ''
  createForm.password = USER_CREATE_DEFAULTS.password
  createForm.status = USER_CREATE_DEFAULTS.status === 1
  createOpen.value = true
}

async function submitCreate() {
  createError.value = ''
  const username = createForm.username.trim()
  const userNo = createForm.userNo.trim()
  if (!username) {
    createError.value = '请输入用户名。'
    return
  }
  if (!userNo) {
    createError.value = '请输入工号。'
    return
  }
  if (createForm.password.length < 6 || createForm.password.length > 16) {
    createError.value = '密码长度必须为 6 至 16 位。'
    return
  }

  creating.value = true
  try {
    const created = await createUser({
      username,
      userNo,
      password: createForm.password,
      role: USER_CREATE_DEFAULTS.role,
      status: statusForSwitch(createForm.status),
    })
    users.value = [created, ...users.value]
    createOpen.value = false
    notifySuccess('用户已创建', `${created.username}（${created.userNo}）`)
  } catch (error) {
    createError.value = errorMessage(error)
  } finally {
    creating.value = false
  }
}

async function toggleStatus(user: AuthUser, enabled: boolean) {
  if (!auth.user || !canToggleUser(auth.user, user)) {
    actionError.value = '不能停用当前登录账号。'
    return
  }
  const status = statusForSwitch(enabled)
  toggling.value = new Set(toggling.value).add(user.id)
  actionError.value = ''
  try {
    const updated = await updateUserStatus(user.id, status)
    const index = users.value.findIndex((item) => item.id === updated.id)
    if (index >= 0) users.value[index] = updated
  } catch (error) {
    actionError.value = errorMessage(error)
  } finally {
    const next = new Set(toggling.value)
    next.delete(user.id)
    toggling.value = next
  }
}

onMounted(loadUsers)
</script>
