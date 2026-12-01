import type { WorkflowDefinition, WorkflowNode } from '@/shared/types'
import { buildPluginMethodRegistration } from '@/workflow/plugins/pluginNodes'
import type {
  PluginCategoryOption,
  PluginEntry,
  PluginInstall,
  PluginMarketFilters,
  PluginMethod,
  PluginMethodAddability,
  PluginParameterView,
  PluginSortMode,
  PluginStatusFilter,
} from './types'

const pluginKindLabels = {
  tool: '工具',
  toolkit: '工具包',
  model: '模型',
  datasource: '数据源',
  trigger: '触发器',
  'node-pack': '节点包',
} as const

export const pluginCategories = [
  '智能硬件',
  '新闻阅读',
  '便利生活',
  '图像',
  '实用工具',
  '网页搜索',
  '科学与教育',
  '社交',
  '游戏与娱乐',
  '金融与商业',
  '音视频',
] as const

const legacyCategoryMap: Record<string, (typeof pluginCategories)[number]> = {
  通知: '社交',
  网络: '网页搜索',
  文档: '实用工具',
  数据: '实用工具',
  数据源: '实用工具',
  工具包: '实用工具',
  工具连接: '实用工具',
  模型: '实用工具',
  触发器: '实用工具',
  安全: '实用工具',
  存储: '实用工具',
  新闻: '新闻阅读',
}

export const pluginStatusOptions: Array<{
  value: PluginStatusFilter
  label: string
}> = [
  { value: 'all', label: '全部状态' },
  { value: 'enabled', label: '已启用' },
  { value: 'disabled', label: '已禁用' },
  { value: 'config_required', label: '待配置' },
  { value: 'failed', label: '异常' },
]

export const pluginSortOptions: Array<{
  value: PluginSortMode
  label: string
}> = [
  { value: 'popular', label: '最受欢迎' },
  { value: 'updated', label: '最近更新' },
  { value: 'name', label: '名称排序' },
]

/**
 * 返回插件类型的中文标签。
 *
 * @param kind 插件类型。
 * @returns 中文标签。
 */
export function pluginKindLabel(kind: PluginEntry['kind']) {
  return pluginKindLabels[kind] ?? kind
}

/**
 * 从 registry metadata 读取真实分类。
 *
 * @param entry 插件条目。
 * @returns 分类名称。
 */
export function pluginCategory(entry: PluginEntry) {
  const raw = typeof entry.metadata?.category === 'string'
    ? entry.metadata.category.trim()
    : String(entry.category ?? '').trim()
  if (pluginCategories.includes(raw as (typeof pluginCategories)[number])) {
    return raw
  }
  return legacyCategoryMap[raw] ?? '实用工具'
}

/**
 * 按安装记录查询指定插件的安装状态。
 *
 * @param installs 安装记录。
 * @param entryId registry 条目 ID。
 * @returns 安装记录或 undefined。
 */
export function installForEntry(
  installs: PluginInstall[],
  entryId: string,
) {
  return installs.find((install) => install.entryId === entryId)
}

/**
 * 判断安装是否有更高 registry 版本。
 *
 * @param entry registry 条目。
 * @param install 当前安装。
 * @returns 是否存在升级。
 */
export function pluginHasUpdate(
  entry: PluginEntry,
  install?: PluginInstall,
) {
  return Boolean(install && install.version !== entry.latestVersion)
}

/**
 * 判断插件是否缺少必需凭据。
 *
 * @param install 安装记录。
 * @returns 是否需要配置。
 */
export function pluginNeedsCredentials(install?: PluginInstall) {
  return Boolean(
    install?.credentials.some(
      (credential) =>
        credential.state === 'missing' || credential.state === 'expiring',
    ),
  )
}

/**
 * 判断市场或 Agent 添加方法前的下一步动作。
 *
 * 前端只负责交互分支，服务端仍会在写入和运行时重新校验安装状态。
 *
 * @param method 方法描述符。
 * @param installed 当前 workspace 是否已安装该插件。
 * @returns 下一步动作。
 */
export function pluginMethodAddability(
  method: PluginMethod,
  installed: boolean,
): PluginMethodAddability {
  if (!installed || method.credentialState === 'not_installed') return 'install'
  if (method.credentialState === 'missing') return 'configure_credentials'
  return method.available ? 'add' : 'blocked'
}

/**
 * 生成市场固定分类，并统计各分类的插件数量。
 *
 * @param entries registry 条目。
 * @returns 分类统计。
 */
export function pluginCategoryOptions(
  entries: PluginEntry[],
): PluginCategoryOption[] {
  const counts = new Map<string, number>(
    pluginCategories.map((category) => [category, 0]),
  )
  for (const entry of entries) {
    const category = pluginCategory(entry)
    counts.set(category, (counts.get(category) ?? 0) + 1)
  }
  return pluginCategories
    .map((category) => ({
      value: category,
      label: category,
      count: counts.get(category) ?? 0,
    }))
    .filter((category) => category.count > 0)
}

/**
 * 按搜索、分类和启用状态筛选插件。
 *
 * @param input 插件、安装和筛选条件。
 * @returns 匹配的目录条目。
 */
export function filterPluginEntries(input: {
  entries: PluginEntry[]
  installs: PluginInstall[]
  filters: PluginMarketFilters
}) {
  const keyword = input.filters.search.trim().toLowerCase()
  return input.entries.filter((entry) => {
    const install = installForEntry(input.installs, entry.id)
    const searchable = [
      entry.name,
      entry.publisher,
      entry.summary,
      entry.description,
      pluginCategory(entry),
      ...entry.capabilities,
      ...entry.methods.map((method) => method.name),
    ]
      .join(' ')
      .toLowerCase()
    if (keyword && !searchable.includes(keyword)) return false
    if (
      input.filters.category !== 'all'
      && pluginCategory(entry) !== input.filters.category
    ) {
      return false
    }
    const status = input.filters.status
    if (status === 'all') return true
    if (status === 'enabled') return Boolean(install?.enabled)
    if (status === 'disabled') {
      return Boolean(install && !install.enabled)
    }
    if (status === 'config_required') {
      return pluginNeedsCredentials(install)
    }
    if (status === 'failed') {
      return ['failed', 'degraded'].includes(install?.status ?? '')
    }
    return true
  })
}

/**
 * 按用户选择的市场排序方式排列插件。
 *
 * @param entries 已筛选插件。
 * @param installs 当前安装记录。
 * @param sort 排序方式。
 * @returns 排序后的插件。
 */
export function sortPluginEntries(
  entries: PluginEntry[],
  installs: PluginInstall[],
  sort: PluginSortMode,
) {
  return [...entries].sort((left, right) => {
    if (sort === 'updated') {
      return Date.parse(right.updatedAt) - Date.parse(left.updatedAt)
        || left.name.localeCompare(right.name, 'zh-CN')
    }
    if (sort === 'name') {
      return left.name.localeCompare(right.name, 'zh-CN')
    }
    const enabledOrder =
      Number(Boolean(installForEntry(installs, right.id)?.enabled))
      - Number(Boolean(installForEntry(installs, left.id)?.enabled))
    return enabledOrder
      || right.installs - left.installs
      || left.name.localeCompare(right.name, 'zh-CN')
  })
}

/**
 * 读取方法参数的展示信息。
 *
 * @param method 插件方法描述符。
 * @returns 参数标签、必填状态和示例。
 */
export function pluginMethodParameters(
  method: PluginMethod,
): PluginParameterView[] {
  const properties = asRecord(method.inputSchema.properties)
  const required = new Set(
    Array.isArray(method.inputSchema.required)
      ? method.inputSchema.required.filter(
          (key): key is string => typeof key === 'string',
        )
      : [],
  )
  return Object.entries(properties).map(([name, raw]) => {
    const property = asRecord(raw)
    return {
      name,
      label: String(property.title ?? name),
      type: String(property.type ?? 'string'),
      required: required.has(name),
      example:
        property['x-example'] !== undefined
          ? String(property['x-example'])
          : property.example !== undefined
            ? String(property.example)
            : undefined,
      description:
        property.description !== undefined
          ? String(property.description)
          : undefined,
    }
  })
}

/**
 * 返回方法第一个可用参数示例。
 *
 * @param method 插件方法描述符。
 * @returns 参数示例或空字符串。
 */
export function pluginMethodExample(method: PluginMethod) {
  return pluginMethodParameters(method).find((parameter) => parameter.example)
    ?.example ?? ''
}

/**
 * 返回插件对应安装的主状态标签。
 *
 * @param entry registry 条目。
 * @param install 当前安装。
 * @returns 徽标文案与颜色类。
 */
export function pluginEntryStatus(
  entry: PluginEntry,
  install?: PluginInstall,
) {
  if (!install) {
    return {
      label: '待启用',
      className: 'bg-[var(--surface-3)] text-subtle',
    }
  }
  if (pluginNeedsCredentials(install)) {
    return {
      label: '待配置',
      className: 'bg-warning-soft text-warning',
    }
  }
  if (pluginHasUpdate(entry, install)) {
    return {
      label: '可更新',
      className: 'bg-primary-soft text-primary',
    }
  }
  if (['failed', 'degraded'].includes(install.status)) {
    return {
      label: '异常',
      className: 'bg-danger-soft text-danger',
    }
  }
  return install.enabled
    ? {
        label: '已启用',
        className: 'bg-success-soft text-success',
      }
    : {
        label: '已禁用',
        className: 'bg-[var(--surface-3)] text-subtle',
      }
}

/**
 * 返回最新 registry 版本详情。
 *
 * @param entry registry 条目。
 * @returns 版本详情或 undefined。
 */
export function latestPluginVersion(entry: PluginEntry) {
  return (
    entry.versions.find(
      (version) => version.version === entry.latestVersion,
    ) ?? entry.versions[0]
  )
}

/**
 * 在世界坐标系追加一个插件方法节点。
 *
 * 市场入口和节点面板共用同一注册项默认值，避免两处生成的执行配置不同。
 *
 * @param definition 当前工作流定义。
 * @param method 插件方法描述符。
 * @returns 包含新节点的不可变定义。
 */
export function appendPluginMethodNode(
  definition: WorkflowDefinition,
  method: PluginMethod,
): { definition: WorkflowDefinition; node: WorkflowNode } {
  const registration = buildPluginMethodRegistration(method)
  const rightmost = definition.nodes.reduce(
    (maximum, node) => Math.max(maximum, node.x),
    180,
  )
  const node: WorkflowNode = {
    id: `n_${method.nodeType.replace(/[^a-z0-9]/gi, '_')}_${Math.random().toString(36).slice(2, 6)}`,
    type: method.nodeType,
    title: registration.manifest.displayName,
    x: rightmost + 260,
    y: 180,
    config: structuredClone(registration.defaults ?? {}),
    manifestVersion: registration.manifest.version,
  }
  return {
    definition: {
      ...definition,
      nodes: [...definition.nodes, node],
    },
    node,
  }
}

/**
 * 格式化日期时间。
 *
 * @param value ISO 时间。
 * @returns 本地日期。
 */
export function formatPluginDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

/**
 * 格式化计划过期时间。
 *
 * @param value ISO 时间。
 * @returns 本地日期时间。
 */
export function formatPluginDateTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}
