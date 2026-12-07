export type VariableGroupKind = 'input' | 'node' | 'system'

export interface VariableOption {
  path: string
  label: string
  type: string
  description?: string
}

export interface VariableGroup {
  id: string
  label: string
  kind: VariableGroupKind
  options: VariableOption[]
}

const VARIABLE_EXPRESSION = /^\s*\{\{\s*([^{}]+?)\s*\}\}\s*$/

/**
 * 将变量路径包装为运行时表达式。
 * @param path `$input.city` 等变量路径。
 * @returns `{{ $input.city }}`。
 */
export function toVariableExpression(path: string) {
  return `{{ ${path} }}`
}

/**
 * 读取整串变量表达式中的路径。
 * @param value 待判断值。
 * @returns 变量路径；非整串变量返回 undefined。
 */
export function extractVariablePath(value: unknown) {
  if (typeof value !== 'string') return undefined
  return VARIABLE_EXPRESSION.exec(value)?.[1]?.trim()
}

/**
 * 判断值是否为单个变量引用。
 * @param value 待判断值。
 * @returns 是否为整串变量表达式。
 */
export function isVariableExpression(value: unknown) {
  return extractVariablePath(value) !== undefined
}

/**
 * 在变量分组中查找路径对应的变量。
 * @param groups 变量分组。
 * @param path 变量路径。
 * @returns 命中的分组与选项。
 */
export function findVariable(
  groups: VariableGroup[],
  path: string | undefined,
) {
  if (!path) return undefined
  for (const group of groups) {
    const option = group.options.find((item) => item.path === path)
    if (option) return { group, option }
  }
  return undefined
}
