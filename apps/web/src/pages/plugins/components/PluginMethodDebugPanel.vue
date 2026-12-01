<template>
  <div
    class="w-full rounded-[6px] border border-line bg-surface px-3 py-2.5"
    data-testid="plugin-method-debug"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <span class="flex items-center gap-1.5 text-[11px] text-subtle">
        <Terminal :size="12" />
        调试 {{ method.name }}
      </span>
      <Button
        size="sm"
        variant="outline"
        class="h-7 gap-1 px-2.5 text-[12px]"
        :disabled="running || !installed"
        :data-testid="`run-plugin-method-${method.methodId}`"
        @click="run"
      >
        <LoaderCircle v-if="running" :size="12" class="animate-spin" />
        <Play v-else :size="12" />
        {{ running ? '执行中' : '执行' }}
      </Button>
    </div>

    <div v-if="parameters.length" class="mt-2 grid gap-2 sm:grid-cols-2">
      <label
        v-for="parameter in parameters"
        :key="parameter.name"
        class="block min-w-0"
      >
        <span class="text-[11px] text-subtle">
          {{ parameter.label }}
          <span v-if="parameter.required" class="text-danger">*</span>
        </span>
        <Input
          v-model="draft[parameter.name]"
          class="mt-1 h-8 font-mono text-[12px]"
          :data-testid="`plugin-debug-input-${parameter.name}`"
          :placeholder="parameter.example ?? parameter.description ?? ''"
        />
      </label>
    </div>

    <p v-if="!installed" class="mb-0 mt-2 text-[11px] text-subtle">
      启用插件后即可调试。
    </p>

    <div
      v-if="outcome"
      class="mt-2 overflow-hidden rounded-[6px] border"
      :class="outcome.ok ? 'border-line' : 'border-danger/30'"
      :data-testid="`plugin-debug-result-${method.methodId}`"
    >
      <div
        class="flex flex-wrap items-center gap-x-2 gap-y-1 px-2.5 py-1.5 text-[11px]"
        :class="outcome.ok ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'"
      >
        <span class="font-600">{{ outcome.ok ? '调用成功' : '调用失败' }}</span>
        <span>{{ outcome.durationMs }}ms</span>
        <span class="uppercase">{{ outcome.protocol }}</span>
        <span v-if="outcome.code" class="font-mono">{{ outcome.code }}</span>
      </div>
      <pre class="m-0 max-h-[320px] overflow-auto bg-[var(--surface-2)] px-2.5 py-2 text-[11px] leading-[1.55] text-muted">{{ outcome.text }}</pre>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  reactive,
  ref,
  watch,
} from 'vue'
import { Button, Input } from '@ai-reflow/ui'
import {
  LoaderCircle,
  Play,
  Terminal,
} from 'lucide-vue-next'
import { ApiError } from '@/api/client'
import { notifyError } from '@/shared/toast'
import { debugPluginMethod } from '../api'
import type { PluginMethod } from '../types'
import { pluginMethodParameters } from '../utils'

const props = defineProps<{
  entryId: string
  method: PluginMethod
  installed: boolean
}>()

interface DebugOutcome {
  ok: boolean
  durationMs: number
  protocol: string
  code?: string
  text: string
}

const draft = reactive<Record<string, string>>({})
const running = ref(false)
const outcome = ref<DebugOutcome>()

const parameters = computed(() => pluginMethodParameters(props.method))

watch(
  () => props.method.methodId,
  () => {
    outcome.value = undefined
    resetDraft()
  },
  { immediate: true },
)

function resetDraft() {
  for (const key of Object.keys(draft)) delete draft[key]
  for (const parameter of pluginMethodParameters(props.method)) {
    draft[parameter.name] = parameter.example ?? ''
  }
}

/**
 * 把表单文本按 Schema 类型转换为方法参数。
 *
 * @returns 参数对象；校验失败时返回 undefined 并弹出 Toast。
 */
function buildArguments() {
  const args: Record<string, unknown> = {}
  for (const parameter of parameters.value) {
    const raw = (draft[parameter.name] ?? '').trim()
    if (!raw) {
      if (parameter.required) {
        notifyError({
          title: '缺少必填参数',
          description: `请填写${parameter.label}。`,
        })
        return undefined
      }
      continue
    }
    if (parameter.type === 'number' || parameter.type === 'integer') {
      const value = Number(raw)
      if (!Number.isFinite(value)) {
        notifyError({
          title: '参数格式错误',
          description: `${parameter.label} 需要数字。`,
        })
        return undefined
      }
      args[parameter.name] = value
      continue
    }
    if (parameter.type === 'boolean') {
      args[parameter.name] = raw === 'true'
      continue
    }
    if (parameter.type === 'object' || parameter.type === 'array') {
      try {
        args[parameter.name] = JSON.parse(raw)
      } catch {
        notifyError({
          title: '参数格式错误',
          description: `${parameter.label} 需要合法 JSON。`,
        })
        return undefined
      }
      continue
    }
    args[parameter.name] = raw
  }
  return args
}

async function run() {
  if (running.value || !props.installed) return
  const args = buildArguments()
  if (!args) return
  running.value = true
  outcome.value = undefined
  try {
    const response = await debugPluginMethod(
      props.entryId,
      props.method.methodId,
      args,
    )
    outcome.value = {
      ok: true,
      durationMs: response.durationMs,
      protocol: response.protocol,
      text: formatResult(response.result),
    }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : '插件方法调用失败。'
    notifyError({
      title: '调试失败',
      description: message,
    })
    outcome.value = {
      ok: false,
      durationMs: 0,
      protocol: props.method.protocol,
      code: cause instanceof ApiError ? cause.code : undefined,
      text: formatError(cause),
    }
  } finally {
    running.value = false
  }
}

function formatResult(value: unknown) {
  const text = JSON.stringify(value, null, 2) ?? String(value)
  return text.length > 20_000
    ? `${text.slice(0, 20_000)}\n… 已截断，完整输出请在工作流运行记录查看`
    : text
}

function formatError(cause: unknown) {
  if (cause instanceof ApiError) {
    return JSON.stringify(
      {
        code: cause.code,
        message: cause.message,
        details: cause.details,
      },
      null,
      2,
    )
  }
  return cause instanceof Error ? cause.message : String(cause)
}
</script>
