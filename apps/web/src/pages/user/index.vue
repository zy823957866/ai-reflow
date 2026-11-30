<template>
  <main class="flex h-[calc(100vh-62px)] min-h-0 flex-col overflow-hidden bg-[#f8f8fb] px-4 py-4 max-md:px-4 max-md:py-3">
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
      <div class="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line px-4 py-2.5">
        <div class="min-w-0 flex-1">
          <h2 class="m-0 text-[14px]">用户列表</h2>
          <p class="mb-0 mt-1 text-[12px] text-subtle max-[620px]:hidden">管理工作区成员账号、角色与登录状态</p>
        </div>
        <div class="flex shrink-0 items-center gap-2 max-[620px]:w-full">
          <div class="control-shell flex h-[34px] w-[200px] min-w-0 items-center gap-2 rounded-[7px] bg-surface px-2.5 text-subtle max-[620px]:w-auto max-[620px]:flex-1">
            <Search :size="14" class="shrink-0" />
            <Input
              v-model="searchQuery"
              data-testid="users-search"
              class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] shadow-none"
              placeholder="搜索用户姓名或工号"
              aria-label="搜索用户"
            />
          </div>
          <Button
            size="sm"
            class="shrink-0"
            aria-label="添加用户"
            title="添加用户"
            @click="openCreate"
          >
            <Plus :size="14" />
            添加用户
          </Button>
        </div>
      </div>

      <div class="min-h-0 flex-1 overflow-auto">
        <table class="data-table min-w-[980px]">
          <thead class="sticky top-0 z-10">
            <tr>
              <th class="w-[32%]">用户姓名</th>
              <th class="w-[18%]">工号</th>
              <th>角色</th>
              <th>状态</th>
              <th>创建时间</th>
              <th class="w-[120px] text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="6" class="h-[150px] text-center text-subtle">
                <RefreshCw :size="15" class="mr-1 inline animate-spin" />
                正在同步账号
              </td>
            </tr>
            <tr v-else-if="!filteredUsers.length">
              <td colspan="6" class="h-[150px]">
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
              <td>
                <div class="flex justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    class="!h-7 !w-7 text-subtle hover:text-ink"
                    :disabled="!canDelete(user)"
                    :aria-label="`编辑 ${user.username}`"
                    :data-testid="`user-edit-${user.username}`"
                    title="编辑用户"
                    @click="openEdit(user)"
                  >
                    <Pencil :size="14" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    class="!h-7 !w-7 text-subtle hover:text-ink"
                    :disabled="!canDelete(user)"
                    :aria-label="`修改 ${user.username} 的密码`"
                    :data-testid="`user-password-${user.username}`"
                    title="修改密码"
                    @click="openPassword(user)"
                  >
                    <KeyRound :size="14" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    class="!h-7 !w-7 text-subtle hover:text-danger"
                    :disabled="!canDelete(user)"
                    :aria-label="`删除 ${user.username}`"
                    :data-testid="`user-delete-${user.username}`"
                    :title="isCurrentUser(user) ? '不能删除当前登录账号' : '删除用户'"
                    @click="openDelete(user)"
                  >
                    <Trash2 :size="14" />
                  </Button>
                </div>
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

  <UserFormDialog
    v-model:open="formOpen"
    :mode="formMode"
    :user="editingUser"
    :submitting="formSubmitting"
    :error="formError"
    :lock-status="Boolean(editingUser && isCurrentUser(editingUser))"
    @submit="submitForm"
  />

  <ConfirmDeleteDialog
    v-model:open="deleteOpen"
    title="删除用户"
    :description="deleteDescription"
    :pending="deleting"
    :error="deleteError"
    confirm-test-id="confirm-delete-user"
    @confirm="submitDelete"
  />

  <UserPasswordDialog
    v-model:open="passwordOpen"
    :user="passwordUser"
    :submitting="passwordSubmitting"
    :error="passwordError"
    @submit="submitPassword"
  />
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Button, Input, Switch } from '@ai-reflow/ui'
import {
  CircleAlert,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  Trash2,
  X,
} from 'lucide-vue-next'
import { notifySuccess } from '@/shared/toast'
import { useAuthStore } from '@/stores'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import UserFormDialog from './components/UserFormDialog.vue'
import UserPasswordDialog from './components/UserPasswordDialog.vue'
import {
  createUser,
  deleteUser,
  listUsers,
  updateUser,
  updateUserPassword,
  updateUserStatus,
  type AuthUser,
} from './api'
import {
  USER_CREATE_DEFAULTS,
  canDeleteUser,
  canToggleUser,
  filterUsers,
  formatUserDate,
  statusForSwitch,
  userRoleLabel,
} from './utils'

const auth = useAuthStore()
const users = ref<AuthUser[]>([])
const loading = ref(false)
const actionError = ref('')
const searchQuery = ref('')
const toggling = ref(new Set<string>())

const formOpen = ref(false)
const formMode = ref<'create' | 'edit'>('create')
const editingUser = ref<AuthUser | null>(null)
const formSubmitting = ref(false)
const formError = ref('')

const passwordOpen = ref(false)
const passwordUser = ref<AuthUser | null>(null)
const passwordSubmitting = ref(false)
const passwordError = ref('')

const deleteOpen = ref(false)
const deletingUser = ref<AuthUser | null>(null)
const deleting = ref(false)
const deleteError = ref('')

const filteredUsers = computed(() => filterUsers(users.value, searchQuery.value))
const deleteDescription = computed(() => {
  const user = deletingUser.value
  if (!user) return '删除后该账号将无法登录，并从用户列表中移除。'
  return `确定删除 ${user.username}（${user.userNo}）吗？删除后该账号将无法登录，并从用户列表中移除。`
})

function isCurrentUser(user: AuthUser) {
  return auth.user?.id === user.id
}

function canDelete(user: AuthUser) {
  return Boolean(auth.user && canDeleteUser(auth.user, user))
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
  formMode.value = 'create'
  editingUser.value = null
  formError.value = ''
  formOpen.value = true
}

function openEdit(user: AuthUser) {
  formMode.value = 'edit'
  editingUser.value = user
  formError.value = ''
  formOpen.value = true
}

function openPassword(user: AuthUser) {
  if (user.role === 'admin') return
  passwordUser.value = user
  passwordError.value = ''
  passwordOpen.value = true
}

async function submitPassword(password: string) {
  const target = passwordUser.value
  if (!target || target.role === 'admin') return
  passwordError.value = ''
  passwordSubmitting.value = true
  try {
    await updateUserPassword(target.id, password)
    passwordOpen.value = false
    notifySuccess('密码已更新', `${target.username}（${target.userNo}）`)
  } catch (error) {
    passwordError.value = errorMessage(error)
  } finally {
    passwordSubmitting.value = false
  }
}

async function submitForm(input: {
  username: string
  userNo: string
  status: 0 | 1
  password?: string
}) {
  formError.value = ''
  formSubmitting.value = true
  try {
    if (formMode.value === 'create') {
      if (!input.password) {
        formError.value = '请输入密码。'
        return
      }
      const created = await createUser({
        username: input.username,
        userNo: input.userNo,
        password: input.password,
        role: USER_CREATE_DEFAULTS.role,
        status: input.status,
      })
      users.value = [created, ...users.value]
      formOpen.value = false
      notifySuccess('用户已创建', `${created.username}（${created.userNo}）`)
      return
    }

    if (!editingUser.value) return
    const updated = await updateUser(editingUser.value.id, {
      username: input.username,
      userNo: input.userNo,
      status: input.status,
    })
    const index = users.value.findIndex((item) => item.id === updated.id)
    if (index >= 0) users.value[index] = updated
    formOpen.value = false
    if (auth.user?.id === updated.id) await auth.loadMe(true)
    notifySuccess('用户已更新', `${updated.username}（${updated.userNo}）`)
  } catch (error) {
    formError.value = errorMessage(error)
  } finally {
    formSubmitting.value = false
  }
}

function openDelete(user: AuthUser) {
  if (!canDelete(user)) {
    actionError.value = '不能删除当前登录账号。'
    return
  }
  deletingUser.value = user
  deleteError.value = ''
  deleteOpen.value = true
}

async function submitDelete() {
  const target = deletingUser.value
  if (!target) return
  if (!auth.user || !canDeleteUser(auth.user, target)) {
    deleteError.value = '不能删除当前登录账号。'
    return
  }
  deleteError.value = ''
  deleting.value = true
  try {
    await deleteUser(target.id)
    users.value = users.value.filter((user) => user.id !== target.id)
    deleteOpen.value = false
    notifySuccess('用户已删除', `${target.username}（${target.userNo}）`)
  } catch (error) {
    deleteError.value = errorMessage(error)
  } finally {
    deleting.value = false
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
