/**
 * 判断节点参数是否偏离初始值。
 *
 * 配置中缺少字段时通常由运行时使用默认值，因此不应标记为已修改。
 *
 * @param current 节点配置中的当前值。
 * @param initial 节点或方法声明的初始值。
 * @returns 是否已修改。
 */
export function isNodeParamModified(current: unknown, initial: unknown) {
  if (current === null || current === undefined) return false
  if (initial === undefined || initial === null) {
    if (typeof current === 'string') return current.trim() !== ''
    if (typeof current === 'boolean') return current
    if (Array.isArray(current)) return current.length > 0
    if (typeof current === 'object') return Object.keys(current).length > 0
    return true
  }
  return !sameValue(current, initial)
}

/**
 * 比较两个参数值是否一致。
 *
 * @param left 当前值。
 * @param right 初始值。
 * @returns 是否一致。
 */
function sameValue(left: unknown, right: unknown) {
  if (left === right) return true
  if (typeof left !== typeof right) return false
  if (left && right && typeof left === 'object') {
    try {
      return JSON.stringify(left) === JSON.stringify(right)
    } catch {
      return false
    }
  }
  return false
}
