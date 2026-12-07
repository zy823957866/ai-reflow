<template>
  <div
    class="agent-control-bar relative flex w-full shrink-0 items-center gap-2.5 overflow-hidden border-b border-primary/20 bg-primary-soft px-3 py-2"
    role="group"
    aria-label="浏览器控制状态"
  >
    <span
      class="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-surface text-primary"
    >
      <Globe :size="14" />
      <span
        class="control-breathe absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border-2 border-surface bg-primary"
      />
    </span>
    <div class="min-w-0 flex-1">
      <div class="flex min-w-0 items-center gap-1.5">
        <strong class="truncate text-[12px] leading-[1.4] text-ink">
          AI 正在控制浏览器
        </strong>
        <span
          class="control-tag shrink-0 rounded-[3px] border border-primary/25 bg-surface px-1.5 py-px font-mono text-[10px] leading-[1.4] text-primary"
        >
          browser-use
        </span>
      </div>
      <p
        class="mb-0 mt-0.5 truncate text-[12px] leading-[1.45] text-muted"
        aria-live="polite"
        aria-atomic="true"
      >
        {{ control.action }}
      </p>
    </div>
    <div class="flex shrink-0 items-center gap-2">
      <span
        v-if="elapsedLabel"
        class="font-mono text-[11px] leading-[1.4] text-subtle"
        :aria-label="`已运行 ${elapsedSeconds} 秒`"
        :title="`已运行 ${elapsedSeconds} 秒`"
      >
        {{ elapsedLabel }}
      </span>
      <Button
        variant="outline"
        size="xs"
        class="control-stop gap-1 border-primary/25 bg-surface text-[11px] text-primary"
        :disabled="cancelling"
        title="停止控制浏览器"
        @click="emit('stop')"
      >
        <LoaderCircle v-if="cancelling" :size="11" class="animate-spin" />
        <Square v-else :size="9" />
        {{ cancelling ? '停止中' : '停止控制' }}
      </Button>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  onMounted,
  onUnmounted,
  ref,
} from 'vue'
import { Button } from '@ai-reflow/ui'
import {
  Globe,
  LoaderCircle,
  Square,
} from 'lucide-vue-next'
import type { BrowserControlState } from '../types'

const props = defineProps<{
  control: BrowserControlState
  cancelling?: boolean
}>()

const emit = defineEmits<{
  stop: []
}>()

const now = ref(Date.now())
let timer: number | undefined

const elapsedSeconds = computed(() => {
  if (!props.control.startedAt) return 0
  const started = new Date(props.control.startedAt).getTime()
  if (Number.isNaN(started)) return 0
  return Math.max(0, Math.floor((now.value - started) / 1000))
})

const elapsedLabel = computed(() => {
  if (!props.control.startedAt) return ''
  const minutes = Math.floor(elapsedSeconds.value / 60)
  const seconds = elapsedSeconds.value % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
})

onMounted(() => {
  timer = window.setInterval(() => {
    now.value = Date.now()
  }, 1000)
})

onUnmounted(() => {
  if (timer !== undefined) window.clearInterval(timer)
})
</script>

<style scoped>
.agent-control-bar::before {
  content: '';
  position: absolute;
  inset: 0 auto auto 0;
  width: 28%;
  height: 1px;
  background: var(--primary);
  opacity: 0;
  animation: control-scan 3.6s ease-in-out infinite;
}

.control-breathe {
  animation: control-breathe 2.4s ease-in-out infinite;
}

@keyframes control-scan {
  0% {
    transform: translateX(-100%);
    opacity: 0;
  }

  15% {
    opacity: 0.55;
  }

  85% {
    opacity: 0.55;
  }

  100% {
    transform: translateX(357%);
    opacity: 0;
  }
}

@keyframes control-breathe {
  0%,
  100% {
    opacity: 0.55;
    transform: scale(0.9);
  }

  50% {
    opacity: 1;
    transform: scale(1.25);
  }
}

@media (max-width: 480px) {
  .control-tag {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .agent-control-bar::before,
  .control-breathe {
    animation: none;
  }

  .agent-control-bar::before {
    display: none;
  }
}
</style>
