import {
  computed,
  onUnmounted,
  ref,
  watch,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  cancelAgentInvocation,
  createAgentConversation,
  getAgent,
  getAgentInvocation,
  listAgentConversations,
  listAgentMessages,
  listAgents,
  listKnowledgeBases,
  listModelConnections,
  listSkillInstalls,
  retryAgentMessage,
  sendAgentMessage,
  subscribeAgentInvocationEvents,
  updateAgent,
  type AgentDto,
  type AgentInvocationDto,
  type AgentInvocationEventDto,
  type AgentMessageDto,
  type KnowledgeBaseDto,
  type ModelConnectionDto,
  type SkillInstallDto,
} from '../api'
import {
  isConversationRequestCurrent,
  requestError,
} from '../utils'
import type {
  AgentSavedInput,
  ToolTimelineItem,
} from '../types'

/**
 * 管理 Agent 列表、工作区资源、会话消息和 invocation 生命周期。
 */
export function useAgentWorkspace() {
  const route = useRoute()
  const router = useRouter()
  const agents = ref<AgentDto[]>([])
  const selectedAgent = ref<AgentDto>()
  const conversations = ref<Awaited<ReturnType<typeof listAgentConversations>>>([])
  const messages = ref<AgentMessageDto[]>([])
  const activeConversationId = ref('')
  const activeInvocation = ref<AgentInvocationDto>()
  const toolItems = ref<ToolTimelineItem[]>([])
  const models = ref<ModelConnectionDto[]>([])
  const knowledgeBases = ref<KnowledgeBaseDto[]>([])
  const skillInstalls = ref<SkillInstallDto[]>([])
  const loadingAgents = ref(false)
  const loadingConversations = ref(false)
  const loadingMessages = ref(false)
  const savingSettings = ref(false)
  const sending = ref(false)
  const cancelling = ref(false)
  const pageError = ref('')
  const chatError = ref('')
  const settingsError = ref('')
  let unsubscribeInvocation: (() => void) | undefined
  let terminalHandled = false
  let resourcesLoaded = false
  let messageRequestId = 0

  const agentId = computed(() =>
    typeof route.params.id === 'string' ? route.params.id : '',
  )

  const activeConversation = computed(() =>
    conversations.value.find(
      (item) => item.id === activeConversationId.value,
    ),
  )

  const streaming = computed(() =>
    ['queued', 'running', 'waiting'].includes(
      activeInvocation.value?.status ?? '',
    ),
  )

  const lastUserMessage = computed(() =>
    [...messages.value].reverse().find(
      (message) => message.role === 'user',
    ),
  )

  const canRegenerate = computed(
    () => Boolean(lastUserMessage.value && activeConversationId.value),
  )

  watch(
    () => route.params.id,
    () => {
      void initialize()
    },
    { immediate: true },
  )

  onUnmounted(() => {
    unsubscribeInvocation?.()
  })

  /**
   * 加载 Agent 列表、当前工作区和可选项。
   */
  async function initialize() {
    unsubscribeInvocation?.()
    unsubscribeInvocation = undefined
    activeInvocation.value = undefined
    toolItems.value = []
    messages.value = []
    messageRequestId += 1
    loadingMessages.value = false
    chatError.value = ''
    settingsError.value = ''
    pageError.value = ''
    terminalHandled = false

    await loadResources()
    if (!agentId.value) {
      selectedAgent.value = undefined
      conversations.value = []
      activeConversationId.value = ''
      return
    }
    await loadWorkspace(agentId.value)
  }

  /**
   * 加载 Agent、模型和知识库等共享选项。
   */
  async function loadResources() {
    loadingAgents.value = true
    pageError.value = ''
    try {
      const [agentList, modelList, knowledgeList, skillList] =
        await Promise.all([
          listAgents(),
          resourcesLoaded
            ? Promise.resolve(models.value)
            : listModelConnections(),
          resourcesLoaded
            ? Promise.resolve(knowledgeBases.value)
            : listKnowledgeBases(),
          resourcesLoaded
            ? Promise.resolve(skillInstalls.value)
            : listSkillInstalls(),
        ])
      agents.value = agentList
      models.value = modelList
      knowledgeBases.value = knowledgeList
      skillInstalls.value = skillList
      resourcesLoaded = true
    } catch (error) {
      pageError.value = requestError(error, 'Agent 列表加载失败。')
    } finally {
      loadingAgents.value = false
    }
  }

  /**
   * 加载指定 Agent 的会话并恢复路由中的会话与 invocation。
   *
   * @param id Agent ID。
   */
  async function loadWorkspace(id: string) {
    loadingConversations.value = true
    try {
      const [agent, conversationList] = await Promise.all([
        getAgent(id),
        listAgentConversations(id),
      ])
      if (route.params.id !== id) return
      selectedAgent.value = agent
      conversations.value = conversationList
      const requestedConversation = queryValue(route.query.conversation)
      const requestedInvocation = queryValue(route.query.invocation)
      const targetConversation =
        conversationList.find(
          (item) => item.id === requestedConversation,
        )?.id ??
        conversationList[0]?.id ??
        ''
      activeConversationId.value = targetConversation
      if (targetConversation) {
        await loadMessages(targetConversation)
        if (requestedInvocation) {
          await restoreInvocation(requestedInvocation)
        }
        await replaceRoute(targetConversation, requestedInvocation)
      }
    } catch (error) {
      pageError.value = requestError(error, 'Agent 工作区加载失败。')
    } finally {
      loadingConversations.value = false
    }
  }

  /**
   * 加载指定会话消息。
   *
   * @param conversationId 外部会话 ID。
   */
  async function loadMessages(conversationId: string) {
    const requestId = ++messageRequestId
    loadingMessages.value = true
    try {
      const nextMessages = await listAgentMessages(conversationId, {
        after: 0,
        limit: 500,
      })
      if (!isCurrentMessageRequest(requestId, conversationId)) return
      messages.value = nextMessages
    } catch (error) {
      if (!isCurrentMessageRequest(requestId, conversationId)) return
      chatError.value = requestError(error, '会话消息加载失败。')
    } finally {
      if (requestId === messageRequestId) loadingMessages.value = false
    }
  }

  /**
   * 判断消息请求是否仍可写入当前会话。
   *
   * @param requestId 消息请求序号。
   * @param conversationId 发起请求的会话。
   * @returns 是否为最新且可见的请求。
   */
  function isCurrentMessageRequest(
    requestId: number,
    conversationId: string,
  ) {
    return isConversationRequestCurrent(
      requestId,
      messageRequestId,
      conversationId,
      activeConversationId.value,
    )
  }

  /**
   * 切换会话并清理上一轮流状态。
   *
   * @param conversationId 外部会话 ID。
   */
  async function selectConversation(conversationId: string) {
    if (conversationId === activeConversationId.value) return
    unsubscribeInvocation?.()
    unsubscribeInvocation = undefined
    activeInvocation.value = undefined
    toolItems.value = []
    chatError.value = ''
    terminalHandled = false
    activeConversationId.value = conversationId
    await replaceRoute(conversationId)
    await loadMessages(conversationId)
  }

  /**
   * 创建新会话并打开。
   */
  async function createConversation() {
    if (!selectedAgent.value) return
    chatError.value = ''
    try {
      const conversation = await createAgentConversation(
        selectedAgent.value.id,
      )
      conversations.value = [
        conversation,
        ...conversations.value.filter(
          (item) => item.id !== conversation.id,
        ),
      ]
      await selectConversation(conversation.id)
    } catch (error) {
      chatError.value = requestError(error, '创建会话失败。')
    }
  }

  /**
   * 发送用户消息并启动 SSE。
   *
   * @param content 用户消息正文。
   */
  async function sendMessage(content: string) {
    if (!selectedAgent.value || sending.value) return
    const targetAgentId = selectedAgent.value.id
    chatError.value = ''
    sending.value = true
    try {
      let conversationId = activeConversationId.value
      if (!conversationId) {
        const conversation = await createAgentConversation(
          selectedAgent.value.id,
        )
        conversations.value = [conversation, ...conversations.value]
        conversationId = conversation.id
        activeConversationId.value = conversationId
      }
      const accepted = await sendAgentMessage(
        conversationId,
        { content },
        createIdempotencyKey(),
      )
      if (
        selectedAgent.value?.id !== targetAgentId
        || !isActiveConversation(conversationId)
      ) {
        return
      }
      mergeMessages(accepted.messages)
      await refreshConversations()
      await beginInvocation(accepted.invocationId, conversationId)
    } catch (error) {
      chatError.value = requestError(error, '消息发送失败。')
    } finally {
      sending.value = false
    }
  }

  /**
   * 从本轮最后一个用户消息重新生成回答。
   */
  async function regenerate() {
    if (
      !activeConversationId.value ||
      !lastUserMessage.value ||
      streaming.value
    ) {
      return
    }
    const conversationId = activeConversationId.value
    chatError.value = ''
    try {
      const accepted = await retryAgentMessage(
        conversationId,
        lastUserMessage.value.id,
      )
      if (!isActiveConversation(conversationId)) return
      mergeMessages(accepted.messages)
      await beginInvocation(
        accepted.invocationId,
        conversationId,
      )
    } catch (error) {
      chatError.value = requestError(error, '重新生成失败。')
    }
  }

  /**
   * 加载 invocation 并开始订阅事件。
   *
   * @param invocationId 外部 invocation ID。
   * @param conversationId 所属会话。
   */
  async function beginInvocation(
    invocationId: string,
    conversationId: string,
  ) {
    const invocation = await getAgentInvocation(invocationId)
    if (!isActiveConversation(conversationId)) return
    activeInvocation.value = invocation
    toolItems.value = []
    terminalHandled = false
    await replaceRoute(conversationId, invocationId)
    if (isActiveStatus(invocation.status)) {
      clearAssistantPlaceholder(invocation)
      unsubscribeInvocation?.()
      unsubscribeInvocation = subscribeAgentInvocationEvents({
        invocationId,
        afterSeq: 0,
        onEvent: applyInvocationEvent,
        onError(error) {
          chatError.value = error.message
        },
        onEnd() {
          void finalizeInvocation()
        },
      })
    } else {
      restoreToolItemsFromResult(invocation)
    }
  }

  /**
   * 刷新后恢复 query 中的 invocation。
   *
   * @param invocationId 外部 invocation ID。
   */
  async function restoreInvocation(invocationId: string) {
    try {
      const invocation = await getAgentInvocation(invocationId)
      if (
        invocation.conversationId &&
        invocation.conversationId !== activeConversationId.value
      ) {
        return
      }
      activeInvocation.value = invocation
      terminalHandled = false
      if (isActiveStatus(invocation.status)) {
        clearAssistantPlaceholder(invocation)
        toolItems.value = []
        unsubscribeInvocation?.()
        unsubscribeInvocation = subscribeAgentInvocationEvents({
          invocationId,
          onEvent: applyInvocationEvent,
          onError(error) {
            chatError.value = error.message
          },
          onEnd() {
            void finalizeInvocation()
          },
        })
      } else {
        restoreToolItemsFromResult(invocation)
      }
    } catch (error) {
      chatError.value = requestError(error, 'invocation 恢复失败。')
    }
  }

  /**
   * 应用单条 SSE 事件到可见消息与工具时间线。
   *
   * @param event Agent invocation 事件。
   */
  function applyInvocationEvent(event: AgentInvocationEventDto) {
    const invocation = activeInvocation.value
    if (!invocation) return
    if (event.type === 'invocation.queued') {
      activeInvocation.value = { ...invocation, status: 'queued' }
      return
    }
    if (event.type === 'invocation.interrupted') {
      activeInvocation.value = {
        ...invocation,
        status: 'interrupted',
      }
      return
    }
    if (event.type === 'invocation.resumed') {
      activeInvocation.value = { ...invocation, status: 'queued' }
      return
    }
    if (event.type === 'message.delta') {
      const text = payloadString(event, 'text')
      if (text) appendAssistantText(invocation, text)
      if (activeInvocation.value?.status === 'queued') {
        activeInvocation.value = {
          ...activeInvocation.value,
          status: 'running',
        }
      }
      return
    }
    if (event.type === 'message.completed') {
      const text = payloadString(event, 'text')
      if (text !== undefined) replaceAssistantText(invocation, text)
      return
    }
    if (event.type === 'tool.started') {
      const id =
        payloadString(event, 'toolCallId') ?? `tool-${event.seq}`
      toolItems.value = [
        ...toolItems.value.filter((item) => item.id !== id),
        {
          id,
          name: payloadString(event, 'name') ?? 'tool',
          status: 'running',
          summary:
            payloadString(event, 'argumentsSummary') ?? '开始执行',
        },
      ]
      return
    }
    if (
      event.type === 'tool.output' ||
      event.type === 'tool.failed'
    ) {
      const id = payloadString(event, 'toolCallId') ?? ''
      const status =
        event.type === 'tool.output' ? 'succeeded' : 'failed'
      const summary =
        event.type === 'tool.output'
          ? payloadString(event, 'resultSummary') ?? '执行成功'
          : payloadString(event, 'message') ?? '执行失败'
      toolItems.value = toolItems.value.map((item) =>
        item.id === id ? { ...item, status, summary } : item,
      )
      if (event.type === 'tool.failed') {
        chatError.value = summary
      }
      return
    }
    if (
      event.type === 'invocation.completed' ||
      event.type === 'invocation.failed' ||
      event.type === 'invocation.cancelled'
    ) {
      const status =
        event.type === 'invocation.completed'
          ? 'succeeded'
          : event.type === 'invocation.failed'
            ? 'failed'
            : 'cancelled'
      activeInvocation.value = { ...invocation, status }
      void finalizeInvocation()
    }
  }

  /**
   * 停止当前 invocation。
   */
  async function stopInvocation() {
    if (!activeInvocation.value || cancelling.value) return
    cancelling.value = true
    try {
      const result = await cancelAgentInvocation(
        activeInvocation.value.id,
      )
      activeInvocation.value = {
        ...activeInvocation.value,
        status: result.status,
      }
      if (!isActiveStatus(result.status)) {
        await finalizeInvocation()
      }
    } catch (error) {
      chatError.value = requestError(error, '停止生成失败。')
    } finally {
      cancelling.value = false
    }
  }

  /**
   * 终态后刷新消息、会话摘要和 invocation 结果。
   */
  async function finalizeInvocation() {
    if (terminalHandled) return
    terminalHandled = true
    const invocationId = activeInvocation.value?.id
    const conversationId = activeConversationId.value
    unsubscribeInvocation?.()
    unsubscribeInvocation = undefined
    try {
      const tasks: Promise<unknown>[] = []
      if (conversationId) tasks.push(loadMessages(conversationId))
      tasks.push(refreshConversations())
      if (invocationId) {
        tasks.push(
          getAgentInvocation(invocationId).then((invocation) => {
            if (!isActiveConversation(conversationId)) return
            activeInvocation.value = invocation
            restoreToolItemsFromResult(invocation)
          }),
        )
      }
      await Promise.allSettled(tasks)
    } finally {
      cancelling.value = false
    }
  }

  /**
   * 刷新会话列表摘要。
   */
  async function refreshConversations() {
    if (!selectedAgent.value) return
    try {
      conversations.value = await listAgentConversations(
        selectedAgent.value.id,
      )
    } catch {
      // Keep the current conversation list when a background refresh fails.
    }
  }

  /**
   * 合并发送响应中的消息，按 seq 去重排序。
   *
   * @param incoming 新消息。
   */
  function mergeMessages(incoming: AgentMessageDto[]) {
    const byId = new Map(
      messages.value.map((message) => [message.id, message]),
    )
    incoming.forEach((message) => byId.set(message.id, message))
    messages.value = [...byId.values()].sort(
      (left, right) => left.seq - right.seq,
    )
  }

  /**
   * 清空助手占位，随后由 SSE backlog 重建流式文本。
   *
   * @param invocation 当前 invocation。
   */
  function clearAssistantPlaceholder(invocation: AgentInvocationDto) {
    const assistantMessageId =
      invocationAssistantMessageId(invocation)
    if (!assistantMessageId) return
    messages.value = messages.value.map((message) =>
      message.id === assistantMessageId
        ? { ...message, content: '', status: 'pending' }
        : message,
    )
  }

  /**
   * 追加流式文本。
   *
   * @param invocation 当前 invocation。
   * @param text 增量文本。
   */
  function appendAssistantText(
    invocation: AgentInvocationDto,
    text: string,
  ) {
    const assistantMessageId =
      invocationAssistantMessageId(invocation)
    if (!assistantMessageId) return
    messages.value = messages.value.map((message) =>
      message.id === assistantMessageId
        ? {
            ...message,
            content: `${message.content}${text}`,
            status: 'streaming',
          }
        : message,
    )
  }

  /**
   * 替换助手完整文本。
   *
   * @param invocation 当前 invocation。
   * @param text 完整文本。
   */
  function replaceAssistantText(
    invocation: AgentInvocationDto,
    text: string,
  ) {
    const assistantMessageId =
      invocationAssistantMessageId(invocation)
    if (!assistantMessageId) return
    messages.value = messages.value.map((message) =>
      message.id === assistantMessageId
        ? {
            ...message,
            content: text,
            status: 'streaming',
          }
        : message,
    )
  }

  /**
   * 从 invocation request 读取助手占位 ID。
   *
   * @param invocation invocation DTO。
   * @returns 外部消息 ID。
   */
  function invocationAssistantMessageId(
    invocation: AgentInvocationDto,
  ) {
    const value = invocation.request.assistantMessageId
    return typeof value === 'string' ? value : ''
  }

  /**
   * 从持久化结果恢复工具时间线。
   *
   * @param invocation invocation DTO。
   */
  function restoreToolItemsFromResult(
    invocation: AgentInvocationDto,
  ) {
    const result = invocation.result as
      | { steps?: unknown; toolCalls?: unknown }
      | null
      | undefined
    const toolCalls = Array.isArray(result?.toolCalls)
      ? result.toolCalls
      : []
    toolItems.value = toolCalls
      .filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) &&
          typeof item === 'object' &&
          !Array.isArray(item),
      )
      .map((item, index) => ({
        id: typeof item.id === 'string' ? item.id : `tool-${index}`,
        name: typeof item.name === 'string' ? item.name : 'tool',
        status:
          item.status === 'failed'
            ? 'failed'
            : item.status === 'succeeded'
              ? 'succeeded'
              : 'running',
        summary:
          item.status === 'failed' &&
          item.error &&
          typeof item.error === 'object' &&
          typeof (item.error as Record<string, unknown>).message ===
            'string'
            ? String(
                (item.error as Record<string, unknown>).message,
              )
            : item.status === 'succeeded'
              ? '执行成功'
              : '执行中',
      }))
  }

  /**
   * 保存 Agent 配置并保持当前会话选中。
   *
   * @param input 名称、说明和完整定义。
   */
  async function saveAgent(input: AgentSavedInput) {
    if (!selectedAgent.value) return
    savingSettings.value = true
    settingsError.value = ''
    try {
      const updated = await updateAgent(selectedAgent.value.id, input)
      selectedAgent.value = updated
      agents.value = agents.value.map((agent) =>
        agent.id === updated.id ? updated : agent,
      )
    } catch (error) {
      settingsError.value = requestError(
        error,
        'Agent 配置保存失败。',
      )
    } finally {
      savingSettings.value = false
    }
  }

  /**
   * 切换到另一个 Agent。
   *
   * @param id Agent ID。
   */
  async function openAgent(id: string) {
    await router.push(`/agents/${id}`)
  }

  /**
   * 用当前会话和 invocation 更新路由 query。
   *
   * @param conversationId 外部会话 ID。
   * @param invocationId 可选 invocation ID。
   */
  async function replaceRoute(
    conversationId: string,
    invocationId?: string,
  ) {
    if (!agentId.value) return
    const query: Record<string, string> = {
      conversation: conversationId,
    }
    if (invocationId) query.invocation = invocationId
    await router.replace({
      path: `/agents/${agentId.value}`,
      query,
    })
  }

  /**
   * 读取 query 中的单值字符串。
   *
   * @param value Vue Router query 值。
   * @returns 字符串或 undefined。
   */
  function queryValue(value: unknown) {
    return typeof value === 'string' && value ? value : undefined
  }

  /**
   * 判断 invocation 是否仍占用会话。
   *
   * @param status invocation 状态。
   * @returns 是否活动。
   */
  function isActiveStatus(status: string) {
    return ['queued', 'running', 'waiting'].includes(status)
  }

  /**
   * 判断会话是否仍是当前打开的目标。
   *
   * @param conversationId 会话 ID。
   * @returns 是否仍为当前会话。
   */
  function isActiveConversation(conversationId: string) {
    return isConversationRequestCurrent(
      0,
      0,
      conversationId,
      activeConversationId.value,
    )
  }

  /**
   * 读取 SSE payload 中的字符串字段。
   *
   * @param event 事件。
   * @param key payload 字段。
   * @returns 字符串或 undefined。
   */
  function payloadString(
    event: AgentInvocationEventDto,
    key: string,
  ) {
    const value = event.payload[key]
    return typeof value === 'string' ? value : undefined
  }

  /**
   * 创建可选的请求幂等键。
   *
   * @returns UUID 或 undefined。
   */
  function createIdempotencyKey() {
    return globalThis.crypto?.randomUUID?.()
  }

  return {
    agentId,
    agents,
    selectedAgent,
    conversations,
    activeConversation,
    activeConversationId,
    messages,
    activeInvocation,
    toolItems,
    models,
    knowledgeBases,
    skillInstalls,
    loadingAgents,
    loadingConversations,
    loadingMessages,
    savingSettings,
    sending,
    cancelling,
    pageError,
    chatError,
    settingsError,
    streaming,
    canRegenerate,
    initialize,
    loadResources,
    selectConversation,
    createConversation,
    sendMessage,
    regenerate,
    stopInvocation,
    saveAgent,
    openAgent,
  }
}
