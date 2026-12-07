export interface AiCapabilityEntry {
  key: string
  type: string
  label: string
  title?: string
  description?: string
  icon?: string
  color?: string
  config?: Record<string, unknown>
}

/**
 * AI 能力节点的固定展示顺序。
 *
 * 插件使用通用节点，方法在右侧属性面板选择；MCP 复用 tool 节点；
 * 工作流复用 subworkflow 节点。
 */
export const AI_CAPABILITY_ENTRIES: readonly AiCapabilityEntry[] = [
  { key: 'llm', type: 'llm', label: '大模型' },
  { key: 'agent', type: 'agent', label: '智能体' },
  {
    key: 'plugin',
    type: 'plugin',
    label: '插件',
    description: '添加后在右侧属性面板选择已安装的插件方法。',
    icon: 'wrench',
    color: '#0E9F6E',
  },
  { key: 'skill', type: 'skill', label: '技能' },
  {
    key: 'mcp',
    type: 'tool',
    label: 'MCP',
    title: 'MCP',
    description: '调用已配置的 MCP Server 工具。',
    icon: 'blocks',
    color: '#2563EB',
    config: { kind: 'mcp' },
  },
  {
    key: 'workflow',
    type: 'subworkflow',
    label: '工作流',
    title: '工作流',
    description: '复用已发布工作流，锁定版本并映射输入。',
    icon: 'package',
    color: '#0E9F6E',
  },
]
