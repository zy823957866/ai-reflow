<template>
  <section class="min-w-0">
    <div class="mb-3 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 class="m-0 text-[16px] font-700 text-ink">发现 MCP Server</h2>
        <p class="mb-0 mt-1 text-[11px] text-subtle">
          浏览本地市场快照，连接时由服务端校验地址并读取工具。
        </p>
      </div>
      <div class="flex items-center gap-2">
        <span class="text-[11px] text-subtle">共 {{ total }} 个条目</span>
        <Button
          variant="outline"
          size="icon-sm"
          title="刷新 MCP 市场"
          aria-label="刷新 MCP 市场"
          :disabled="loading"
          @click="refresh"
        >
          <RefreshCw :size="13" :class="loading ? 'animate-spin' : ''" />
        </Button>
      </div>
    </div>

    <div class="sticky top-0 z-10 mb-4 border-y border-line bg-canvas/95 py-2.5 backdrop-blur">
      <div class="flex min-w-0 flex-col gap-2 xl:flex-row xl:items-center">
        <div class="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
          <Select v-model="filters.source">
            <SelectTrigger class="h-9 w-full text-[12px]" aria-label="市场来源筛选">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="option in sourceOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </SelectItem>
            </SelectContent>
          </Select>

          <Select v-model="filters.category">
            <SelectTrigger class="h-9 w-full text-[12px]" aria-label="市场分类筛选">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="option in categoryOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </SelectItem>
            </SelectContent>
          </Select>

          <Select v-model="filters.auth">
            <SelectTrigger class="h-9 w-full text-[12px]" aria-label="市场认证方式筛选">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="option in authOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </SelectItem>
            </SelectContent>
          </Select>

          <Select v-model="filters.transport">
            <SelectTrigger class="h-9 w-full text-[12px]" aria-label="市场传输协议筛选">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="option in transportOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div class="control-shell flex h-9 min-w-0 flex-1 items-center gap-2 rounded-[7px] border border-line bg-surface px-2.5 xl:ml-auto xl:max-w-[340px]">
          <Search :size="14" class="shrink-0 text-subtle" />
          <Input
            v-model="filters.search"
            class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] shadow-none"
            placeholder="搜索名称、发布方或说明"
            aria-label="搜索 MCP Server"
          />
          <Button
            v-if="filters.search"
            variant="ghost"
            size="icon-sm"
            class="!h-6 !w-6"
            title="清除搜索"
            aria-label="清除搜索"
            @click="filters.search = ''"
          >
            <X :size="12" />
          </Button>
        </div>

        <Select v-model="filters.sort">
          <SelectTrigger class="h-9 w-full text-[12px] xl:w-[132px]" aria-label="市场排序">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="featured">推荐优先</SelectItem>
            <SelectItem value="updated">最近更新</SelectItem>
            <SelectItem value="name">名称排序</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>

    <div
      v-if="loading && !entries.length"
      class="flex min-h-[360px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
    >
      <LoaderCircle :size="22" class="animate-spin text-primary" />
      正在读取 MCP 市场
    </div>

    <div
      v-else-if="!entries.length"
      class="surface flex min-h-[320px] flex-col items-center justify-center gap-2 px-6 text-center text-[12px] text-subtle"
    >
      <SearchX :size="24" />
      <strong class="text-[12px] text-ink">没有匹配的 MCP Server</strong>
      <span>调整搜索、来源、分类、认证或 transport 后重试。</span>
      <Button variant="outline" size="sm" class="mt-1" @click="clearFilters">
        清除筛选
      </Button>
    </div>

    <div
      v-else
      class="grid min-w-0 grid-cols-1 items-stretch gap-3 md:grid-cols-2 xl:grid-cols-3"
    >
      <McpMarketCard
        v-for="entry in entries"
        :key="entry.id"
        :entry="entry"
        :connection="connectionForEntry(entry.id)"
        @detail="openDetail"
      />
    </div>

    <div v-if="totalPages > 1" class="mt-5 flex items-center justify-center gap-2">
      <Button
        variant="outline"
        size="sm"
        :disabled="page <= 1 || loading"
        @click="goPage(page - 1)"
      >
        上一页
      </Button>
      <span class="text-[12px] text-subtle">{{ page }} / {{ totalPages }}</span>
      <Button
        variant="outline"
        size="sm"
        :disabled="page >= totalPages || loading"
        @click="goPage(page + 1)"
      >
        下一页
      </Button>
    </div>
  </section>

  <McpDetailDrawer
    :open="Boolean(detailEntry) || detailLoading"
    :entry="detailEntry"
    :loading="detailLoading"
    :connection="detailEntry ? connectionForEntry(detailEntry.id) : undefined"
    @update:open="!$event && closeDetail()"
    @provisioned="handleProvisioned"
    @view-connections="openConnections"
  />
</template>

<script setup lang="ts">
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ai-reflow/ui'
import {
  LoaderCircle,
  RefreshCw,
  Search,
  SearchX,
  X,
} from 'lucide-vue-next'
import type { McpServerDto } from '../types'
import { useMcpMarket } from '../composables/useMcpMarket'
import McpDetailDrawer from './McpDetailDrawer.vue'
import McpMarketCard from './McpMarketCard.vue'

const emit = defineEmits<{
  'view-connections': [connection?: McpServerDto]
}>()

const {
  entries,
  loading,
  filters,
  page,
  total,
  totalPages,
  sourceOptions,
  categoryOptions,
  authOptions,
  transportOptions,
  detailEntry,
  detailLoading,
  refresh,
  openDetail,
  closeDetail,
  clearFilters,
  goPage,
  connectionForEntry,
  markConnected,
} = useMcpMarket()

function handleProvisioned(connection: McpServerDto) {
  markConnected(connection)
}

function openConnections() {
  const connection = detailEntry.value
    ? connectionForEntry(detailEntry.value.id)
    : undefined
  closeDetail()
  emit('view-connections', connection)
}
</script>
