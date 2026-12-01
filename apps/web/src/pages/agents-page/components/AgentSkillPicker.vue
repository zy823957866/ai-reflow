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
      v-if="!skillInstalls.length"
      class="flex h-9 items-center justify-center rounded-[6px] border border-dashed border-border-strong text-[12px] text-subtle"
    >
      暂无已安装技能
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Sparkles } from 'lucide-vue-next'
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
  options: props.skillInstalls.map((skill) => ({
    id: skill.installId,
    title: skill.name,
    description:
      skill.description ||
      `${skill.type} · v${skill.version}`,
    disabled:
      !props.modelValue.includes(skill.installId)
      && props.modelValue.length >= props.max,
    unavailableReason:
      !props.modelValue.includes(skill.installId)
      && props.modelValue.length >= props.max
        ? `最多选择 ${props.max} 个技能`
        : undefined,
  })),
}])

const selectedItems = computed(() =>
  props.modelValue.flatMap((installId) => {
    const skill = props.skillInstalls.find(
      (item) => item.installId === installId,
    )
    return skill
      ? [{
          id: skill.installId,
          title: skill.name,
          description:
            skill.description ||
            `${skill.type} · v${skill.version}`,
        }]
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
