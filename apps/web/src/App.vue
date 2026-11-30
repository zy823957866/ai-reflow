<template>
  <RouterView v-if="route.meta.layout === 'editor' || route.meta.layout === 'auth'" />
  <AppLayout v-else />
  <AppToaster />
</template>

<script setup lang="ts">
import { RouterView, useRoute } from 'vue-router'
import AppToaster from '@/components/AppToaster.vue'
import AppLayout from '@/components/AppLayout.vue'

const route = useRoute()
</script>
