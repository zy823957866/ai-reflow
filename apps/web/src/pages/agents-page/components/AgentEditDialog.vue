<template>
  <Dialog v-model:open="open">
    <DialogContent class="w-[min(620px,calc(100vw-28px))]">
      <DialogTitle class="m-0 text-[17px] font-700">编辑 Agent</DialogTitle>
      <DialogDescription class="mb-4 mt-1.5 text-[12px] leading-[1.6] text-subtle">
        修改后生成新的 revision，已创建的会话仍固定使用原快照。
      </DialogDescription>

      <form class="flex flex-col gap-3.5" @submit.prevent="submit">
        <div class="grid grid-cols-2 gap-3 max-[620px]:grid-cols-1">
          <div class="flex flex-col gap-1.5">
            <Label for="edit-agent-name">名称</Label>
            <Input
              id="edit-agent-name"
              v-model="name"
              placeholder="例如：售后知识助手"
              :disabled="submitting"
              autofocus
            />
          </div>
          <div class="flex flex-col gap-1.5">
            <Label>模型连接</Label>
            <Select v-model="modelConnectionId" :disabled="submitting">
              <SelectTrigger aria-label="模型连接">
                <SelectValue placeholder="选择模型连接" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem
                  v-for="model in models"
                  :key="model.id"
                  :value="model.id"
                >
                  {{ model.name }} · {{ model.model }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div class="flex flex-col gap-1.5">
          <Label for="edit-agent-description">说明</Label>
          <Textarea
            id="edit-agent-description"
            v-model="description"
            class="min-h-[62px] resize-y px-2.5 py-2 text-[12px]"
            placeholder="说明这个 Agent 的职责和适用范围。"
            :disabled="submitting"
          />
        </div>

        <div class="flex flex-col gap-1.5">
          <Label for="edit-agent-instructions">系统提示词</Label>
          <Textarea
            id="edit-agent-instructions"
            v-model="instructions"
            class="min-h-[124px] resize-y px-2.5 py-2 text-[12px] leading-[1.6]"
            placeholder="规定角色、边界和回答方式。"
            :disabled="submitting"
          />
        </div>

        <p
          v-if="errorMessage"
          class="m-0 flex items-start gap-1.5 text-[12px] leading-[1.5] text-danger"
        >
          <CircleAlert :size="13" class="mt-0.5 shrink-0" />
          <span class="min-w-0 flex-1">{{ errorMessage }}</span>
        </p>

        <div class="flex justify-end gap-2 pt-1">
          <Button
            variant="outline"
            type="button"
            :disabled="submitting"
            @click="open = false"
          >
            取消
          </Button>
          <Button type="submit" :disabled="submitting || !models.length">
            <LoaderCircle v-if="submitting" :size="13" class="animate-spin" />
            <Save v-else :size="13" />
            {{ submitting ? '保存中' : '保存修改' }}
          </Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@ai-reflow/ui'
import {
  CircleAlert,
  LoaderCircle,
  Save,
} from 'lucide-vue-next'
import { notifySuccess } from '@/shared/toast'
import {
  updateAgent,
  type AgentDto,
  type ModelConnectionDto,
} from '../api'
import { requestError } from '../utils'

const props = defineProps<{
  agent?: AgentDto
  models: ModelConnectionDto[]
}>()

const emit = defineEmits<{
  updated: [agent: AgentDto]
}>()

const open = defineModel<boolean>('open', { required: true })
const name = ref('')
const description = ref('')
const instructions = ref('')
const modelConnectionId = ref('')
const submitting = ref(false)
const errorMessage = ref('')

watch(open, (visible) => {
  if (!visible || !props.agent) return
  name.value = props.agent.name
  description.value = props.agent.description
  instructions.value = props.agent.config.instructions
  modelConnectionId.value = props.agent.config.modelConnectionId
  errorMessage.value = ''
})

watch(
  () => props.agent?.id,
  () => {
    if (!open.value || !props.agent) return
    name.value = props.agent.name
    description.value = props.agent.description
    instructions.value = props.agent.config.instructions
    modelConnectionId.value = props.agent.config.modelConnectionId
  },
)

/**
 * 校验并保存基础配置。
 */
async function submit() {
  if (!props.agent) return
  errorMessage.value = ''
  if (!name.value.trim()) {
    errorMessage.value = '名称不能为空。'
    return
  }
  if (!modelConnectionId.value) {
    errorMessage.value = '请选择模型连接。'
    return
  }
  if (!instructions.value.trim()) {
    errorMessage.value = '系统提示词不能为空。'
    return
  }

  submitting.value = true
  try {
    const updated = await updateAgent(props.agent.id, {
      name: name.value.trim(),
      description: description.value.trim(),
      config: {
        ...props.agent.config,
        instructions: instructions.value.trim(),
        modelConnectionId: modelConnectionId.value,
      },
    })
    open.value = false
    notifySuccess('Agent 已更新', updated.name)
    emit('updated', updated)
  } catch (error) {
    errorMessage.value = requestError(error, 'Agent 更新失败。')
  } finally {
    submitting.value = false
  }
}
</script>
