export const NODE_PICKER_GROUP_ORDER = [
  'AI',
  '多模态',
  '流程',
  '输入输出',
  '数据',
  '知识',
  '集成',
] as const

export const NODE_PICKER_GROUP_LABELS: Record<string, string> = {
  AI: 'AI 能力',
  多模态: '多模态',
  流程: '业务逻辑',
  输入输出: '输入 & 输出',
  数据: '数据处理',
  知识: '知识',
  集成: '集成',
}

export const NODE_PICKER_CATEGORY_ORDER = NODE_PICKER_GROUP_ORDER.filter(
  (group) => group !== 'AI',
)
