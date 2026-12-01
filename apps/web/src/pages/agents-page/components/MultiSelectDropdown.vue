<template>
  <div ref="root" class="relative min-w-0">
    <Button
      variant="unstyled"
      type="button"
      class="flex h-8 w-full min-w-0 items-center gap-2 rounded-[6px] border border-line bg-surface px-2.5 text-left text-[12px] text-muted transition-colors hover:border-border-strong disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="disabled"
      :aria-expanded="open"
      @click="open = !open"
    >
      <span class="min-w-0 flex-1 truncate">{{ placeholder }}</span>
      <span
        v-if="modelValue.length"
        class="inline-flex h-5 shrink-0 items-center rounded-[4px] bg-primary-soft px-1.5 text-[12px] font-600 text-primary"
      >
        {{ modelValue.length }}
      </span>
      <ChevronDown
        :size="13"
        class="shrink-0 text-subtle transition-transform"
        :class="open ? 'rotate-180' : ''"
      />
    </Button>

    <div
      v-if="open"
      class="absolute inset-x-0 top-[calc(100%+5px)] z-30 overflow-hidden rounded-[7px] border border-line bg-surface shadow-xl"
    >
      <div class="border-b border-line p-2">
        <div class="flex h-8 items-center gap-1.5 rounded-[6px] border border-line bg-[var(--surface-2)] px-2">
          <Search :size="12" class="shrink-0 text-subtle" />
          <Input
            v-model="search"
            class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] shadow-none"
            placeholder="搜索选项"
            :disabled="disabled"
            @keydown.esc.stop="close"
          />
        </div>
      </div>

      <div class="max-h-[260px] overflow-y-auto">
        <div
          v-if="!visibleGroups.length"
          class="flex h-16 items-center justify-center text-[12px] text-subtle"
        >
          没有匹配选项
        </div>

        <section
          v-for="group in visibleGroups"
          :key="group.id"
          class="border-b border-line last:border-b-0"
        >
          <div class="flex min-h-8 items-center gap-2 bg-[var(--surface-2)] px-2.5">
            <strong class="min-w-0 flex-1 truncate text-[12px] font-600 text-ink">
              {{ group.label }}
            </strong>
            <Button
              v-if="selectableOptions(group).length"
              variant="unstyled"
              type="button"
              class="shrink-0 border-0 bg-transparent text-[12px] text-primary"
              @click="toggleGroup(group)"
            >
              {{ allSelected(group) ? '取消全选' : '全选' }}
            </Button>
          </div>

          <label
            v-for="option in group.options"
            :key="option.id"
            class="flex cursor-pointer items-start gap-2 px-2.5 py-2 transition-colors last:border-b-0"
            :class="option.disabled
              ? 'cursor-not-allowed bg-[var(--surface-2)]/60 opacity-70'
              : 'hover:bg-[var(--surface-2)]'"
          >
            <Checkbox
              :model-value="modelValue.includes(option.id)"
              class="mt-0.5 shrink-0"
              :disabled="disabled || option.disabled"
              @update:model-value="toggleOption(option.id, Boolean($event))"
            />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-[12px] font-500 text-ink" :title="option.title">
                {{ option.title }}
              </span>
              <span
                v-if="option.description || option.unavailableReason"
                class="mt-0.5 block truncate text-[12px] text-subtle"
                :title="option.unavailableReason || option.description"
              >
                {{ option.unavailableReason || option.description }}
              </span>
            </span>
          </label>
        </section>
      </div>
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
import { Button, Checkbox, Input } from '@ai-reflow/ui'
import { ChevronDown, Search } from 'lucide-vue-next'
import type { MultiSelectGroup } from '../utils'

const props = withDefaults(defineProps<{
  modelValue: string[]
  groups: MultiSelectGroup[]
  placeholder?: string
  disabled?: boolean
}>(), {
  placeholder: '选择选项',
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
}>()

const root = ref<HTMLElement>()
const open = ref(false)
const search = ref('')

const visibleGroups = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  if (!keyword) return props.groups
  return props.groups.flatMap((group) => {
    const options = group.options.filter((option) =>
      `${group.label} ${option.title} ${option.description ?? ''}`
        .toLowerCase()
        .includes(keyword),
    )
    return options.length ? [{ ...group, options }] : []
  })
})

/**
 * 点击组件外部时关闭下拉框。
 *
 * @param event 指针事件。
 */
function handlePointerDown(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node)) open.value = false
}

/**
 * 关闭下拉框并清空搜索。
 */
function close() {
  open.value = false
  search.value = ''
}

/**
 * 切换单个选项。
 *
 * @param id 选项 ID。
 * @param selected 是否选中。
 */
function toggleOption(id: string, selected: boolean) {
  if (props.disabled) return
  const next = new Set(props.modelValue)
  if (selected) next.add(id)
  else next.delete(id)
  emit('update:modelValue', [...next])
}

/**
 * 返回分组内可选选项。
 *
 * @param group 多选分组。
 * @returns 可操作选项。
 */
function selectableOptions(group: MultiSelectGroup) {
  return group.options.filter((option) => !option.disabled)
}

/**
 * 判断分组内可选选项是否已全部选中。
 *
 * @param group 多选分组。
 * @returns 是否全选。
 */
function allSelected(group: MultiSelectGroup) {
  const options = selectableOptions(group)
  return options.length > 0
    && options.every((option) => props.modelValue.includes(option.id))
}

/**
 * 全选或取消选择分组内所有可用选项。
 *
 * @param group 多选分组。
 */
function toggleGroup(group: MultiSelectGroup) {
  if (props.disabled) return
  const options = selectableOptions(group)
  const next = new Set(props.modelValue)
  if (allSelected(group)) {
    options.forEach((option) => next.delete(option.id))
  } else {
    options.forEach((option) => next.add(option.id))
  }
  emit('update:modelValue', [...next])
}

/**
 * Escape 关闭下拉框。
 *
 * @param event 键盘事件。
 */
function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) close()
}

onMounted(() => {
  document.addEventListener('pointerdown', handlePointerDown)
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', handlePointerDown)
  document.removeEventListener('keydown', handleKeydown)
})
</script>
