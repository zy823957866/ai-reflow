<template>
  <div class="variable-options flex min-w-0 flex-col">
    <div class="border-b border-line p-6px">
      <div class="flex h-30px items-center gap-5px border border-line rounded-6px bg-surface-2 px-7px">
        <Search :size="12" class="shrink-0 text-subtle" />
        <Input
          v-model="search"
          class="variable-search-input h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] shadow-none"
          placeholder="搜索变量"
          :disabled="disabled"
          @keydown.esc.stop="search = ''"
        />
      </div>
    </div>

    <div v-if="visibleGroups.length" class="variable-cascade">
      <div class="variable-cascade-column">
        <Button
          v-for="group in visibleGroups"
          :key="group.id"
          type="button"
          variant="unstyled"
          class="variable-cascade-option"
          :class="{ 'variable-cascade-option--active': activeGroup?.id === group.id }"
          :disabled="disabled"
          @click="activeGroupId = group.id"
        >
          <span class="min-w-0 flex-1 truncate">{{ group.label }}</span>
          <span class="shrink-0 text-[10px] text-subtle">
            {{ group.options.length }}
          </span>
          <ChevronRight :size="12" class="shrink-0 text-subtle" />
        </Button>
      </div>

      <div v-if="activeGroup" class="variable-cascade-column">
        <p class="variable-cascade-title">{{ activeGroup.label }}</p>
        <Button
          v-for="option in activeGroup.options"
          :key="option.path"
          type="button"
          variant="unstyled"
          class="variable-cascade-option"
          :class="{ 'variable-cascade-option--selected': isSelected(option.path) }"
          :disabled="disabled"
          :title="option.description"
          @click="$emit('select', option.path)"
        >
          <span class="min-w-0 flex-1 truncate font-500">{{ option.label }}</span>
          <span class="shrink-0 text-[11px] text-subtle">{{ option.type }}</span>
          <Check
            v-if="isSelected(option.path)"
            :size="13"
            class="shrink-0 text-primary"
          />
        </Button>
      </div>
    </div>
    <div
      v-else
      class="flex h-48px items-center justify-center text-[12px] text-subtle"
    >
      没有匹配变量
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  Check,
  ChevronRight,
  Search,
} from 'lucide-vue-next'
import { Button, Input } from '@ai-reflow/ui'
import {
  extractVariablePath,
  type VariableGroup,
} from './types'

const props = withDefaults(defineProps<{
  groups: VariableGroup[]
  selectedPath?: string
  disabled?: boolean
}>(), {
  selectedPath: '',
  disabled: false,
})

defineEmits<{
  select: [path: string]
}>()

const search = ref('')
const activeGroupId = ref('')
const normalizedSelectedPath = computed(
  () => extractVariablePath(props.selectedPath) ?? props.selectedPath,
)

const visibleGroups = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  if (!keyword) return props.groups
  return props.groups.flatMap((group) => {
    const options = group.options.filter((option) =>
      `${group.label} ${option.label} ${option.path} ${option.description ?? ''}`
        .toLowerCase()
        .includes(keyword),
    )
    return options.length ? [{ ...group, options }] : []
  })
})

const activeGroup = computed(() =>
  visibleGroups.value.find((group) => group.id === activeGroupId.value)
  ?? visibleGroups.value[0],
)

watch(
  () => [props.groups, props.selectedPath] as const,
  ([groups, selectedPath]) => {
    const selected = extractVariablePath(selectedPath) ?? selectedPath
    const selectedGroup = groups.find((group) =>
      group.options.some((option) => option.path === selected),
    )
    if (selectedGroup) {
      activeGroupId.value = selectedGroup.id
      return
    }
    if (!groups.some((group) => group.id === activeGroupId.value)) {
      activeGroupId.value = groups[0]?.id ?? ''
    }
  },
  { immediate: true },
)

watch(
  visibleGroups,
  (groups) => {
    if (groups.some((group) => group.id === activeGroupId.value)) return
    activeGroupId.value = groups[0]?.id ?? ''
  },
)

/**
 * 判断变量是否当前已选中。
 * @param path 变量路径。
 * @returns 是否选中。
 */
function isSelected(path: string) {
  return path === normalizedSelectedPath.value
}

</script>

<style scoped>
.variable-search-input:focus {
  outline: none;
}

.variable-cascade {
  display: grid;
  max-height: 280px;
  grid-template-columns: 112px minmax(0, 1fr);
  overflow: hidden;
}

.variable-cascade-column {
  min-width: 0;
  overflow-y: auto;
  padding: 4px;
  scrollbar-width: thin;
}

.variable-cascade-column + .variable-cascade-column {
  border-left: 1px solid var(--border);
}

.variable-cascade-option {
  display: flex;
  width: 100%;
  height: 30px;
  align-items: center;
  gap: 4px;
  padding: 0 7px;
  border-radius: 5px;
  color: var(--ink-2);
  font-size: 12px;
  text-align: left;
}

.variable-cascade-option:hover:not(:disabled) {
  background: var(--surface-2);
}

.variable-cascade-option--active {
  background: var(--surface-3);
  color: var(--ink);
  font-weight: 600;
}

.variable-cascade-option--selected {
  background: var(--primary-soft);
  color: var(--primary);
}

.variable-cascade-title {
  margin: 3px 6px 5px;
  color: var(--ink-3);
  font-size: 11px;
  font-weight: 600;
}
</style>
