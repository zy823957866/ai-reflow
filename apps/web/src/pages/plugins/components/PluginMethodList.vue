<template>
  <div class="divide-y divide-line">
    <article
      v-for="row in rows"
      :key="row.method.methodId"
      class="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3"
    >
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <strong class="text-[13px] font-650 text-ink">{{ row.method.name }}</strong>
          <span
            v-if="row.method.annotations.readOnly"
            class="rounded-[4px] bg-surface-3 px-1.5 py-0.5 text-[11px] text-subtle"
          >
            只读
          </span>
          <span
            v-if="row.method.annotations.destructive"
            class="rounded-[4px] bg-danger-soft px-1.5 py-0.5 text-[11px] text-danger"
          >
            有风险
          </span>
        </div>
        <p class="mb-0 mt-1 text-[12px] leading-[1.55] text-muted">
          {{ row.method.description || '调用该插件方法。' }}
        </p>
        <div class="mt-2 flex flex-wrap items-center gap-1.5">
          <span
            v-for="parameter in row.parameters"
            :key="parameter.name"
            class="rounded-[4px] border border-line bg-[var(--surface-2)] px-1.5 py-0.5 text-[11px] text-muted"
            :title="parameter.description"
          >
            {{ parameter.label }}
            <span v-if="parameter.required" class="text-danger">*</span>
          </span>
          <Button
            variant="unstyled"
            v-if="row.parameters.length"
            type="button"
            class="border-0 bg-transparent px-1 text-[11px] text-primary"
            @click="
              showParameters =
                showParameters === row.method.methodId ? '' : row.method.methodId
            "
          >
            参数
          </Button>
        </div>
        <div
          v-if="showParameters === row.method.methodId"
          class="mt-2 grid gap-1 rounded-[6px] border border-line bg-[var(--surface-2)] p-2 sm:grid-cols-2"
        >
          <div
            v-for="parameter in row.parameters"
            :key="parameter.name"
            class="min-w-0 text-[11px] text-muted"
          >
            <span class="font-mono text-ink">{{ parameter.name }}</span>
            <span v-if="parameter.example" class="ml-1 text-subtle">
              示例 {{ parameter.example }}
            </span>
          </div>
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <span
          class="text-[11px]"
          :class="row.method.available ? 'text-success' : 'text-subtle'"
        >
          {{ availabilityLabel(row.method) }}
        </span>
        <Button
          v-if="entryId"
          size="sm"
          variant="ghost"
          class="h-7 gap-1 px-2 text-[12px]"
          :data-testid="`debug-plugin-method-${row.method.methodId}`"
          :disabled="!installed"
          :title="installed ? '调试方法' : '启用插件后可调试'"
          @click="
            debugMethodId =
              debugMethodId === row.method.methodId ? '' : row.method.methodId
          "
        >
          <Terminal :size="12" />
          调试
        </Button>
        <Button
          size="sm"
          variant="outline"
          class="h-7 gap-1 px-2.5 text-[12px]"
          :data-testid="`add-plugin-method-${row.method.methodId}`"
          :disabled="addDisabled(row.method)"
          @click="$emit('add', row.method)"
        >
          <Plus :size="12" />
          添加
        </Button>
      </div>
      <div v-if="entryId && debugMethodId === row.method.methodId" class="w-full">
        <PluginMethodDebugPanel
          :entry-id="entryId"
          :method="row.method"
          :installed="Boolean(installed)"
        />
      </div>
    </article>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { Button } from '@ai-reflow/ui'
import { Plus, Terminal } from 'lucide-vue-next'
import type { PluginMethod } from '../types'
import {
  pluginMethodAddability,
  pluginMethodParameters,
} from '../utils'
import PluginMethodDebugPanel from './PluginMethodDebugPanel.vue'

const props = defineProps<{
  methods: PluginMethod[]
  installed?: boolean
  entryId?: string
}>()

defineEmits<{
  add: [method: PluginMethod]
}>()

const showParameters = ref('')
const debugMethodId = ref('')

const rows = computed(() =>
  props.methods.map((method) => ({
    method,
    parameters: pluginMethodParameters(method),
  })),
)

/**
 * 返回方法可添加状态文案。
 *
 * @param method 方法描述符。
 * @returns 状态说明。
 */
function availabilityLabel(method: PluginMethod) {
  if (method.available) return '可直接添加'
  if (pluginMethodAddability(method, Boolean(props.installed)) === 'blocked') {
    return '请先启用或升级'
  }
  if (method.credentialState === 'missing') return '需配置凭据'
  if (method.credentialState === 'not_installed') return '启用后可用'
  return '当前不可用'
}

function addDisabled(method: PluginMethod) {
  return pluginMethodAddability(method, Boolean(props.installed)) === 'blocked'
}

</script>
