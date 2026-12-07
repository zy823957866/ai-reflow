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
        <section
          data-pane="conversations"
          class="conversation-pane min-h-0 min-w-0 overflow-hidden"
        >
          <ConversationList
            :conversations="conversations"
            :active-conversation-id="activeConversationId"
            :agent-name="selectedAgent?.name"
            :loading="loadingConversations"
            @select="selectConversation"
            @create="createConversation"
            @delete="deleteConversation"
            @back="backToAgents"
          />
        </section>

        <section
          data-pane="chat"
          class="workbench-pane min-h-0 min-w-0 overflow-hidden"
        >
          <AgentChatPanel
            :messages="messages"
            :tool-groups="toolGroups"
            :browser-control="activeBrowserControl"
            :active-invocation="activeInvocation"
            :agent-name="selectedAgent?.name"
            :conversation-title="activeConversation?.title"
            :streaming="streaming"
            :cancelling="cancelling"
            :can-regenerate="canRegenerate"
            :disabled="loadingMessages || !selectedAgent"
            :error="chatError"
            :snapshot-stale="snapshotStale"
            :snapshot-revision="activeConversation?.revision"
            :latest-revision="selectedAgent?.revision"
            @send="sendMessage"
            @stop="stopInvocation"
            @regenerate="regenerate"
            @create-conversation="createConversation"
          />
        </section>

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
      </div>

      <div class="flex h-full min-h-0 w-full flex-col md:hidden">
        <div class="mb-2 grid shrink-0 grid-cols-3 rounded-[7px] border border-line bg-[var(--surface-2)] p-[3px]">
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
          <ConversationList
            v-if="mobilePane === 'conversations'"
            :conversations="conversations"
            :active-conversation-id="activeConversationId"
            :agent-name="selectedAgent?.name"
            :loading="loadingConversations"
            @select="selectConversationMobile"
            @create="createConversationMobile"
            @delete="deleteConversation"
            @back="backToAgents"
          />
          <AgentChatPanel
            v-else-if="mobilePane === 'chat'"
            :messages="messages"
            :tool-groups="toolGroups"
            :browser-control="activeBrowserControl"
            :active-invocation="activeInvocation"
            :agent-name="selectedAgent?.name"
            :conversation-title="activeConversation?.title"
            :streaming="streaming"
            :cancelling="cancelling"
            :can-regenerate="canRegenerate"
            :disabled="loadingMessages || !selectedAgent"
            :error="chatError"
            :snapshot-stale="snapshotStale"
            :snapshot-revision="activeConversation?.revision"
            :latest-revision="selectedAgent?.revision"
            @send="sendMessage"
            @stop="stopInvocation"
            @regenerate="regenerate"
            @create-conversation="createConversation"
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
      v-if="settingsOpen"
      class="tablet-overlay fixed inset-0 z-45 bg-[rgba(10,12,18,0.24)]"
      @click="settingsOpen = false"
    />
  </Transition>

  <aside
    v-if="selectedAgent && settingsOpen"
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
import { useAgentWorkspace } from '../composables/useAgentWorkspace'
import type { AgentMobilePane } from '../types'
import AgentChatPanel from './AgentChatPanel.vue'
import AgentSettingsPanel from './AgentSettingsPanel.vue'
import ConversationList from './ConversationList.vue'

const {
  selectedAgent,
  conversations,
  activeConversation,
  activeConversationId,
  snapshotStale,
  messages,
  activeInvocation,
  activeBrowserControl,
  toolGroups,
  models,
  knowledgeBases,
  skillInstalls,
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
  deleteConversation,
  sendMessage,
  regenerate,
  stopInvocation,
  saveAgent,
} = useAgentWorkspace()

const router = useRouter()
const settingsOpen = ref(false)
const mobilePane = ref<AgentMobilePane>('chat')

const mobilePanes: Array<{ value: AgentMobilePane; label: string }> = [
  { value: 'conversations', label: '会话' },
  { value: 'chat', label: '对话' },
  { value: 'settings', label: '配置' },
]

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
 * 返回 Agent 列表。
 */
async function backToAgents() {
  await router.push('/agents')
}
</script>

<style scoped>
.agent-workbench-grid {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr) 360px;
}

.workbench-pane {
  border-left: 1px solid var(--border-strong);
}

.tablet-overlay,
.tablet-drawer {
  display: none;
}

@media (min-width: 1720px) {
  .agent-workbench-grid {
    grid-template-columns: 300px minmax(0, 1fr) 420px;
  }
}

@media (min-width: 768px) and (max-width: 1279px) {
  .agent-workbench-grid {
    grid-template-columns: 250px minmax(0, 1fr);
  }

  .config-pane {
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
</style>
