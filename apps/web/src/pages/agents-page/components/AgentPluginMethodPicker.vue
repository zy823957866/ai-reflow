<template>
  <section class="border-b border-line px-3.5 py-3">
    <div class="mb-3 flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <Wrench :size="13" class="text-subtle" />
        <span class="text-[12px] font-650 uppercase tracking-[0.02em] text-subtle">
          插件方法
        </span>
      </div>
      <span class="text-[11px] text-subtle">
        已添加 {{ modelValue.length }} 个
      </span>
    </div>

    <div class="control-shell flex h-8 items-center gap-1.5 rounded-[6px] bg-[var(--surface-2)] px-2">
      <Search :size="12" class="shrink-0 text-subtle" />
      <Input
        v-model="search"
        class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] shadow-none"
        placeholder="搜索插件或方法"
        :disabled="disabled"
      />
    </div>

    <div
      v-if="loading"
      class="mt-2 flex h-16 items-center justify-center gap-2 rounded-[6px] border border-line text-[12px] text-subtle"
    >
      <LoaderCircle :size="13" class="animate-spin" />
      正在读取可用方法
    </div>
    <div
      v-else-if="!filteredGroups.length"
      class="mt-2 flex h-14 items-center justify-center rounded-[6px] border border-dashed border-line text-[11px] text-subtle"
    >
      {{ availableMethods.length ? '没有匹配方法' : '尚未安装可调用的插件方法' }}
    </div>
    <div v-else class="mt-2 max-h-[220px] space-y-2 overflow-y-auto pr-0.5">
      <div
        v-for="group in filteredGroups"
        :key="group.entryId"
        class="rounded-[6px] border border-line"
      >
        <div class="flex items-center gap-2 border-b border-line bg-[var(--surface-2)] px-2 py-1.5">
          <Plug :size="12" class="text-primary" />
          <strong class="min-w-0 flex-1 truncate text-[11px] text-ink">
            {{ group.pluginName }}
          </strong>
          <span class="text-[10px] text-subtle">{{ group.methods.length }}</span>
        </div>
        <button
          v-for="method in group.methods"
          :key="method.nodeType"
          type="button"
          class="flex w-full items-center gap-2 border-0 bg-transparent px-2 py-2 text-left hover:bg-[var(--surface-2)] disabled:cursor-not-allowed disabled:opacity-55"
          :disabled="disabled || isSelected(method) || !selectable(method)"
          @click="addMethod(method)"
        >
          <span class="min-w-0 flex-1">
            <strong class="block truncate text-[11px] text-ink">{{ method.name }}</strong>
            <small class="mt-0.5 line-clamp-2 block text-[10px] leading-[1.45] text-subtle">
              {{ method.description || '调用该插件方法。' }}
            </small>
          </span>
          <span
            v-if="isSelected(method)"
            class="inline-flex shrink-0 items-center gap-0.5 text-[10px] text-success"
          >
            <Check :size="11" />
            已添加
          </span>
          <span
            v-else-if="selectable(method)"
            class="inline-flex shrink-0 items-center gap-0.5 text-[10px] text-primary"
          >
            <Plus :size="11" />
            添加
          </span>
          <span v-else class="shrink-0 text-[10px] text-subtle">不可用</span>
        </button>
      </div>
    </div>

    <div v-if="modelValue.length" class="mt-3 space-y-2">
      <div
        v-for="(selected, index) in modelValue"
        :key="`${selected.entryId}:${selected.methodId}`"
        class="rounded-[6px] border border-line bg-[var(--surface-2)] p-2"
      >
        <div class="flex items-start gap-2">
          <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] bg-primary-soft text-primary">
            <Wrench :size="11" />
          </span>
          <div class="min-w-0 flex-1">
            <strong class="block truncate text-[11px] text-ink">
              {{ selectedLabel(selected) }}
            </strong>
            <span
              v-if="!selectedMethod(selected)"
              class="mt-0.5 block text-[10px] text-warning"
            >
              插件当前不可用，配置已保留
            </span>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            class="!h-6 !w-6 text-subtle hover:text-danger"
            title="移除方法"
            :disabled="disabled"
            @click="removeMethod(index)"
          >
            <X :size="12" />
          </Button>
        </div>

        <div v-if="parametersFor(selected).length" class="mt-2 space-y-1.5">
          <div
            v-for="parameter in parametersFor(selected)"
            :key="parameter.name"
            class="grid grid-cols-[minmax(0,1fr)_78px] items-center gap-1.5"
          >
            <div class="flex min-w-0 items-center gap-1.5">
              <code class="truncate text-[10px] text-muted">{{ parameter.name }}</code>
              <span v-if="parameter.required" class="text-[10px] text-danger">*</span>
            </div>
            <label class="flex items-center justify-end gap-1 text-[10px] text-subtle">
              <Checkbox
                :model-value="isHidden(selected, parameter.name)"
                :disabled="disabled"
                @update:model-value="toggleHidden(index, parameter.name, Boolean($event))"
              />
              隐藏
            </label>
            <Input
              class="col-span-2 h-7 px-2 font-mono text-[10px]"
              :model-value="defaultValue(selected, parameter.name)"
              :placeholder="parameter.example ? `默认值，例如 ${parameter.example}` : '默认值（可选）'"
              :disabled="disabled"
              @update:model-value="setDefault(index, parameter.name, parameter.type, $event)"
            />
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Button, Checkbox, Input } from '@ai-reflow/ui'
import {
  Check,
  LoaderCircle,
  Plug,
  Plus,
  Search,
  Wrench,
  X,
} from 'lucide-vue-next'
import { notifyError } from '@/shared/toast'
import {
  listPluginMethodsCompat,
  type AgentPluginMethodConfig,
  type PluginMethodDescriptorDto,
} from '@/services/reflowApi'
import { pluginMethodAddability } from '@/pages/plugins/utils'

const props = defineProps<{
  modelValue: AgentPluginMethodConfig[]
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: AgentPluginMethodConfig[]]
}>()

const availableMethods = ref<PluginMethodDescriptorDto[]>([])
const loading = ref(false)
const search = ref('')

const filteredGroups = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  const groups = new Map<string, {
    entryId: string
    pluginName: string
    methods: PluginMethodDescriptorDto[]
  }>()
  for (const method of availableMethods.value) {
    if (
      keyword
      && ![
        method.pluginName,
        method.name,
        method.description,
        method.methodId,
      ].join(' ').toLowerCase().includes(keyword)
    ) {
      continue
    }
    let group = groups.get(method.pluginEntryId)
    if (!group) {
      group = {
        entryId: method.pluginEntryId,
        pluginName: method.pluginName,
        methods: [],
      }
      groups.set(method.pluginEntryId, group)
    }
    group.methods.push(method)
  }
  return [...groups.values()]
})

onMounted(loadMethods)

async function loadMethods() {
  loading.value = true
  try {
    availableMethods.value = await listPluginMethodsCompat()
  } catch (cause) {
    notifyError({
      title: '插件方法加载失败',
      description:
      cause instanceof Error && cause.message
        ? cause.message
        : '插件方法加载失败。',
    })
  } finally {
    loading.value = false
  }
}

function isSelected(method: PluginMethodDescriptorDto) {
  return props.modelValue.some(
    (item) =>
      item.entryId === method.pluginEntryId
      && item.methodId === method.methodId,
  )
}

function addMethod(method: PluginMethodDescriptorDto) {
  if (props.disabled || isSelected(method) || !selectable(method)) return
  emit('update:modelValue', [
    ...props.modelValue,
    {
      entryId: method.pluginEntryId,
      methodId: method.methodId,
      description: method.description,
      inputSchema: structuredClone(method.inputSchema),
      defaultArguments: {},
      hiddenArguments: [],
    },
  ])
}

function selectable(method: PluginMethodDescriptorDto) {
  return pluginMethodAddability(method, true) === 'add'
}

function removeMethod(index: number) {
  if (props.disabled) return
  emit(
    'update:modelValue',
    props.modelValue.filter((_, itemIndex) => itemIndex !== index),
  )
}

function selectedMethod(selected: AgentPluginMethodConfig) {
  return availableMethods.value.find(
    (method) =>
      method.pluginEntryId === selected.entryId
      && method.methodId === selected.methodId,
  )
}

function selectedLabel(selected: AgentPluginMethodConfig) {
  const method = selectedMethod(selected)
  return method
    ? `${method.pluginName} · ${method.name}`
    : `${selected.entryId} · ${selected.methodId}`
}

function parametersFor(selected: AgentPluginMethodConfig) {
  const schema = selectedMethod(selected)?.inputSchema
    ?? selected.inputSchema
    ?? {}
  const properties = asRecord(schema.properties)
  const required = new Set(
    Array.isArray(schema.required)
      ? schema.required.filter(
          (item): item is string => typeof item === 'string',
        )
      : [],
  )
  return Object.entries(properties).map(([name, raw]) => {
    const property = asRecord(raw)
    return {
      name,
      type: String(property.type ?? 'string'),
      required: required.has(name),
      example:
        property['x-example'] !== undefined
          ? String(property['x-example'])
          : property.example !== undefined
            ? String(property.example)
            : undefined,
    }
  })
}

function isHidden(selected: AgentPluginMethodConfig, name: string) {
  return selected.hiddenArguments?.includes(name) ?? false
}

function defaultValue(selected: AgentPluginMethodConfig, name: string) {
  const value = selected.defaultArguments?.[name]
  return value === undefined ? '' : String(value)
}

function toggleHidden(index: number, name: string, hidden: boolean) {
  const selected = props.modelValue[index]
  if (!selected) return
  const values = new Set(selected.hiddenArguments ?? [])
  if (hidden) values.add(name)
  else values.delete(name)
  updateSelected(index, { hiddenArguments: [...values] })
}

function setDefault(
  index: number,
  name: string,
  type: string,
  value: string | number,
) {
  const selected = props.modelValue[index]
  if (!selected) return
  const next = { ...(selected.defaultArguments ?? {}) }
  if (String(value).trim()) next[name] = parseValue(String(value), type)
  else delete next[name]
  updateSelected(index, { defaultArguments: next })
}

function updateSelected(
  index: number,
  patch: Partial<AgentPluginMethodConfig>,
) {
  emit(
    'update:modelValue',
    props.modelValue.map((item, itemIndex) =>
      itemIndex === index ? { ...item, ...patch } : item,
    ),
  )
}

function parseValue(value: string, type: string) {
  if (type === 'number' || type === 'integer') {
    const number = Number(value)
    return Number.isFinite(number) ? number : value
  }
  if (type === 'boolean') return value === 'true'
  if (type === 'object' || type === 'array') {
    try {
      return JSON.parse(value) as unknown
    } catch {
      return value
    }
  }
  return value
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}
</script>
