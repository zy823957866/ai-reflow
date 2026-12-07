<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '../../lib/utils'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <div class="ui-table-container">
    <table :class="cn('ui-table', props.class)">
      <slot />
    </table>
  </div>
</template>
