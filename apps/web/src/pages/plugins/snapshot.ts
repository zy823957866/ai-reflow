/**
 * 将导入弹窗中的文本解析为插件快照对象。
 *
 * @param value JSON 文本。
 * @returns 可提交的插件快照。
 */
export function parsePluginSnapshotText(
  value: string,
): Record<string, unknown> {
  if (!value.trim()) throw new Error('请粘贴插件 JSON 快照。')

  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    throw new Error('插件快照不是合法 JSON。')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('插件快照必须是 JSON 对象。')
  }
  return parsed as Record<string, unknown>
}
