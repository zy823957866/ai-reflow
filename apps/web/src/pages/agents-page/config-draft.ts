/**
 * 比较两份 Agent 配置是否等价。
 *
 * 服务端返回的对象和表单草稿的键顺序可能不同，直接 JSON.stringify 会
 * 产生误判，因此按排序后的键生成稳定文本再比较。
 *
 * @param left 第一份配置。
 * @param right 第二份配置。
 * @returns 两份配置的 JSON 结构是否一致。
 */
export function sameAgentConfig(left: unknown, right: unknown) {
  return stableJson(left) === stableJson(right)
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableJson(item)).join(',')}]`
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    const entries = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
    return `{${entries.join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}
