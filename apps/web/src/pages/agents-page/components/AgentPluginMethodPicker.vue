<template>
  <section class="border-b border-line px-3.5 py-3">
    <div class="mb-2.5 flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-1.5">
        <Wrench :size="13" class="shrink-0 text-subtle" />
        <strong class="text-[12px] font-600 text-ink">插件方法</strong>
        <LoaderCircle
          v-if="loading"
          :size="12"
          class="shrink-0 animate-spin text-subtle"
        />
      </div>
      <span class="shrink-0 text-[12px] text-subtle">
        已添加 {{ modelValue.length }} 个
      </span>
    </div>

    <MultiSelectDropdown
      :model-value="selectedIds"
      :groups="groups"
      :disabled="disabled || loading || !availableMethods.length"
      :placeholder="loading ? '正在读取可用方法' : '选择插件方法'"
      @update:model-value="updateSelectedIds"
    />

    <div
      v-if="!loading && !availableMethods.length"
      class="mt-2 flex h-9 items-center justify-center rounded-[6px] border border-dashed border-line text-[12px] text-subtle"
    >
      尚未安装可调用的插件方法
    </div>

    <SelectedResourceList
      class="mt-2"
      :items="selectedItems"
      :disabled="disabled"
      @remove="removeMethod"
    >
      <template #actions="{ item }">
        <Button
          v-if="parametersFor(item.id).length"
          variant="ghost"
          size="xs"
          class="!h-6 shrink-0 gap-1 px-1.5 text-[12px] text-subtle"
          :title="isExpanded(item.id) ? '收起参数' : '展开参数'"
          @click="toggleExpanded(item.id)"
        >
          <SlidersHorizontal :size="11" />
          参数
          <ChevronDown
            :size="11"
            class="transition-transform"
            :class="isExpanded(item.id) ? 'rotate-180' : ''"
          />
        </Button>
      </template>

      <template #details="{ item }">
        <div
          v-if="isExpanded(item.id)"
          class="border-t border-line bg-[var(--surface-2)] px-2.5 py-2"
        >
          <div
            v-for="parameter in parametersFor(item.id)"
            :key="parameter.name"
            class="mb-2 grid grid-cols-[minmax(0,1fr)_72px] items-center gap-1.5 last:mb-0"
          >
            <div class="flex min-w-0 items-center gap-1">
              <code class="truncate text-[12px] text-muted">{{ parameter.name }}</code>
              <span v-if="parameter.required" class="text-[12px] text-danger">*</span>
            </div>
            <label class="flex items-center justify-end gap-1 text-[12px] text-subtle">
              <Checkbox
                :model-value="isHidden(item.id, parameter.name)"
                :disabled="disabled"
                @update:model-value="toggleHidden(item.id, parameter.name, Boolean($event))"
              />
              隐藏
            </label>
            <Input
              class="col-span-2 h-7 px-2 font-mono text-[12px]"
              :model-value="defaultValue(item.id, parameter.name)"
              :placeholder="parameter.example ? `默认值，例如 ${parameter.example}` : '默认值（可选）'"
              :disabled="disabled"
              @update:model-value="setDefault(item.id, parameter.name, parameter.type, $event)"
            />
          </div>
        </div>
      </template>
    </SelectedResourceList>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Button, Checkbox, Input } from '@ai-reflow/ui'
import {
  ChevronDown,
  LoaderCircle,
  SlidersHorizontal,
  Wrench,
} from 'lucide-vue-next'
import { notifyError } from '@/shared/toast'
import { clonePlain } from '@/shared/clone'
import { listPluginMethodsCompat } from '../api'
import type {
  AgentPluginMethodConfig,
  PluginMethodDescriptorDto,
} from '../api'
import { pluginMethodAddability } from '@/pages/plugins/utils'
import type { MultiSelectGroup, SelectedResourceItem } from '../utils'
import MultiSelectDropdown from './MultiSelectDropdown.vue'
import SelectedResourceList from './SelectedResourceList.vue'

const props = withDefaults(defineProps<{
  modelValue: AgentPluginMethodConfig[]
  disabled?: boolean
}>(), {
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: AgentPluginMethodConfig[]]
}>()

const availableMethods = ref<PluginMethodDescriptorDto[]>([])
const loading = ref(false)
const expanded = ref<string[]>([])

const selectedIds = computed(() =>
  props.modelValue.map(methodKey),
)

const groups = computed<MultiSelectGroup[]>(() => {
  const result = new Map<string, MultiSelectGroup>()
  for (const method of availableMethods.value) {
    let group = result.get(method.pluginEntryId)
    if (!group) {
      group = {
        id: method.pluginEntryId,
        label: method.pluginName,
        options: [],
      }
      result.set(method.pluginEntryId, group)
    }
    const available = selectable(method)
    group.options.push({
      id: methodKey(method),
      title: method.name,
      description: method.description || '调用该插件方法。',
      disabled: !available && !selectedIds.value.includes(methodKey(method)),
      unavailableReason: available ? undefined : '当前方法不可用',
    })
  }
  return [...result.values()]
})

const selectedItems = computed<SelectedResourceItem[]>(() =>
  props.modelValue.map((selected) => {
    const method = selectedMethod(selected)
    return {
      id: methodKey(selected),
      title: method
        ? `${method.pluginName} · ${method.name}`
        : `${selected.entryId} · ${selected.methodId}`,
      description: method
        ? method.description || '调用该插件方法。'
        : '插件当前不可用，配置已保留',
    }
  }),
)

onMounted(loadMethods)

/**
 * 加载当前用户可添加的插件方法。
 */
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

/**
 * 生成插件方法唯一标识。
 *
 * @param method 或已选配置。
 * @returns 稳定键。
 */
function methodKey(
  method: Pick<PluginMethodDescriptorDto, 'pluginEntryId' | 'methodId'>
    | Pick<AgentPluginMethodConfig, 'entryId' | 'methodId'>,
) {
  if ('pluginEntryId' in method) {
    return `${method.pluginEntryId}::${method.methodId}`
  }
  return `${method.entryId}::${method.methodId}`
}

/**
 * 判断插件方法是否可新增。
 *
 * @param method 插件方法。
 * @returns 是否可添加。
 */
function selectable(method: PluginMethodDescriptorDto) {
  return pluginMethodAddability(method, true) === 'add'
}

/**
 * 按下拉框变更同步插件方法配置。
 *
 * @param ids 新选择键。
 */
function updateSelectedIds(ids: string[]) {
  const existing = new Map(
    props.modelValue.map((item) => [methodKey(item), item]),
  )
  const next = ids.flatMap((id) => {
    const previous = existing.get(id)
    if (previous) return [previous]
    const method = availableMethods.value.find(
      (item) => methodKey(item) === id,
    )
    return method ? [createConfig(method)] : []
  })
  expanded.value = expanded.value.filter((id) => ids.includes(id))
  emit('update:modelValue', next)
}

/**
 * 从插件方法描述创建 Agent 配置。
 *
 * @param method 插件方法。
 * @returns 配置项。
 */
function createConfig(
  method: PluginMethodDescriptorDto,
): AgentPluginMethodConfig {
  return {
    entryId: method.pluginEntryId,
    methodId: method.methodId,
    description: method.description,
    inputSchema: clonePlain(method.inputSchema),
    defaultArguments: {},
    hiddenArguments: [],
  }
}

/**
 * 移除指定插件方法。
 *
 * @param id 方法唯一键。
 */
function removeMethod(id: string) {
  emit(
    'update:modelValue',
    props.modelValue.filter((item) => methodKey(item) !== id),
  )
  expanded.value = expanded.value.filter((item) => item !== id)
}

/**
 * 查询已选插件方法对应的当前描述。
 *
 * @param selected 已选配置。
 * @returns 插件方法或 undefined。
 */
function selectedMethod(selected: AgentPluginMethodConfig) {
  return availableMethods.value.find(
    (method) => methodKey(method) === methodKey(selected),
  )
}

/**
 * 读取已选方法的参数定义。
 *
 * @param id 方法唯一键。
 * @returns 参数列表。
 */
function parametersFor(id: string) {
  const selected = props.modelValue.find(
    (item) => methodKey(item) === id,
  )
  if (!selected) return []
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

/**
 * 判断参数区是否展开。
 *
 * @param id 方法唯一键。
 * @returns 是否展开。
 */
function isExpanded(id: string) {
  return expanded.value.includes(id)
}

/**
 * 切换参数区展开状态。
 *
 * @param id 方法唯一键。
 */
function toggleExpanded(id: string) {
  expanded.value = isExpanded(id)
    ? expanded.value.filter((item) => item !== id)
    : [...expanded.value, id]
}

/**
 * 判断参数是否隐藏。
 *
 * @param id 方法唯一键。
 * @param name 参数名。
 * @returns 是否隐藏。
 */
function isHidden(id: string, name: string) {
  const selected = props.modelValue.find(
    (item) => methodKey(item) === id,
  )
  return selected?.hiddenArguments?.includes(name) ?? false
}

/**
 * 读取参数默认值。
 *
 * @param id 方法唯一键。
 * @param name 参数名。
 * @returns 可编辑文本。
 */
function defaultValue(id: string, name: string) {
  const selected = props.modelValue.find(
    (item) => methodKey(item) === id,
  )
  const value = selected?.defaultArguments?.[name]
  return value === undefined ? '' : String(value)
}

/**
 * 切换参数隐藏状态。
 *
 * @param id 方法唯一键。
 * @param name 参数名。
 * @param hidden 是否隐藏。
 */
function toggleHidden(id: string, name: string, hidden: boolean) {
  const values = new Set(
    props.modelValue.find((item) => methodKey(item) === id)
      ?.hiddenArguments ?? [],
  )
  if (hidden) values.add(name)
  else values.delete(name)
  updateConfig(id, { hiddenArguments: [...values] })
}

/**
 * 更新参数默认值。
 *
 * @param id 方法唯一键。
 * @param name 参数名。
 * @param type 参数类型。
 * @param value 新值。
 */
function setDefault(
  id: string,
  name: string,
  type: string,
  value: string | number,
) {
  const selected = props.modelValue.find(
    (item) => methodKey(item) === id,
  )
  const next = { ...(selected?.defaultArguments ?? {}) }
  if (String(value).trim()) next[name] = parseValue(String(value), type)
  else delete next[name]
  updateConfig(id, { defaultArguments: next })
}

/**
 * 更新单条插件方法配置。
 *
 * @param id 方法唯一键。
 * @param patch 配置补丁。
 */
function updateConfig(
  id: string,
  patch: Partial<AgentPluginMethodConfig>,
) {
  emit(
    'update:modelValue',
    props.modelValue.map((item) =>
      methodKey(item) === id ? { ...item, ...patch } : item,
    ),
  )
}

/**
 * 按参数类型解析默认值。
 *
 * @param value 输入文本。
 * @param type 参数类型。
 * @returns 解析结果。
 */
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

/**
 * 把未知值收窄为对象。
 *
 * @param value 未知值。
 * @returns 对象或空对象。
 */
function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}
</script>
