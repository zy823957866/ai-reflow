<template>
  <PageHeaderActions>
    <div class="control-shell flex h-[34px] w-[200px] items-center gap-2 rounded-[7px] bg-surface px-2.5 text-subtle max-lg:w-[170px] max-sm:w-[140px] max-[380px]:w-[112px]">
      <Search :size="14" class="shrink-0" />
      <Input
        v-model="searchQuery"
        data-testid="users-search"
        class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] shadow-none"
        placeholder="搜索用户姓名或工号"
        aria-label="搜索用户"
      />
    </div>
    <Button class="h-[34px] shrink-0 max-sm:w-[34px] max-sm:px-0" @click="openCreate">
      <Plus :size="14" />
      <span class="max-sm:hidden">添加用户</span>
    </Button>
  </PageHeaderActions>

  <main class="flex h-[calc(100vh-62px)] min-h-0 flex-col overflow-hidden bg-[#f8f8fb] px-7 py-4 max-md:px-4 max-md:py-3">
    <div
      v-if="actionError"
      class="mb-3 flex shrink-0 items-start gap-2 rounded-[7px] border border-[#efbfc1] bg-danger-soft px-3 py-2.5 text-[12px] leading-[1.5] text-danger"
    >
      <CircleAlert :size="14" class="mt-0.5 shrink-0" />
      <span class="min-w-0 flex-1">{{ actionError }}</span>
      <Button variant="ghost" size="icon-sm" class="!h-6 !w-6 text-subtle" title="关闭错误提示" @click="actionError = ''">
        <X :size="12" />
      </Button>
    </div>

    <section class="surface flex min-h-0 flex-1 flex-col overflow-hidden">
      <div class="min-h-0 flex-1 overflow-auto">
        <table class="data-table min-w-[860px]">
          <thead class="sticky top-0 z-10">
            <tr>
              <th class="w-[32%]">用户姓名</th>
              <th class="w-[18%]">工号</th>
              <th>角色</th>
              <th>状态</th>
              <th>创建时间</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="5" class="h-[150px] text-center text-subtle">
                <RefreshCw :size="15" class="mr-1 inline animate-spin" />
                正在同步账号
              </td>
            </tr>
            <tr v-else-if="!filteredUsers.length">
              <td colspan="5" class="h-[150px]">
                <div class="flex flex-col items-center justify-center gap-2 text-center">
                  <SearchX :size="22" class="text-subtle" />
                  <strong class="text-[12px] text-ink">没有匹配的用户</strong>
                  <span class="text-[12px] text-subtle">
                    {{ users.length ? '调整搜索关键词后重试。' : '点击右上角添加第一个成员账号。' }}
                  </span>
                  <Button v-if="searchQuery" variant="link" class="text-[12px]" @click="searchQuery = ''">清除搜索</Button>
                </div>
              </td>
            </tr>
            <tr
              v-for="user in filteredUsers"
              :key="user.id"
            >
              <td>
                <div class="flex min-w-0 items-center gap-3">
                  <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[12px] font-650 text-primary">
                    {{ user.username.slice(0, 1).toUpperCase() }}
                  </span>
                  <div class="min-w-0">
                    <div class="truncate text-[12px] font-600 text-ink">{{ user.username }}</div>
                    <div v-if="isCurrentUser(user)" class="mt-0.5 text-[11px] text-subtle">当前账号</div>
                  </div>
                </div>
              </td>
              <td>
                <span class="font-mono text-[12px] text-muted">{{ user.userNo }}</span>
              </td>
              <td>
                <span
                  class="inline-flex h-6 items-center rounded-[5px] px-2 text-[11px] font-600"
                  :class="user.role === 'admin' ? 'bg-primary-soft text-primary' : 'bg-surface-3 text-muted'"
                >
                  {{ userRoleLabel(user.role) }}
                </span>
              </td>
              <td>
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
              <td>
                <span class="text-[12px] text-muted">{{ formatUserDate(user.createdAt) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="flex min-h-[52px] shrink-0 items-center justify-between gap-3 border-t border-line px-4 text-[12px] text-subtle">
        <span>
          共 {{ filteredUsers.length }} 条记录
          <template v-if="searchQuery">（全部 {{ users.length }} 条）</template>
        </span>
        <Button variant="ghost" size="xs" class="gap-1.5 text-[12px] text-subtle" :disabled="loading" @click="loadUsers">
          <RefreshCw :size="12" :class="loading ? 'animate-spin' : ''" />
          刷新数据
        </Button>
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
          <Label for="create-user-username">用户姓名</Label>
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
          <div class="relative">
            <Input
              id="create-user-password"
              v-model="createForm.password"
              data-testid="create-user-password"
              :type="createPasswordVisible ? 'text' : 'password'"
              minlength="6"
              maxlength="16"
              autocomplete="new-password"
              class="pr-10"
              :disabled="creating"
            />
            <button
              type="button"
              class="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[5px] text-subtle transition-colors hover:bg-[var(--surface-3)] hover:text-ink"
              :aria-label="createPasswordVisible ? '隐藏密码' : '显示密码'"
              data-testid="create-password-toggle"
              @click="createPasswordVisible = !createPasswordVisible"
            >
              <EyeOff v-if="createPasswordVisible" :size="15" />
              <Eye v-else :size="15" />
            </button>
          </div>
        </div>
        <div class="flex flex-col gap-1.5">
          <Label for="create-user-role">角色</Label>
          <Select :model-value="USER_CREATE_DEFAULTS.role" disabled>
            <SelectTrigger id="create-user-role" data-testid="create-user-role" aria-label="角色">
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@ai-reflow/ui'
import {
  CircleAlert,
  Eye,
  EyeOff,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  SearchX,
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
  filterUsers,
  formatUserDate,
  statusForSwitch,
  userRoleLabel,
} from './usersPage'

const auth = useAuthStore()
const users = ref<AuthUser[]>([])
const loading = ref(false)
const actionError = ref('')
const searchQuery = ref('')
const createOpen = ref(false)
const creating = ref(false)
const createError = ref('')
const createPasswordVisible = ref(false)
const toggling = ref(new Set<string>())
const createForm = reactive({
  username: '',
  userNo: '',
  password: USER_CREATE_DEFAULTS.password,
  status: true,
})

const filteredUsers = computed(() => filterUsers(users.value, searchQuery.value))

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
  createPasswordVisible.value = false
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
