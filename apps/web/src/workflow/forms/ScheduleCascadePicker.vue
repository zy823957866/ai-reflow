<template>
  <div
    class="schedule-cascade"
    :class="current.mode === 'daily'
      ? 'schedule-cascade--daily'
      : 'schedule-cascade--dated'"
    role="group"
    aria-label="触发时间"
  >
    <div
      class="schedule-column overflow-y-auto"
      data-schedule-column="mode"
    >
      <Button
        v-for="mode in modes"
        :key="mode.value"
        type="button"
        variant="unstyled"
        class="schedule-option"
        :class="{ 'schedule-option--active': current.mode === mode.value }"
        :aria-pressed="current.mode === mode.value"
        :disabled="disabled"
        @click="changeMode(mode.value)"
      >
        <span class="min-w-0 flex-1 truncate">{{ mode.label }}</span>
        <ChevronRight :size="12" class="shrink-0 text-subtle" />
      </Button>
    </div>

    <div
      v-if="current.mode !== 'daily'"
      class="schedule-column overflow-y-auto"
      data-schedule-column="value"
    >
      <Button
        v-for="option in secondaryOptions"
        :key="option.value"
        type="button"
        variant="unstyled"
        class="schedule-option"
        :class="{ 'schedule-option--active': secondaryValue === option.value }"
        :aria-pressed="secondaryValue === option.value"
        :disabled="disabled"
        @click="changeSecondary(option.value)"
      >
        <span class="min-w-0 flex-1 truncate">{{ option.label }}</span>
        <ChevronRight :size="12" class="shrink-0 text-subtle" />
      </Button>
    </div>

    <div
      ref="timeColumn"
      class="schedule-column overflow-y-auto"
      data-schedule-column="time"
    >
      <Button
        v-for="option in timeOptions"
        :key="option"
        type="button"
        variant="unstyled"
        class="schedule-option schedule-option--time"
        :class="{ 'schedule-option--active': current.time === option }"
        :aria-pressed="current.time === option"
        :data-schedule-time="option"
        :disabled="disabled"
        @click="update({ time: option })"
      >
        <span class="schedule-time-mark">
          <Check v-if="current.time === option" :size="14" />
        </span>
        <span>{{ option }}</span>
      </Button>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  nextTick,
  ref,
  watch,
} from 'vue'
import { Button } from '@ai-reflow/ui'
import {
  Check,
  ChevronRight,
} from 'lucide-vue-next'
import {
  normalizeScheduleTrigger,
  type ScheduleMode,
  type ScheduleTriggerConfig,
} from './startTrigger'

const props = withDefaults(defineProps<{
  modelValue?: Partial<ScheduleTriggerConfig>
  disabled?: boolean
}>(), {
  modelValue: () => ({}),
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: ScheduleTriggerConfig]
}>()

const current = computed(() => normalizeScheduleTrigger(props.modelValue))
const timeColumn = ref<HTMLElement | null>(null)

const modes: Array<{ value: ScheduleMode; label: string }> = [
  { value: 'daily', label: '每日触发' },
  { value: 'weekly', label: '每周触发' },
  { value: 'monthly', label: '每月触发' },
  { value: 'interval', label: '间隔触发' },
]

const weekdayOptions = [
  { value: '0', label: '周日' },
  { value: '1', label: '周一' },
  { value: '2', label: '周二' },
  { value: '3', label: '周三' },
  { value: '4', label: '周四' },
  { value: '5', label: '周五' },
  { value: '6', label: '周六' },
]

const monthDays = Array.from({ length: 31 }, (_, index) => {
  const value = String(index + 1)
  return { value, label: `${value} 日` }
})

const intervalDays = monthDays

const timeOptions = Array.from({ length: 48 }, (_, index) => {
  const hour = String(Math.floor(index / 2)).padStart(2, '0')
  const minute = index % 2 === 0 ? '00' : '30'
  return `${hour}:${minute}`
})

const secondaryOptions = computed(() => {
  if (current.value.mode === 'weekly') return weekdayOptions
  if (current.value.mode === 'monthly') return monthDays
  return intervalDays
})

const secondaryValue = computed(() => {
  if (current.value.mode === 'weekly') {
    return String(current.value.weekdays[0] ?? 1)
  }
  if (current.value.mode === 'monthly') {
    return String(current.value.monthDay)
  }
  return String(current.value.interval)
})

watch(
  () => current.value.time,
  async () => {
    await nextTick()
    const container = timeColumn.value
    const selected = container?.querySelector<HTMLElement>(
      `[data-schedule-time="${current.value.time}"]`,
    )
    if (!container || !selected) return
    const containerRect = container.getBoundingClientRect()
    const selectedRect = selected.getBoundingClientRect()
    container.scrollTop += selectedRect.top
      - containerRect.top
      - (container.clientHeight - selectedRect.height) / 2
  },
  { immediate: true },
)

function changeMode(mode: ScheduleMode) {
  update({
    mode,
    unit: 'day',
  })
}

function changeSecondary(value: string) {
  if (current.value.mode === 'weekly') {
    update({ weekdays: [Number(value)] })
    return
  }
  if (current.value.mode === 'monthly') {
    update({ monthDay: Number(value) })
    return
  }
  update({ interval: Number(value) })
}

function update(patch: Partial<ScheduleTriggerConfig>) {
  if (props.disabled) return
  emit('update:modelValue', normalizeScheduleTrigger({
    ...current.value,
    ...patch,
  }))
}
</script>

<style scoped>
.schedule-cascade {
  display: grid;
  height: 184px;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--surface);
}

.schedule-cascade--daily {
  grid-template-columns: 116px minmax(0, 1fr);
}

.schedule-cascade--dated {
  grid-template-columns: 102px 100px minmax(0, 1fr);
}

.schedule-column {
  min-width: 0;
  padding: 4px;
  scrollbar-color: color-mix(in srgb, var(--ink-3) 48%, transparent) transparent;
  scrollbar-width: thin;
}

.schedule-column + .schedule-column {
  border-left: 1px solid var(--border);
}

.schedule-column::-webkit-scrollbar {
  width: 6px;
}

.schedule-column::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: color-mix(in srgb, var(--ink-3) 48%, transparent);
}

.schedule-option {
  display: flex;
  width: 100%;
  height: 34px;
  align-items: center;
  gap: 5px;
  padding: 0 7px;
  border-radius: 5px;
  color: var(--ink-2);
  font-size: 12px;
  text-align: left;
}

.schedule-option:hover:not(:disabled) {
  background: var(--surface-2);
}

.schedule-option--active {
  background: var(--surface-3);
  color: var(--ink);
  font-weight: 600;
}

.schedule-option--time {
  justify-content: flex-start;
  font-family: var(--font-mono, monospace);
}

.schedule-time-mark {
  display: inline-flex;
  width: 15px;
  flex: 0 0 15px;
  align-items: center;
  justify-content: center;
  color: var(--primary);
}
</style>
