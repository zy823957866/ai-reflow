<template>
  <div v-if="items.length" class="overflow-hidden rounded-[7px] border border-line">
    <div
      v-for="(item, index) in items"
      :key="item.id"
      class="border-b border-line bg-surface last:border-b-0"
    >
      <div class="flex min-w-0 items-center gap-2 px-2.5 py-2">
        <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
        <div class="min-w-0 flex-1">
          <strong
            class="block truncate text-[12px] font-500 text-ink"
            :title="item.title"
          >
            {{ item.title }}
          </strong>
          <span
            v-if="item.description"
            class="mt-0.5 block truncate text-[12px] text-subtle"
            :title="item.description"
          >
            {{ item.description }}
          </span>
        </div>
        <slot name="actions" :item="item" :index="index" />
        <Button
          variant="ghost"
          size="icon-sm"
          class="!h-6 !w-6 shrink-0 text-subtle hover:text-danger"
          title="移除"
          :disabled="disabled"
          @click="$emit('remove', item.id)"
        >
          <X :size="12" />
        </Button>
      </div>
      <slot name="details" :item="item" :index="index" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { Button } from '@ai-reflow/ui'
import { X } from 'lucide-vue-next'
import type { SelectedResourceItem } from '../utils'

defineProps<{
  items: SelectedResourceItem[]
  disabled?: boolean
}>()

defineEmits<{
  remove: [id: string]
}>()
</script>
