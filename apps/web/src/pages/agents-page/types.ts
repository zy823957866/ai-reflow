import type {
  AgentConversationDto,
  AgentDefinitionDto,
  AgentDto,
  AgentInvocationDto,
  AgentInvocationEventDto,
  AgentMessageDto,
} from '@/services/reflowApi'

export type AgentMobilePane = 'conversations' | 'chat' | 'settings'

export interface AgentCreateDraft {
  name: string
  description: string
  modelConnectionId: string
  instructions: string
}

export interface AgentSavedInput {
  name: string
  description: string
  config: AgentDefinitionDto
}

export interface AgentWorkspaceState {
  agents: AgentDto[]
  activeAgent?: AgentDto
  conversations: AgentConversationDto[]
  activeConversation?: AgentConversationDto
  messages: AgentMessageDto[]
  invocation?: AgentInvocationDto
  invocationEvents: AgentInvocationEventDto[]
}

export interface ToolTimelineItem {
  id: string
  name: string
  status: 'running' | 'succeeded' | 'failed'
  summary: string
  detail?: ToolTimelineDetail
}

export interface BrowserControlState {
  toolCallId: string
  name: string
  action: string
  startedAt?: string
}

export interface ToolTimelineDetail {
  command?: string
  args?: string[]
  stdin?: string
  output?: string
  exitCode?: number
  errorCode?: string
  errorMessage?: string
  startedAt?: string
  finishedAt?: string
  durationMs?: number
}
