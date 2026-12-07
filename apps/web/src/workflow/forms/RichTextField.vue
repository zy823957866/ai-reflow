<template>
  <div class="overflow-hidden rounded-8px border bg-surface transition-[border-color]" :class="focused ? 'border-[#9e95fb] shadow-[0_0_0_3px_rgba(91,77,240,0.1)]' : 'border-line'">
    <div v-if="toolbar" class="flex h-8 items-center gap-0.5 border-b border-line bg-surface-2 px-1.5">
      <Popover v-model:open="variableOpen">
        <PopoverTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            class="h-[23px] px-[7px] text-muted"
            title="插入变量"
            :disabled="disabled"
            @pointerdown="rememberSelection"
          >
            <Braces :size="13" />
            <span>变量</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent class="w-[320px] max-w-[calc(100vw-24px)] p-0" align="start">
          <VariableOptionsList
            :groups="groups"
            :disabled="disabled"
            @select="insertVariable"
          />
        </PopoverContent>
      </Popover>
      <Button type="button" variant="ghost" size="xs" class="h-[23px] px-[7px] text-muted" title="清除格式" @click="clear">清除格式</Button>
      <span v-if="disabled" class="ml-auto inline-flex h-[23px] items-center px-[7px] text-[12px] text-subtle">只读</span>
    </div>
    <div
      ref="editor"
      class="rich-editor min-h-[88px] whitespace-pre-wrap p-2.5 text-[12px] leading-[1.65] text-ink outline-none"
      :class="{ 'rich-editor--scrollable': maxHeight !== undefined }"
      :style="editorStyle"
      :contenteditable="disabled ? 'false' : 'true'"
      :data-placeholder="placeholder || '输入内容或插入变量'"
      :aria-disabled="disabled"
      @focus="focused = true"
      @blur="onBlur"
      @input="onInput"
      @keyup="rememberSelection"
      @mouseup="rememberSelection"
      @paste="onPaste"
    />
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  ref,
  watch,
} from 'vue'
import { Braces } from 'lucide-vue-next'
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@ai-reflow/ui'
import VariableOptionsList from '@/components/variables/VariableOptionsList.vue'
import {
  toVariableExpression,
  type VariableGroup,
} from '@/components/variables/types'

const props = withDefaults(
  defineProps<{
    modelValue?: unknown
    placeholder?: string
    disabled?: boolean
    toolbar?: boolean
    maxHeight?: string | number
    groups?: VariableGroup[]
  }>(),
  {
    modelValue: () => '',
    placeholder: '',
    disabled: false,
    toolbar: true,
    groups: () => [],
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  blur: []
}>()

const editor = ref<HTMLElement>()
const focused = ref(false)
const variableOpen = ref(false)
const savedRange = ref<Range>()
const editorStyle = computed(() => {
  if (props.maxHeight === undefined) return undefined
  return {
    maxHeight: typeof props.maxHeight === 'number'
      ? `${props.maxHeight}px`
      : props.maxHeight,
  }
})

/**
 * 从字符串或文本对象中提取可编辑文本。
 * @param value 编辑器原始值。
 * @returns 纯文本内容。
 */
function textValue(value: unknown) {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object' && 'text' in value) return String((value as { text: unknown }).text)
  return ''
}

/**
 * 将模型值渲染到 contenteditable 区域。
 * @param value 待渲染值。
 */
function render(value = props.modelValue) {
  if (!editor.value) return
  editor.value.textContent = textValue(value)
}

/** 将编辑器内容同步到 v-model。 */
function onInput() {
  emit('update:modelValue', editor.value?.innerText ?? '')
}

/** 处理编辑器失焦并通知父组件提交。 */
function onBlur() {
  rememberSelection()
  focused.value = false
  emit('blur')
}

/**
 * 以纯文本粘贴，避免外部富文本污染节点配置。
 * @param event 粘贴事件。
 */
function onPaste(event: ClipboardEvent) {
  event.preventDefault()
  const text = event.clipboardData?.getData('text/plain') ?? ''
  document.execCommand('insertText', false, text)
}

/** 清空编辑器内容。 */
function clear() {
  if (!editor.value) return
  editor.value.textContent = ''
  savedRange.value = undefined
  emit('update:modelValue', '')
}

/**
 * 记录编辑器内最近一次光标或选区位置。
 *
 * 打开变量面板时焦点会移动到搜索框，因此必须提前克隆 Range。
 */
function rememberSelection() {
  if (!editor.value) return
  const selection = window.getSelection()
  if (!selection?.rangeCount) return
  const range = selection.getRangeAt(0)
  if (!editor.value.contains(range.commonAncestorContainer)) return
  savedRange.value = range.cloneRange()
}

/**
 * 打开变量选择面板。
 *
 * 供字段标题右侧的变量按钮调用，让两个变量入口共用同一套选择体验。
 */
function openVariablePicker() {
  if (props.disabled) return
  rememberSelection()
  variableOpen.value = true
}

/**
 * 恢复编辑器焦点和此前记录的光标位置。
 *
 * @returns 可用于插入内容的 Range。
 */
function restoreSelection() {
  if (!editor.value) return undefined
  editor.value.focus()
  const selection = window.getSelection()
  if (!selection) return undefined
  if (savedRange.value) {
    selection.removeAllRanges()
    selection.addRange(savedRange.value)
    return savedRange.value.cloneRange()
  }
  const range = document.createRange()
  range.selectNodeContents(editor.value)
  range.collapse(false)
  selection.removeAllRanges()
  selection.addRange(range)
  return range
}

/**
 * 把选中的变量插入到编辑器最近的光标位置。
 *
 * @param path 变量路径。
 */
function insertVariable(path: string) {
  if (!editor.value || props.disabled) return
  const range = restoreSelection()
  if (!range) return
  range.deleteContents()
  const token = document.createTextNode(toVariableExpression(path))
  range.insertNode(token)
  range.setStartAfter(token)
  range.collapse(true)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
  savedRange.value = range.cloneRange()
  variableOpen.value = false
  onInput()
}

watch(
  () => props.modelValue,
  (value) => {
    if (!focused.value) render(value)
  },
)

onMounted(() => nextTick(() => render()))

defineExpose({
  openVariablePicker,
})
</script>

<style scoped>
.rich-editor:empty::before {
  color: var(--ink-3);
  content: attr(data-placeholder);
  pointer-events: none;
}

.rich-editor--scrollable {
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-color: color-mix(in srgb, var(--ink-3) 48%, transparent) transparent;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
}

.rich-editor--scrollable::-webkit-scrollbar {
  width: 8px;
}

.rich-editor--scrollable::-webkit-scrollbar-thumb {
  border: 2px solid transparent;
  border-radius: 8px;
  background: color-mix(in srgb, var(--ink-3) 48%, transparent);
  background-clip: padding-box;
}
</style>
