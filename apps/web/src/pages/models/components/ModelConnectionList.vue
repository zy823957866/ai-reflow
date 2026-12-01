<template>
  <section class="surface h-full shrink-0 overflow-hidden">
    <div class="flex min-h-14 items-center justify-between gap-3.5 border-b border-line px-4 py-2.5">
      <div>
        <h2 class="m-0 text-[14px]">模型连接</h2>
        <p class="mb-0 mt-1 text-[12px] text-subtle max-[620px]:hidden">工作区级连接，节点可选择覆盖默认模型</p>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <span class="inline-flex h-[29px] items-center gap-[5px] rounded-[6px] bg-success-soft px-[9px] text-[12px] text-success max-[620px]:hidden">
          <ShieldCheck :size="13" />
          API Key 加密存储
        </span>
        <Button size="sm" @click="emit('create')"><Plus :size="14" /> 新增连接</Button>
      </div>
    </div>

    <div class="overflow-x-auto max-[900px]:hidden">
      <table class="data-table min-w-[820px]">
        <thead>
          <tr>
            <th class="w-[25%]">连接</th>
            <th class="w-[19%]">模型</th>
            <th class="w-[23%]">API Key</th>
            <th class="w-[14%]">状态</th>
            <th class="w-[19%] text-right">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="loading">
            <td colspan="5" class="h-[150px] text-center text-subtle">正在加载模型连接…</td>
          </tr>
          <tr v-else-if="!models.length">
            <td colspan="5" class="h-[180px]">
              <div class="flex flex-col items-center justify-center gap-2 text-center">
                <span class="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--surface-3)] text-subtle">
                  <Cpu :size="17" />
                </span>
                <strong class="text-[12px] text-ink">还没有模型连接</strong>
                <span class="text-[12px] text-subtle">添加供应商、模型与 API Key 后即可在工作流中选择。</span>
                <Button size="sm" class="mt-1" @click="emit('create')"><Plus :size="13" /> 新增连接</Button>
              </div>
            </td>
          </tr>
          <template v-else>
            <tr v-for="connection in models" :key="connection.id">
              <td>
                <div class="flex min-w-0 items-center gap-2.5">
                  <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] font-mono text-[11px] font-700" :class="providerMarkClass(connection.provider)">
                    {{ providerInitial(connection.provider) }}
                  </span>
                  <div class="min-w-0">
                    <div class="flex min-w-0 items-center gap-1.5">
                      <strong class="truncate text-[12px] text-ink">{{ connection.name }}</strong>
                      <span v-if="connection.isDefault" class="inline-flex h-[18px] shrink-0 items-center rounded-[4px] bg-success-soft px-[5px] text-[11px] font-600 text-success">默认</span>
                    </div>
                    <div class="mt-0.5 truncate text-[11px] text-subtle">{{ providerLabel(connection.provider) }}</div>
                  </div>
                </div>
              </td>
              <td>
                <div class="truncate font-mono text-[12px] text-ink">{{ connection.model }}</div>
                <div class="mt-0.5 text-[11px] text-subtle">{{ connection.contextWindow.toLocaleString('zh-CN') }} ctx</div>
              </td>
              <td>
                <div class="flex min-w-0 items-center gap-1.5">
                  <KeyRound :size="12" class="shrink-0 text-subtle" />
                  <span class="truncate font-mono text-[12px]" :class="connection.hasApiKey ? 'text-ink' : 'text-subtle'">
                    {{ connection.hasApiKey ? connection.credentialMask : '未配置' }}
                  </span>
                </div>
                <div class="mt-0.5 text-[11px]" :class="connection.hasApiKey ? 'text-success' : 'text-subtle'">
                  {{ keySourceLabel(connection) }}
                </div>
              </td>
              <td>
                <div class="flex flex-col items-start gap-1">
                  <StatusBadge :status="connection.status" />
                  <span class="text-[11px] tabular-nums text-subtle">{{ connection.latencyMs }}ms</span>
                </div>
              </td>
              <td>
                <div class="flex items-center justify-end gap-0.5">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    class="!h-7 !w-7 text-subtle hover:text-ink"
                    :disabled="connection.testing"
                    :aria-label="connection.testing ? '测试中' : '测试连接'"
                    :title="connection.testing ? '测试中…' : '测试连接'"
                    @click="emit('test', connection)"
                  >
                    <LoaderCircle v-if="connection.testing" :size="13" class="animate-spin" />
                    <PlugZap v-else :size="13" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    class="!h-7 !w-7 text-subtle hover:text-ink"
                    aria-label="编辑连接"
                    title="编辑连接"
                    @click="emit('edit', connection)"
                  >
                    <Pencil :size="13" />
                  </Button>
                  <Button
                    v-if="!connection.isDefault"
                    variant="ghost"
                    size="icon-sm"
                    class="!h-7 !w-7 text-subtle hover:text-ink"
                    aria-label="设为默认"
                    title="设为默认"
                    @click="emit('set-default', connection)"
                  >
                    <Star :size="13" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    class="!h-7 !w-7 text-subtle hover:text-danger disabled:text-subtle"
                    :disabled="connection.isDefault"
                    :title="connection.isDefault ? '默认连接不能直接删除' : '删除连接'"
                    @click="emit('remove', connection)"
                  >
                    <Trash2 :size="13" />
                  </Button>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <div class="hidden flex-col max-[900px]:flex">
      <div v-if="loading" class="flex min-h-[120px] items-center justify-center text-[12px] text-subtle">正在加载模型连接…</div>
      <div v-else-if="!models.length" class="flex min-h-[180px] flex-col items-center justify-center gap-2 px-4 text-center">
        <span class="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--surface-3)] text-subtle">
          <Cpu :size="17" />
        </span>
        <strong class="text-[12px] text-ink">还没有模型连接</strong>
        <span class="text-[12px] text-subtle">添加供应商、模型与 API Key 后即可在工作流中选择。</span>
        <Button size="sm" class="mt-1" @click="emit('create')"><Plus :size="13" /> 新增连接</Button>
      </div>
      <template v-else>
        <article v-for="connection in models" :key="connection.id" class="border-b border-line p-3 last:border-b-0">
          <div class="flex items-start justify-between gap-2">
            <div class="flex min-w-0 items-center gap-2.5">
              <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] font-mono text-[11px] font-700" :class="providerMarkClass(connection.provider)">
                {{ providerInitial(connection.provider) }}
              </span>
              <div class="min-w-0">
                <div class="flex min-w-0 items-center gap-1.5">
                  <strong class="truncate text-[12px] text-ink">{{ connection.name }}</strong>
                  <span v-if="connection.isDefault" class="inline-flex h-[18px] shrink-0 items-center rounded-[4px] bg-success-soft px-[5px] text-[11px] font-600 text-success">默认</span>
                </div>
                <div class="mt-0.5 truncate text-[11px] text-subtle">{{ providerLabel(connection.provider) }}</div>
              </div>
            </div>
            <StatusBadge :status="connection.status" />
          </div>

          <div class="mt-2.5 grid grid-cols-2 gap-2 text-[12px]">
            <div class="min-w-0">
              <span class="text-[11px] text-subtle">模型</span>
              <div class="truncate font-mono text-ink">{{ connection.model }}</div>
            </div>
            <div>
              <span class="text-[11px] text-subtle">上下文</span>
              <div class="tabular-nums text-ink">{{ connection.contextWindow.toLocaleString('zh-CN') }} ctx</div>
            </div>
          </div>

          <div class="mt-2 flex min-w-0 items-center gap-1.5 rounded-[5px] bg-[var(--surface-3)] px-2 py-1.5">
            <KeyRound :size="12" class="shrink-0 text-subtle" />
            <span class="truncate font-mono text-[12px]" :class="connection.hasApiKey ? 'text-ink' : 'text-subtle'">
              {{ connection.hasApiKey ? connection.credentialMask : '未配置' }}
            </span>
            <span class="ml-auto shrink-0 text-[11px]" :class="connection.hasApiKey ? 'text-success' : 'text-subtle'">
              {{ keySourceLabel(connection) }}
            </span>
          </div>

          <div class="mt-2 flex items-center justify-end gap-0.5">
            <Button
              variant="ghost"
              size="icon-sm"
              class="!h-7 !w-7 text-subtle hover:text-ink"
              :disabled="connection.testing"
              :aria-label="connection.testing ? '测试中' : '测试连接'"
              :title="connection.testing ? '测试中…' : '测试连接'"
              @click="emit('test', connection)"
            >
              <LoaderCircle v-if="connection.testing" :size="13" class="animate-spin" />
              <PlugZap v-else :size="13" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              class="!h-7 !w-7 text-subtle hover:text-ink"
              aria-label="编辑连接"
              title="编辑连接"
              @click="emit('edit', connection)"
            >
              <Pencil :size="13" />
            </Button>
            <Button
              v-if="!connection.isDefault"
              variant="ghost"
              size="icon-sm"
              class="!h-7 !w-7 text-subtle hover:text-ink"
              aria-label="设为默认"
              title="设为默认"
              @click="emit('set-default', connection)"
            >
              <Star :size="13" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              class="!h-7 !w-7 text-subtle hover:text-danger disabled:text-subtle"
              :disabled="connection.isDefault"
              :title="connection.isDefault ? '默认连接不能直接删除' : '删除连接'"
              @click="emit('remove', connection)"
            >
              <Trash2 :size="13" />
            </Button>
          </div>
        </article>
      </template>
    </div>

    <div class="flex items-start gap-1.5 border-t border-line bg-[var(--surface-2)] px-3.5 py-2 text-[12px] leading-[1.5] text-subtle">
      <CircleAlert :size="13" />
      <span>删除前会检查草稿、已发布版本、Agent 配置和进行中的会话引用；默认连接需先切换默认项。</span>
    </div>
  </section>
</template>

<script setup lang="ts">
import {
  CircleAlert,
  Cpu,
  KeyRound,
  LoaderCircle,
  Pencil,
  Plus,
  PlugZap,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-vue-next'
import { Button } from '@ai-reflow/ui'
import StatusBadge from '@/components/StatusBadge.vue'
import type { ModelConnectionItem } from '../api'
import {
  keySourceLabel,
  providerInitial,
  providerLabel,
  providerMarkClass,
} from '../utils'

defineProps<{
  models: ModelConnectionItem[]
  loading: boolean
}>()

const emit = defineEmits<{
  create: []
  test: [connection: ModelConnectionItem]
  edit: [connection: ModelConnectionItem]
  'set-default': [connection: ModelConnectionItem]
  remove: [connection: ModelConnectionItem]
}>()
</script>
