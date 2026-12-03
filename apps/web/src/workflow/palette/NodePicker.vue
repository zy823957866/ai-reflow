<template>
  <Teleport to="body">
    <div class="node-picker-layer">
      <section
        ref="panelRef"
        class="node-picker"
        :style="panelStyle"
        role="dialog"
        aria-label="添加节点"
        @pointerdown.stop
      >
        <div class="picker-search">
          <Button
            v-if="activePlugin && !query"
            variant="ghost"
            size="icon-sm"
            class="picker-back"
            title="返回节点分类"
            @click="activePlugin = null"
          >
            <ArrowLeft :size="15" />
          </Button>
          <Search :size="15" class="picker-search-icon" />
          <input
            ref="searchInput"
            v-model="search"
            class="picker-search-input"
            placeholder="搜索节点、插件、工作流"
            spellcheck="false"
            @keydown.esc.prevent="$emit('close')"
            @keydown.enter.prevent="selectFirst"
          />
          <button v-if="search" type="button" class="picker-clear" @click="search = ''">
            清除
          </button>
        </div>

        <div class="picker-scroll">
          <template v-if="activePlugin && !query">
            <div class="plugin-title">
              <strong>{{ activePlugin }}</strong>
              <span>{{ pluginMethods.length }} 个方法</span>
            </div>
          </template>

          <section v-for="group in visibleGroups" :key="group.key" class="picker-group">
            <h3 v-if="!(activePlugin && !query)" class="picker-group-title">
              {{ group.label }}
              <span v-if="group.kind === 'plugin'">{{ group.items.length }}</span>
            </h3>
            <div class="picker-grid">
              <button
                v-for="item in group.items"
                :key="item.manifest.type"
                type="button"
                class="picker-item"
                draggable="true"
                :title="item.manifest.description"
                @dragstart="onDragStart($event, item.manifest.type)"
                @dragend="$emit('close')"
                @click="select(item.manifest.type)"
              >
                <span
                  class="picker-item-icon"
                  :style="{
                    color: item.manifest.color,
                    background: `color-mix(in srgb, ${item.manifest.color}, white 91%)`,
                  }"
                >
                  <NodeGlyph :name="item.manifest.icon" :size="15" />
                </span>
                <span class="picker-item-label">{{ itemLabel(item) }}</span>
              </button>
            </div>
          </section>

          <section v-if="!query && !activePlugin && pluginGroups.length" class="picker-group">
            <h3 class="picker-group-title">插件</h3>
            <div class="picker-grid">
              <button
                v-for="group in pluginGroups"
                :key="group.name"
                type="button"
                class="picker-item plugin-item"
                @click="activePlugin = group.name"
              >
                <span class="picker-item-icon plugin-icon">
                  <Wrench :size="14" />
                </span>
                <span class="picker-item-label">{{ group.name }}</span>
                <span class="picker-item-count">{{ group.items.length }}</span>
                <ChevronRight :size="13" class="picker-item-arrow" />
              </button>
            </div>
          </section>

          <div v-if="!visibleGroups.length" class="picker-empty">
            <SearchX :size="22" />
            <span>没有匹配的节点</span>
            <Button v-if="query" variant="link" size="xs" @click="search = ''">清除搜索</Button>
          </div>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  ArrowLeft,
  ChevronRight,
  Search,
  SearchX,
  Wrench,
} from 'lucide-vue-next'
import { Button } from '@ai-reflow/ui'
import NodeGlyph from '@/components/NodeGlyph.vue'
import { getNodeRegistrations, onNodeRegistryChange } from '@/shared/registry'
import type { NodeRegistration } from '@/shared/types'

interface PickerAnchor {
  clientX: number
  clientY: number
  flowX?: number
  flowY?: number
  edgeId?: string
}

const props = defineProps<{
  anchor: PickerAnchor
  initialSearch?: string
}>()

const panelRef = ref<HTMLElement>()
const searchInput = ref<HTMLInputElement>()
const search = ref(props.initialSearch ?? '')
const activePlugin = ref<string | null>(null)
const panelStyle = ref<Record<string, string>>({
  left: '-9999px',
  top: '-9999px',
})
const registrations = ref<NodeRegistration[]>(getNodeRegistrations())

const categoryOrder = ['AI', '流程', '输入输出', '数据', '知识', '集成']
const categoryLabels: Record<string, string> = {
  AI: 'AI 能力',
  流程: '业务逻辑',
  输入输出: '输入 & 输出',
  数据: '数据处理',
  知识: '知识',
  集成: '集成',
}

const cleanupRegistry = onNodeRegistryChange(() => {
  registrations.value = getNodeRegistrations()
})

const query = computed(() => search.value.trim().toLowerCase())

const builtinNodes = computed(() =>
  registrations.value.filter((item) => !item.manifest.pluginEntryId),
)

const pluginGroups = computed(() => {
  const groups = new Map<string, NodeRegistration[]>()
  registrations.value
    .filter((item) => item.manifest.pluginEntryId)
    .forEach((item) => {
      const name = item.manifest.pluginName || '插件方法'
      const items = groups.get(name) ?? []
      items.push(item)
      groups.set(name, items)
    })
  return [...groups.entries()].map(([name, items]) => ({ name, items }))
})

const pluginMethods = computed(
  () => pluginGroups.value.find((group) => group.name === activePlugin.value)?.items ?? [],
)

const visibleGroups = computed(() => {
  const groups: Array<{
    key: string
    label: string
    kind: 'builtin' | 'plugin'
    items: NodeRegistration[]
  }> = []
  if (activePlugin.value && !query.value) {
    return [
      {
        key: `plugin:${activePlugin.value}`,
        label: '方法',
        kind: 'plugin' as const,
        items: pluginMethods.value,
      },
    ]
  }
  for (const category of categoryOrder) {
    const items = builtinNodes.value.filter(
      (item) => item.manifest.category === category && matchesQuery(item),
    )
    if (!items.length) continue
    groups.push({
      key: `category:${category}`,
      label: categoryLabels[category] ?? category,
      kind: 'builtin',
      items,
    })
  }
  if (query.value) {
    for (const group of pluginGroups.value) {
      const items = group.items.filter(matchesQuery)
      if (!items.length) continue
      groups.push({
        key: `plugin:${group.name}`,
        label: `插件 · ${group.name}`,
        kind: 'plugin',
        items,
      })
    }
  }
  return groups
})

/**
 * 判断节点是否命中搜索词。
 * @param item 节点注册项。
 * @returns 是否命中。
 */
function matchesQuery(item: NodeRegistration) {
  if (!query.value) return true
  const manifest = item.manifest
  return [
    manifest.displayName,
    manifest.description,
    manifest.category,
    manifest.pluginName ?? '',
  ].some((text) => text.toLowerCase().includes(query.value))
}

/**
 * 只展示可读名称，隐藏内部 type 和插件 slug。
 * @param item 节点注册项。
 * @returns 展示名称。
 */
function itemLabel(item: NodeRegistration) {
  const name = item.manifest.displayName
  if (!item.manifest.pluginEntryId) return name
  const [pluginName, methodName] = name.split(' · ')
  return methodName || pluginName || name
}

/**
 * 选择节点并关闭浮层。
 * @param type 节点类型。
 */
function select(type: string) {
  emit('add', type)
}

const emit = defineEmits<{
  add: [type: string]
  close: []
}>()

/** 回车选择第一个匹配项。 */
function selectFirst() {
  const first = visibleGroups.value[0]?.items[0]
  if (first) select(first.manifest.type)
}

/**
 * 将节点类型写入拖拽数据。
 * @param event 拖拽事件。
 * @param type 节点类型。
 */
function onDragStart(event: DragEvent, type: string) {
  event.dataTransfer?.setData('application/reflow-node', type)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy'
}

/** 根据锚点计算浮层位置，并保证不超出视口。 */
function updatePosition() {
  const element = panelRef.value
  if (!element) return
  const gap = 9
  const margin = 12
  const width = element.offsetWidth
  const height = element.offsetHeight
  const maxLeft = window.innerWidth - width - margin
  const left = Math.min(Math.max(props.anchor.clientX, margin), Math.max(margin, maxLeft))
  const below = Math.max(0, window.innerHeight - props.anchor.clientY - gap - margin)
  const above = Math.max(0, props.anchor.clientY - gap - margin)
  let top: number
  let maxHeight: number
  if (height <= below) {
    top = props.anchor.clientY + gap
    maxHeight = height
  } else if (height <= above) {
    top = props.anchor.clientY - height - gap
    maxHeight = height
  } else if (below >= above) {
    top = props.anchor.clientY + gap
    maxHeight = below
  } else {
    maxHeight = above
    top = props.anchor.clientY - gap - Math.min(height, above)
  }
  panelStyle.value = {
    left: `${left}px`,
    top: `${Math.max(margin, top)}px`,
    maxHeight: `${Math.max(180, maxHeight)}px`,
  }
}

watch(
  () => props.anchor,
  () => nextTick(updatePosition),
  { deep: true },
)

/**
 * 在浮层打开期间优先处理 Esc，避免同时清空画布选中态。
 * @param event 键盘事件。
 */
function onWindowKeyDown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  emit('close')
}

/**
 * 点击浮层外部时关闭，同时保留画布拖放能力。
 * @param event 指针事件。
 */
function onDocumentPointerDown(event: PointerEvent) {
  if (panelRef.value?.contains(event.target as Node)) return
  emit('close')
}

onMounted(async () => {
  await nextTick()
  updatePosition()
  searchInput.value?.focus()
  window.addEventListener('resize', updatePosition)
  window.addEventListener('keydown', onWindowKeyDown, true)
  document.addEventListener('pointerdown', onDocumentPointerDown, true)
})

onUnmounted(() => {
  cleanupRegistry()
  window.removeEventListener('resize', updatePosition)
  window.removeEventListener('keydown', onWindowKeyDown, true)
  document.removeEventListener('pointerdown', onDocumentPointerDown, true)
})
</script>

<style scoped>
.node-picker-layer {
  position: fixed;
  inset: 0;
  z-index: 70;
  pointer-events: none;
}

.node-picker {
  position: fixed;
  display: flex;
  width: min(514px, calc(100vw - 24px));
  max-height: min(566px, calc(100vh - 24px));
  flex-direction: column;
  overflow: hidden;
  border: 1px solid #e4e7ec;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 16px 44px rgba(18, 20, 26, 0.16), 0 2px 6px rgba(18, 20, 26, 0.06);
  animation: picker-in 0.13s ease-out;
  pointer-events: auto;
}

@keyframes picker-in {
  from {
    opacity: 0;
    transform: translateY(-3px) scale(0.99);
  }
}

.picker-search {
  display: flex;
  height: 50px;
  flex-shrink: 0;
  align-items: center;
  gap: 7px;
  border-bottom: 1px solid #eef0f3;
  padding: 0 12px;
  color: #8b93a3;
}

.picker-back {
  margin-left: -7px;
}

.picker-search-icon {
  flex-shrink: 0;
}

.picker-search-input {
  min-width: 0;
  flex: 1;
  border: 0;
  outline: 0;
  background: transparent;
  color: #1f2329;
  font-family: inherit;
  font-size: 13px;
}

.picker-search-input::placeholder {
  color: #9aa1ae;
}

.picker-clear {
  border: 0;
  background: transparent;
  color: #8b93a3;
  cursor: pointer;
  font-size: 11px;
}

.picker-clear:hover {
  color: #5b4df0;
}

.picker-scroll {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  padding: 8px 10px 12px;
}

.picker-group {
  padding: 4px 0;
}

.picker-group-title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: 5px 6px 4px;
  color: #8b93a3;
  font-size: 11px;
  font-weight: 600;
}

.picker-group-title span {
  color: #a5abb7;
  font-weight: 500;
}

.picker-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px 6px;
}

.picker-item {
  display: flex;
  height: 38px;
  min-width: 0;
  align-items: center;
  gap: 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  padding: 0 7px;
  color: #1f2329;
  cursor: pointer;
  text-align: left;
  transition: background-color 0.12s ease;
}

.picker-item:hover {
  background: #f5f6f8;
}

.picker-item-icon {
  display: inline-flex;
  width: 26px;
  height: 26px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
}

.plugin-icon {
  background: #eaf7f1;
  color: #0e9f6e;
}

.picker-item-label {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  font-size: 12px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.picker-item-count {
  flex-shrink: 0;
  color: #9aa1ae;
  font-size: 11px;
}

.picker-item-arrow {
  flex-shrink: 0;
  color: #b3b9c4;
}

.plugin-title {
  display: flex;
  align-items: baseline;
  gap: 7px;
  padding: 7px 6px 3px;
}

.plugin-title strong {
  font-size: 12px;
  font-weight: 650;
}

.plugin-title span {
  color: #9aa1ae;
  font-size: 11px;
}

.picker-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 54px 12px;
  color: #9aa1ae;
  font-size: 12px;
}

@media (max-width: 560px) {
  .picker-grid {
    grid-template-columns: 1fr;
  }
}
</style>
