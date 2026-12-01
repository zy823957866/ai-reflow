<template>
  <AgentWorkbenchPage v-if="agentId" :key="agentId" />
  <AgentListPage v-else />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AgentListPage from './components/AgentListPage.vue'
import AgentWorkbenchPage from './components/AgentWorkbenchPage.vue'

const route = useRoute()

const agentId = computed(() =>
  typeof route.params.id === 'string' ? route.params.id : '',
)
</script>
