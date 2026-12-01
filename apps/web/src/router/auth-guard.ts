import type { AuthUser } from '@/services/reflowApi'

/**
 * 判断路由是否无需登录。
 *
 * @param path 路由路径。
 * @returns 是否公开。
 */
export function isPublicRoute(path: string) {
  return path === '/login'
}

/**
 * 判断路由是否仅管理员可访问。
 *
 * @param path 路由路径。
 * @returns 是否要求管理员角色。
 */
export function isAdminRoute(path: string) {
  return (
    path === '/users'
    || path.startsWith('/users/')
    || path === '/plugins/dify'
    || path.startsWith('/plugins/dify/')
  )
}

/**
 * 计算登录守卫的跳转结果。
 *
 * @param input 路由、当前用户和加载函数。
 * @returns 放行或目标路由。
 */
export async function resolveAuthNavigation(input: {
  path: string
  fullPath: string
  user: AuthUser | null
  settled: boolean
  loadMe: () => Promise<AuthUser | null>
}) {
  let user = input.user
  if (!user && !input.settled) {
    try {
      user = await input.loadMe()
    } catch {
      user = null
    }
  }

  if (isPublicRoute(input.path)) {
    return user ? { path: '/' } : true
  }

  if (!user) {
    return {
      path: '/login',
      query: { redirect: input.fullPath },
    }
  }
  if (isAdminRoute(input.path) && user.role !== 'admin') {
    return { path: '/' }
  }
  return true
}
