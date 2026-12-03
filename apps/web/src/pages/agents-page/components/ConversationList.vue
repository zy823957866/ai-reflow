<template>
  <section class="flex h-full min-h-0 flex-col overflow-hidden bg-surface">
    <div class="flex min-h-[54px] shrink-0 items-center gap-2 border-b border-line bg-[var(--surface-2)] px-3">
      <Button
        variant="ghost"
        size="icon-sm"
        class="shrink-0 text-subtle"
        title="返回 Agent 列表"
        @click="$emit('back')"
      >
        <ChevronLeft :size="16" />
      </Button>
      <div class="min-w-0 flex-1">
        <h2 class="m-0 truncate text-[13px] font-650">
          {{ agentName || '会话' }}
        </h2>
      </div>
    </div>

    <div class="flex items-center gap-2 border-b border-line p-2">
      <Input
        v-model="query"
        class="h-8 min-w-0 flex-1 px-2.5 text-[12px]"
        placeholder="筛选会话"
        aria-label="筛选会话"
      />
      <Button
        size="icon-sm"
        class="shrink-0"
        title="新建会话"
        :disabled="loading || !agentName"
        @click="$emit('create')"
      >
        <Plus :size="15" />
      </Button>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto p-1.5">
      <div
        v-for="conversation in filteredConversations"
        :key="conversation.id"
        role="button"
        tabindex="0"
        class="agent-conversation-item group relative mb-1 flex w-full min-w-0 cursor-pointer flex-col items-stretch gap-1 rounded-[6px] border-0 px-2.5 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        :class="conversation.id === activeConversationId
          ? 'is-active bg-primary-soft text-ink'
          : 'bg-transparent text-muted hover:bg-[var(--surface-2)] hover:text-ink'"
        @click="$emit('select', conversation.id)"
        @keydown.enter.prevent="$emit('select', conversation.id)"
      >
        <span class="flex min-w-0 items-center gap-1.5">
          <MessageSquare
            :size="13"
            class="shrink-0"
            :class="conversation.id === activeConversationId ? 'text-primary' : 'text-subtle'"
          />
          <strong class="min-w-0 flex-1 truncate text-[12px] font-600">
            {{ conversation.title }}
          </strong>
          <Button
            variant="ghost"
            size="icon-sm"
            class="!h-6 !w-6 shrink-0 text-subtle opacity-60 group-hover:opacity-100 hover:text-danger"
            title="删除会话"
            @click.stop="requestDelete(conversation)"
          >
            <Trash2 :size="12" />
          </Button>
        </span>
        <span class="flex min-w-0 items-center gap-2 pl-[19px] pr-6 text-[12px] text-subtle">
          <span
            data-conversation-preview
            class="min-w-0 flex-1 truncate"
          >
            {{
              conversation.preview ||
              (conversation.messageCount ? '等待回复' : '尚未发送消息')
            }}
          </span>
          <span
            data-conversation-time
            class="shrink-0 tabular-nums"
          >
            {{ formatTime(conversation.lastMessageAt ?? conversation.updatedAt) }}
          </span>
        </span>
      </div>

      <div
        v-if="!loading && !filteredConversations.length"
        class="flex min-h-[160px] flex-col items-center justify-center gap-2 px-3 text-center text-[12px] text-subtle"
      >
        <MessageSquare :size="20" />
        <span>{{ query ? '没有匹配的会话' : '新建会话开始对话' }}</span>
        <Button
          v-if="!query && agentName"
          variant="outline"
          size="xs"
          @click="$emit('create')"
        >
          <Plus :size="12" /> 新建会话
        </Button>
      </div>

      <div
        v-if="loading"
        class="flex min-h-[120px] items-center justify-center gap-2 text-[12px] text-subtle"
      >
        <LoaderCircle :size="14" class="animate-spin" />
        正在加载会话
      </div>
    </div>
  </section>

  <Dialog
    :open="Boolean(deleteTarget)"
    @update:open="(open) => !open && (deleteTarget = undefined)"
  >
    <DialogContent class="w-[min(430px,calc(100vw-28px))]">
      <DialogTitle class="m-0 text-[17px] font-700">
        删除会话
      </DialogTitle>
      <DialogDescription class="mb-0 mt-1.5 text-[12px] leading-[1.6] text-subtle">
        确定删除“{{ deleteTarget?.title ?? '当前会话' }}”吗？消息与调用记录将一并删除，且无法恢复。
      </DialogDescription>
      <DialogFooter class="mt-1">
        <Button
          variant="outline"
          class="h-8 text-[12px]"
          @click="deleteTarget = undefined"
        >
          取消
        </Button>
        <Button
          variant="destructive"
          class="h-8 text-[12px]"
          @click="confirmDelete"
        >
          <Trash2 :size="13" />
          删除
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Input,
} from '@ai-reflow/ui'
import {
  ChevronLeft,
  LoaderCircle,
  MessageSquare,
  Plus,
  Trash2,
} from 'lucide-vue-next'
import type { AgentConversationDto } from '@/services/reflowApi'

const props = defineProps<{
  conversations: AgentConversationDto[]
  activeConversationId?: string
  agentName?: string
  loading?: boolean
}>()

const emit = defineEmits<{
  select: [conversationId: string]
  create: []
  delete: [conversationId: string]
  back: []
}>()

const query = ref('')
const deleteTarget = ref<AgentConversationDto>()

const filteredConversations = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  if (!keyword) return props.conversations
  return props.conversations.filter((conversation) =>
    `${conversation.title} ${conversation.preview}`
      .toLowerCase()
      .includes(keyword),
  )
})

/**
 * 打开删除会话确认框。
 *
 * @param conversation 目标会话。
 */
function requestDelete(conversation: AgentConversationDto) {
  deleteTarget.value = conversation
}

/**
 * 确认删除并通知父组件。
 */
function confirmDelete() {
  const id = deleteTarget.value?.id
  deleteTarget.value = undefined
  if (id) emit('delete', id)
}

/**
 * 返回会话列表中的紧凑时间标签。
 *
 * @param value ISO 时间。
 * @returns 本地时间或日期。
 */
function formatTime(value?: string) {
  if (!value) return '暂无活动'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '暂无活动'
  const now = new Date()
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  return sameDay
    ? date.toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : date.toLocaleDateString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
      })
}
</script>

<style scoped>
.agent-conversation-item.is-active::before {
  position: absolute;
  top: 7px;
  bottom: 7px;
  left: 0;
  width: 2px;
  border-radius: 2px;
  background: var(--primary);
  content: '';
}
</style>
