import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { onUnauthorized } from '@/api/client'
import {
  getCurrentUser,
  loginUser,
  logoutUser,
  type AuthUser,
} from '@/services/reflowApi'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<AuthUser | null>(null)
  const initialized = ref(false)
  const loading = ref(false)
  let pending: Promise<AuthUser | null> | null = null

  const isAuthenticated = computed(() => Boolean(user.value))
  const isAdmin = computed(() => user.value?.role === 'admin')

  /**
   * 读取当前登录用户，并缓存首次结果。
   *
   * @param force 是否强制重新读取。
   * @returns 当前用户或 null。
   */
  async function loadMe(force = false) {
    if (initialized.value && !force) return user.value
    if (pending) return pending
    loading.value = true
    pending = (async () => {
      try {
        user.value = await getCurrentUser()
        return user.value
      } catch {
        user.value = null
        return null
      } finally {
        initialized.value = true
        loading.value = false
        pending = null
      }
    })()
    return pending
  }

  /**
   * 登录并保存当前用户。
   *
   * @param username 用户名。
   * @param password 密码。
   * @returns 登录用户。
   */
  async function login(username: string, password: string) {
    loading.value = true
    try {
      user.value = await loginUser(username, password)
      initialized.value = true
      return user.value
    } finally {
      loading.value = false
    }
  }

  /**
   * 退出登录并清空本地用户。
   */
  async function logout() {
    try {
      await logoutUser()
    } finally {
      user.value = null
      initialized.value = true
    }
  }

  /**
   * 清除本地登录态，供 401 响应调用。
   */
  function clear() {
    user.value = null
    initialized.value = true
  }

  onUnauthorized(clear)

  return {
    user,
    initialized,
    loading,
    isAuthenticated,
    isAdmin,
    loadMe,
    login,
    logout,
    clear,
  }
})
