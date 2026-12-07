import type { HandleDef, NodeManifest } from './types'

/**
 * 将节点配置中的类别列表归一化为可展示的分支定义。
 *
 * @param config 节点配置。
 * @returns 具有非空 ID 的类别。
 */
export function questionClassifierClasses(config: Record<string, unknown>) {
  const classes = Array.isArray(config.classes) ? config.classes : []
  return classes
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item, index) => ({
      id: String(item.id ?? '').trim(),
      label: String(item.label ?? item.id ?? `类别 ${index + 1}`),
    }))
    .filter((item) => item.id)
}

/**
 * 返回节点当前配置对应的输出端口。
 *
 * @param manifest 节点 Manifest。
 * @param config 节点配置。
 * @returns 参与连线的动态或静态输出端口。
 */
export function getNodeOutputHandles(
  manifest: NodeManifest,
  config: Record<string, unknown>,
): HandleDef[] {
  if (manifest.type === 'question-classifier') {
    return [
      ...questionClassifierClasses(config).map((item) => ({
        id: `class.${item.id}`,
        label: item.label,
        kind: 'source' as const,
      })),
      { id: 'fallback', label: '兜底', kind: 'source' as const },
    ]
  }
  if (manifest.type === 'condition' && config.mode === 'switch') {
    const cases = Array.isArray(config.switchCases) ? config.switchCases : []
    return [
      ...cases.map((item, index) => {
        const record = item as Record<string, unknown>
        const id = String(record.id ?? record.label ?? `branch_${index + 1}`)
        return {
          id: `case.${id}`,
          label: String(record.label ?? record.id ?? '分支'),
          kind: 'source' as const,
        }
      }),
      { id: 'default', label: '默认', kind: 'source' as const },
    ]
  }
  return manifest.outputs
}
