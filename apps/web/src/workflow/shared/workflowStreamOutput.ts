import type { RunEvent } from '@/shared/types'

type StreamEvent = Pick<RunEvent, 'type' | 'nodeId' | 'payload'>

export interface WorkflowStreamEntry {
  nodeId: string
  text: string
}

export interface WorkflowStreamOutput {
  messages: WorkflowStreamEntry[]
  reasoning: WorkflowStreamEntry[]
}

/**
 * 按节点累积流式正文和推理增量。
 *
 * @param events 运行事件列表。
 * @returns 按节点首次出现顺序排列的正文与推理文本。
 */
export function accumulateWorkflowStream(events: readonly StreamEvent[]): WorkflowStreamOutput {
  const messages = new Map<string, string>()
  const reasoning = new Map<string, string>()

  for (const event of events) {
    if (!event.nodeId || (event.type !== 'token.delta' && event.type !== 'reasoning.delta')) {
      continue
    }

    const text = event.payload?.text
    if (typeof text !== 'string' || !text) {
      continue
    }

    const target = event.type === 'token.delta' ? messages : reasoning
    target.set(event.nodeId, `${target.get(event.nodeId) ?? ''}${text}`)
  }

  return {
    messages: Array.from(messages, ([nodeId, text]) => ({ nodeId, text })),
    reasoning: Array.from(reasoning, ([nodeId, text]) => ({ nodeId, text })),
  }
}
