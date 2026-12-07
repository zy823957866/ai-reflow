<template>
  <Popover v-model:open="open">
    <PopoverTrigger as-child>
      <Button
        type="button"
        variant="unstyled"
        class="flex h-35px w-full min-w-0 items-center gap-6px border border-line rounded-6px bg-surface px-10px text-left text-[12px] text-muted transition-colors hover:border-border-strong disabled:cursor-not-allowed disabled:opacity-60"
        :disabled="disabled"
        :aria-expanded="open"
      >
        <span class="min-w-0 flex-1 truncate">{{ triggerLabel }}</span>
        <span
          v-if="modelValue.length"
          class="inline-flex h-18px shrink-0 items-center rounded-4px bg-primary-soft px-5px text-[12px] font-600 text-primary"
        >
          {{ modelValue.length }}
        </span>
        <ChevronDown
          :size="13"
          class="shrink-0 text-subtle transition-transform"
          :class="open ? 'rotate-180' : ''"
        />
      </Button>
    </PopoverTrigger>

    <PopoverContent class="w-[320px] max-w-[calc(100vw-24px)] p-0">
      <div class="border-b border-line p-6px">
        <div class="flex h-30px items-center gap-5px border border-line rounded-6px bg-surface-2 px-7px">
          <Search :size="12" class="shrink-0 text-subtle" />
          <Input
            v-model="search"
            class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] shadow-none"
            placeholder="搜索选项"
            :disabled="disabled"
            @keydown.esc.stop="search = ''"
          />
        </div>
      </div>

      <div class="max-h-260px overflow-y-auto">
        <div
          v-if="!visibleGroups.length"
          class="flex h-56px items-center justify-center text-[12px] text-subtle"
        >
          {{ emptyText }}
        </div>

        <section
          v-for="group in visibleGroups"
          :key="group.id"
          class="border-b border-line last:border-b-0"
        >
          <div class="flex h-28px items-center gap-5px bg-surface-2 px-9px">
            <strong class="min-w-0 flex-1 truncate text-[12px] font-600 text-ink">
              {{ group.label }}
            </strong>
            <Button
              v-if="selectableOptions(group).length"
              type="button"
              variant="unstyled"
              class="shrink-0 border-0 bg-transparent text-[12px] text-primary"
              @click="toggleGroup(group)"
            >
              {{ allSelected(group) ? '取消全选' : '全选' }}
            </Button>
          </div>

          <label
            v-for="option in group.options"
            :key="option.value"
            class="flex min-h-30px cursor-pointer items-center gap-7px px-9px py-4px transition-colors hover:bg-surface-2"
          >
            <Checkbox
              :model-value="modelValue.includes(option.value)"
              class="shrink-0"
              :disabled="disabled"
              @update:model-value="toggleOption(option.value, Boolean($event))"
            />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-[12px] font-500 text-ink" :title="option.label">
                {{ option.label }}
              </span>
              <span
                v-if="option.description"
                class="block truncate text-[12px] text-subtle"
                :title="option.description"
              >
                {{ option.description }}
              </span>
            </span>
          </label>
        </section>
      </div>
    </PopoverContent>
  </Popover>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronDown, Search } from 'lucide-vue-next'
import {
  Button,
  Checkbox,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@ai-reflow/ui'
import type { MultiSelectGroup } from './types'

const props = withDefaults(defineProps<{
  modelValue: string[]
  groups: MultiSelectGroup[]
  placeholder?: string
  disabled?: boolean
  emptyText?: string
}>(), {
  placeholder: '选择选项',
  disabled: false,
  emptyText: '没有可选项',
})

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
}>()

const open = ref(false)
const search = ref('')

const visibleGroups = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  if (!keyword) return props.groups
  return props.groups.flatMap((group) => {
    const options = group.options.filter((option) =>
      `${group.label} ${option.label} ${option.description ?? ''}`
        .toLowerCase()
        .includes(keyword),
    )
    return options.length ? [{ ...group, options }] : []
  })
})

const triggerLabel = computed(() => {
  if (props.modelValue.length) {
    const selected = props.groups
      .flatMap((group) => group.options)
      .filter((option) => props.modelValue.includes(option.value))
    if (selected.length === 1) return selected[0].label
    return `已选择 ${props.modelValue.length} 项`
  }
  return props.placeholder
})

/**
 * 切换单个选项。
 * @param value 选项值。
 * @param selected 是否选中。
 */
function toggleOption(value: string, selected: boolean) {
  if (props.disabled) return
  const next = new Set(props.modelValue)
  if (selected) next.add(value)
  else next.delete(value)
  emit('update:modelValue', [...next])
}

/**
 * 返回分组内可选选项。
 * @param group 多选分组。
 * @returns 可操作选项。
 */
function selectableOptions(group: MultiSelectGroup) {
  return group.options
}

/**
 * 判断分组内选项是否全部选中。
 * @param group 多选分组。
 * @returns 是否全选。
 */
function allSelected(group: MultiSelectGroup) {
  const options = selectableOptions(group)
  return options.length > 0
    && options.every((option) => props.modelValue.includes(option.value))
}

/**
 * 全选或取消选择分组内所有选项。
 * @param group 多选分组。
 */
function toggleGroup(group: MultiSelectGroup) {
  if (props.disabled) return
  const options = selectableOptions(group)
  const next = new Set(props.modelValue)
  if (allSelected(group)) {
    options.forEach((option) => next.delete(option.value))
  } else {
    options.forEach((option) => next.add(option.value))
  }
  emit('update:modelValue', [...next])
}
</script>
