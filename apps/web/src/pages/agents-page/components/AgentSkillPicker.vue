<template>
  <div class="space-y-2">
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-1.5">
        <Sparkles :size="13" class="shrink-0 text-subtle" />
        <strong class="text-[12px] font-600 text-ink">技能</strong>
      </div>
      <span class="shrink-0 text-[12px] text-subtle">
        {{ modelValue.length }} / {{ max }}
      </span>
    </div>

    <MultiSelectDropdown
      :model-value="modelValue"
      :groups="groups"
      :disabled="disabled || !skillInstalls.length"
      placeholder="选择技能"
      @update:model-value="updateValue"
    />

    <SelectedResourceList
      :items="selectedItems"
      :disabled="disabled"
      @remove="removeSkill"
    />

    <div
      v-if="unavailableSelected.length"
      class="space-y-1 rounded-[6px] border border-warning/30 bg-warning-soft px-2.5 py-2 text-[11px] leading-[1.55] text-warning"
    >
      <div
        v-for="item in unavailableSelected"
        :key="item.installId"
        class="flex items-start gap-1.5"
      >
        <TriangleAlert :size="12" class="mt-0.5 shrink-0" />
        <span class="min-w-0 flex-1">
          <strong>{{ item.name }}</strong>：{{ item.reason }}
        </span>
      </div>
    </div>

    <div
      v-if="selectedLocal.length"
      class="flex items-start gap-1.5 rounded-[6px] border border-line bg-[var(--surface-2)] px-2.5 py-2 text-[11px] leading-[1.55] text-subtle"
    >
      <ShieldCheck :size="12" class="mt-0.5 shrink-0 text-primary" />
      <span class="min-w-0 flex-1">
        已选本地技能会调用已授权的本机二进制：
        <span class="font-mono text-ink">
          {{ selectedLocal.map((item) => item.name).join('、') }}
        </span>
      </span>
    </div>

    <div
      v-if="!skillInstalls.length"
      class="flex h-9 items-center justify-center rounded-[6px] border border-dashed border-border-strong text-[12px] text-subtle"
    >
      暂无已安装技能
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { ShieldCheck, Sparkles, TriangleAlert } from 'lucide-vue-next'
import { skillRuntimeAvailability } from '@/pages/skills/runtime'
import type { SkillInstallDto } from '../api'
import type { MultiSelectGroup } from '../utils'
import MultiSelectDropdown from './MultiSelectDropdown.vue'
import SelectedResourceList from './SelectedResourceList.vue'

const props = withDefaults(defineProps<{
  modelValue: string[]
  skillInstalls: SkillInstallDto[]
  disabled?: boolean
  max?: number
}>(), {
  disabled: false,
  max: 5,
})

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
}>()

const groups = computed<MultiSelectGroup[]>(() => [{
  id: 'skills',
  label: '已安装技能',
  options: props.skillInstalls.map((skill) => {
    const availability = skillRuntimeAvailability(skill)
    const selected = props.modelValue.includes(skill.installId)
    const limitReached = !selected && props.modelValue.length >= props.max
    const unavailableReason = limitReached
      ? `最多选择 ${props.max} 个技能`
      : !availability.available
        ? availability.reason
        : undefined
    return {
      id: skill.installId,
      title: skill.name,
      description:
        `${availability.label} · `
        + (skill.description || `${skill.type} · v${skill.version}`),
      disabled: !selected && (limitReached || !availability.available),
      unavailableReason,
    }
  }),
}])

const selectedItems = computed(() =>
  props.modelValue.flatMap((installId) => {
    const skill = props.skillInstalls.find(
      (item) => item.installId === installId,
    )
    if (!skill) return []
    const availability = skillRuntimeAvailability(skill)
    return skill
      ? [{
          id: skill.installId,
          title: skill.name,
          description:
            `${availability.label} · `
            + (skill.description || `${skill.type} · v${skill.version}`)
            + (availability.reason ? ` · ${availability.reason}` : ''),
        }]
      : []
  }),
)

const unavailableSelected = computed(() =>
  props.modelValue.flatMap((installId) => {
    const skill = props.skillInstalls.find(
      (item) => item.installId === installId,
    )
    if (!skill) return []
    const availability = skillRuntimeAvailability(skill)
    return availability.available
      ? []
      : [{
          installId,
          name: skill.name,
          reason: availability.reason,
        }]
  }),
)

const selectedLocal = computed(() =>
  props.modelValue.flatMap((installId) => {
    const skill = props.skillInstalls.find(
      (item) => item.installId === installId,
    )
    return skill?.runtime?.bins.length
      ? [{ name: skill.name }]
      : []
  }),
)

/**
 * 约束技能数量后更新选择。
 *
 * @param value 新选择。
 */
function updateValue(value: string[]) {
  emit('update:modelValue', value.slice(0, props.max))
}

/**
 * 移除指定技能。
 *
 * @param installId 技能安装 ID。
 */
function removeSkill(installId: string) {
  emit(
    'update:modelValue',
    props.modelValue.filter((id) => id !== installId),
  )
}
</script>
