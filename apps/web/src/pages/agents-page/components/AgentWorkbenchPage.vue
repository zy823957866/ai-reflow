<template>
  <main class="flex h-[calc(100vh-62px)] min-h-[560px] flex-col overflow-hidden px-3 py-3 max-md:px-2.5 max-md:py-2.5">
    <div
      v-if="pageError"
      class="mb-2.5 flex shrink-0 items-start gap-2 rounded-[7px] border border-[#efbfc1] bg-danger-soft px-3 py-2.5 text-[12px] leading-[1.5] text-danger"
    >
      <CircleAlert :size="14" class="mt-0.5 shrink-0" />
      <span class="min-w-0 flex-1">{{ pageError }}</span>
      <Button
        variant="link"
        size="xs"
        class="shrink-0 text-[12px]"
        @click="initialize"
      >
        重试
      </Button>
    </div>

    <div class="surface flex min-h-0 flex-1 overflow-hidden">
      <div class="agent-workbench-grid h-full w-full min-h-0 max-md:hidden">
        <aside
          data-pane="agents"
          class="min-h-0 min-w-0 overflow-hidden"
        >
          <AgentSidebar
            :agents="agents"
            :active-agent-id="agentId"
            :loading="loadingAgents"
            @select="openAgent"
            @create="createOpen = true"
            @back="router.push('/agents')"
            @open-settings="settingsOpen = true"
            @open-conversations="conversationsOpen = true"
          />
        </aside>

        <section
          data-pane="config"
          class="workbench-pane config-pane min-h-0 min-w-0 overflow-hidden"
        >
          <AgentSettingsPanel
            v-if="selectedAgent"
            :agent="selectedAgent"
            :models="models"
            :knowledge-bases="knowledgeBases"
            :skill-installs="skillInstalls"
            :saving="savingSettings"
            :error="settingsError"
            @save="saveAgent"
          />
          <div
            v-else
            class="flex h-full items-center justify-center gap-2 text-[12px] text-subtle"
          >
            <LoaderCircle :size="14" class="animate-spin" />
            正在加载配置
          </div>
        </section>

        <section
          data-pane="chat"
          class="workbench-pane min-h-0 min-w-0 overflow-hidden"
        >
          <AgentChatPanel
            :messages="messages"
            :tool-items="toolItems"
            :active-invocation="activeInvocation"
            :agent-name="selectedAgent?.name"
            :conversation-title="activeConversation?.title"
            :streaming="streaming"
            :cancelling="cancelling"
            :can-regenerate="canRegenerate"
            :disabled="loadingMessages || !selectedAgent"
            :error="chatError"
            @send="sendMessage"
            @stop="stopInvocation"
            @regenerate="regenerate"
          />
        </section>

        <section
          data-pane="conversations"
          class="workbench-pane conversation-pane min-h-0 min-w-0 overflow-hidden"
        >
          <ConversationList
            :conversations="conversations"
            :active-conversation-id="activeConversationId"
            :agent-name="selectedAgent?.name"
            :loading="loadingConversations"
            @select="selectConversation"
            @create="createConversation"
          />
        </section>
      </div>

      <div class="flex h-full min-h-0 w-full flex-col md:hidden">
        <div class="mb-2 grid shrink-0 grid-cols-4 rounded-[7px] border border-line bg-[var(--surface-2)] p-[3px]">
          <Button
            v-for="pane in mobilePanes"
            :key="pane.value"
            variant="unstyled"
            type="button"
            class="h-8 rounded-[5px] border-0 text-[12px]"
            :class="mobilePane === pane.value
              ? 'bg-ink text-white'
              : 'bg-transparent text-subtle'"
            @click="mobilePane = pane.value"
          >
            {{ pane.label }}
          </Button>
        </div>

        <div class="min-h-0 flex-1">
          <AgentSidebar
            v-if="mobilePane === 'agents'"
            :agents="agents"
            :active-agent-id="agentId"
            :loading="loadingAgents"
            @select="openAgent"
            @create="createOpen = true"
            @back="router.push('/agents')"
            @open-settings="mobilePane = 'settings'"
            @open-conversations="mobilePane = 'conversations'"
          />
          <AgentSettingsPanel
            v-else-if="mobilePane === 'settings' && selectedAgent"
            :agent="selectedAgent"
            :models="models"
            :knowledge-bases="knowledgeBases"
            :skill-installs="skillInstalls"
            :saving="savingSettings"
            :error="settingsError"
            @save="saveAgent"
          />
          <AgentChatPanel
            v-else-if="mobilePane === 'chat'"
            :messages="messages"
            :tool-items="toolItems"
            :active-invocation="activeInvocation"
            :agent-name="selectedAgent?.name"
            :conversation-title="activeConversation?.title"
            :streaming="streaming"
            :cancelling="cancelling"
            :can-regenerate="canRegenerate"
            :disabled="loadingMessages || !selectedAgent"
            :error="chatError"
            @send="sendMessage"
            @stop="stopInvocation"
            @regenerate="regenerate"
          />
          <ConversationList
            v-else-if="mobilePane === 'conversations'"
            :conversations="conversations"
            :active-conversation-id="activeConversationId"
            :agent-name="selectedAgent?.name"
            :loading="loadingConversations"
            @select="selectConversationMobile"
            @create="createConversationMobile"
          />
        </div>
      </div>
    </div>
  </main>

  <Transition
    enter-active-class="transition-opacity duration-150"
    leave-active-class="transition-opacity duration-150"
    enter-from-class="opacity-0"
    leave-to-class="opacity-0"
  >
    <div
      v-if="settingsOpen || conversationsOpen"
      class="tablet-overlay fixed inset-0 z-45 bg-[rgba(10,12,18,0.24)]"
      @click="closeDrawers"
    />
  </Transition>

  <aside
    v-if="selectedAgent"
    class="tablet-drawer fixed inset-y-0 right-0 z-46 w-[min(380px,calc(100vw-20px))] border-l border-line bg-surface shadow-xl transition-transform duration-200"
    :class="settingsOpen ? 'translate-x-0' : 'translate-x-full'"
  >
    <div class="flex h-full min-h-0 flex-col">
      <div class="flex min-h-[44px] items-center justify-between border-b border-line px-3">
        <strong class="text-[12px]">Agent 配置</strong>
        <Button
          variant="ghost"
          size="icon-sm"
          title="关闭配置"
          @click="settingsOpen = false"
        >
          <X :size="15" />
        </Button>
      </div>
      <div class="min-h-0 flex-1">
        <AgentSettingsPanel
          :agent="selectedAgent"
          :models="models"
          :knowledge-bases="knowledgeBases"
          :skill-installs="skillInstalls"
          :saving="savingSettings"
          :error="settingsError"
          @save="saveAgent"
        />
      </div>
    </div>
  </aside>

  <aside
    class="tablet-drawer fixed inset-y-0 right-0 z-46 w-[min(320px,calc(100vw-20px))] border-l border-line bg-surface shadow-xl transition-transform duration-200"
    :class="conversationsOpen ? 'translate-x-0' : 'translate-x-full'"
  >
    <div class="flex h-full min-h-0 flex-col">
      <div class="flex min-h-[44px] items-center justify-between border-b border-line px-3">
        <strong class="text-[12px]">会话记录</strong>
        <Button
          variant="ghost"
          size="icon-sm"
          title="关闭会话记录"
          @click="conversationsOpen = false"
        >
          <X :size="15" />
        </Button>
      </div>
      <div class="min-h-0 flex-1">
        <ConversationList
          :conversations="conversations"
          :active-conversation-id="activeConversationId"
          :agent-name="selectedAgent?.name"
          :loading="loadingConversations"
          @select="selectConversation"
          @create="createConversation"
        />
      </div>
    </div>
  </aside>

  <AgentCreateDialog
    v-model:open="createOpen"
    :models="models"
    @created="handleCreated"
  />
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { Button } from '@ai-reflow/ui'
import {
  CircleAlert,
  LoaderCircle,
  X,
} from 'lucide-vue-next'
import type { AgentDto } from '../api'
import { useAgentWorkspace } from '../composables/useAgentWorkspace'
import type { AgentMobilePane } from '../types'
import AgentChatPanel from './AgentChatPanel.vue'
import AgentCreateDialog from './AgentCreateDialog.vue'
import AgentSettingsPanel from './AgentSettingsPanel.vue'
import AgentSidebar from './AgentSidebar.vue'
import ConversationList from './ConversationList.vue'

const router = useRouter()
const {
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
  cancelling,
  pageError,
  chatError,
  settingsError,
  streaming,
  canRegenerate,
  initialize,
  selectConversation,
  createConversation,
  sendMessage,
  regenerate,
  stopInvocation,
  saveAgent,
  openAgent,
} = useAgentWorkspace()

const createOpen = ref(false)
const settingsOpen = ref(false)
const conversationsOpen = ref(false)
const mobilePane = ref<AgentMobilePane>('chat')

const mobilePanes: Array<{ value: AgentMobilePane; label: string }> = [
  { value: 'agents', label: 'Agent' },
  { value: 'settings', label: '配置' },
  { value: 'chat', label: '对话' },
  { value: 'conversations', label: '会话' },
]

/**
 * 关闭窄屏侧滑面板。
 */
function closeDrawers() {
  settingsOpen.value = false
  conversationsOpen.value = false
}

/**
 * 移动端选择会话后回到对话。
 *
 * @param conversationId 会话 ID。
 */
async function selectConversationMobile(conversationId: string) {
  await selectConversation(conversationId)
  mobilePane.value = 'chat'
}

/**
 * 移动端创建会话后回到对话。
 */
async function createConversationMobile() {
  await createConversation()
  mobilePane.value = 'chat'
}

/**
 * 新建 Agent 后进入它的工作台。
 *
 * @param agent 新 Agent。
 */
async function handleCreated(agent: AgentDto) {
  await router.push(`/agents/${agent.id}`)
}
</script>

<style scoped>
.agent-workbench-grid {
  display: grid;
  grid-template-columns: 184px 330px minmax(0, 1fr) 220px;
}

.workbench-pane {
  border-left: 1px solid var(--line);
}

.tablet-overlay,
.tablet-drawer {
  display: none;
}

@media (min-width: 1720px) {
  .agent-workbench-grid {
    grid-template-columns: 220px 380px minmax(0, 1fr) 280px;
  }
}

@media (min-width: 768px) and (max-width: 1279px) {
  .agent-workbench-grid {
    grid-template-columns: 184px minmax(0, 1fr);
  }

  .config-pane,
  .conversation-pane {
    display: none;
  }

  .tablet-overlay,
  .tablet-drawer {
    display: block;
  }
}

@media (max-width: 767.9px) {
  .agent-workbench-grid {
    display: none;
  }
}

@media (min-width: 1280px) {
  .agent-workbench-grid :deep(.agent-sidebar-footer) {
    display: none;
  }
}
</style>
