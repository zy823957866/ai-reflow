<template>
  <div class="schedule-trigger-editor flex flex-col gap-12px">
    <div class="flex flex-col gap-6px">
      <Label>时区</Label>
      <Select
        :model-value="current.timezone"
        :disabled="disabled"
        @update:model-value="update({ timezone: String($event) })"
      >
        <SelectTrigger class="h-34px px-9px text-[12px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="Asia/Shanghai">Asia/Shanghai (UTC+8)</SelectItem>
          <SelectItem value="UTC">UTC</SelectItem>
          <SelectItem value="Asia/Tokyo">Asia/Tokyo (UTC+9)</SelectItem>
          <SelectItem value="America/New_York">America/New_York</SelectItem>
          <SelectItem value="Europe/London">Europe/London</SelectItem>
        </SelectContent>
      </Select>
    </div>

    <div class="flex flex-col gap-6px">
      <Label>触发时间</Label>
      <Popover>
        <PopoverTrigger as-child>
          <Button
            type="button"
            variant="outline"
            class="h-34px w-full justify-between px-9px text-[12px]"
            :disabled="disabled"
          >
            <span class="min-w-0 flex-1 truncate text-left">{{ scheduleSummary }}</span>
            <ChevronDown :size="14" class="shrink-0 text-subtle" />
          </Button>
        </PopoverTrigger>
        <PopoverContent class="w-[380px] max-w-[calc(100vw-24px)] p-2">
          <ScheduleCascadePicker
            :model-value="current"
            :disabled="disabled"
            @update:model-value="update"
          />
        </PopoverContent>
      </Popover>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  Button,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ai-reflow/ui'
import { ChevronDown } from 'lucide-vue-next'
import ScheduleCascadePicker from './ScheduleCascadePicker.vue'
import {
  describeScheduleTrigger,
  normalizeScheduleTrigger,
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
const scheduleSummary = computed(() => describeScheduleTrigger(current.value))

function update(patch: Partial<ScheduleTriggerConfig>) {
  if (props.disabled) return
  emit('update:modelValue', normalizeScheduleTrigger({
    ...current.value,
    ...patch,
  }))
}
</script>
