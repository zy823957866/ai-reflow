<template>
  <ConfirmDeleteDialog
    :open="open"
    title="删除插件"
    :description="description"
    :pending="pending"
    confirm-text="确认删除"
    pending-text="删除中"
    confirm-test-id="confirm-uninstall-plugin"
    @update:open="$emit('update:open', $event)"
    @confirm="confirm"
  />
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import { notifyError } from '@/shared/toast'
import { deleteRegistryEntry } from '../api'
import type {
  PluginEntry,
  PluginInstall,
} from '../types'

const props = defineProps<{
  open: boolean
  entry?: PluginEntry
  install?: PluginInstall
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  uninstalled: []
}>()

const pending = ref(false)
const description = computed(() => {
  if (!props.entry) {
    return '删除后该插件卡片将从当前列表中移除。'
  }
  if (!props.install) {
    return `确定删除「${props.entry.name}」吗？删除后该插件卡片将从当前列表中移除。`
  }
  return `确定删除「${props.entry.name}」吗？将卸载当前接入，并影响 ${props.install.affectedWorkflows.length} 个工作流。运行历史、凭据和审计记录将保留。`
})

async function confirm() {
  if (!props.entry || pending.value) return
  pending.value = true
  try {
    await deleteRegistryEntry(props.entry.id)
    emit('uninstalled')
    emit('update:open', false)
  } catch (cause) {
    notifyError({
      title: '插件删除失败',
      description:
      cause instanceof Error && cause.message
        ? cause.message
        : '插件删除失败。',
    })
  } finally {
    pending.value = false
  }
}
</script>
