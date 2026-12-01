<template>
  <PageHeaderActions>
    <Button
      variant="outline"
      :disabled="loading"
      @click="load"
    >
      <RefreshCw :size="13" :class="loading ? 'animate-spin' : ''" />
      刷新目录
    </Button>
  </PageHeaderActions>

  <main class="flex min-h-[calc(100vh-62px)] flex-col bg-canvas">
    <section class="sticky top-0 z-10 border-b border-line bg-canvas/95 px-6 pb-3 pt-5 backdrop-blur max-md:px-4">
      <nav
        class="-mx-1 flex min-w-0 items-center gap-1 overflow-x-auto px-1 pb-1"
        aria-label="技能类型"
      >
        <button
          v-for="option in skillTypeOptions"
          :key="option.value"
          type="button"
          class="flex h-8 shrink-0 items-center gap-1.5 rounded-[6px] border-0 px-3 text-[13px] transition-colors"
          :class="filters.type === option.value
            ? 'bg-[var(--surface-3)] font-650 text-ink'
            : 'bg-transparent text-muted hover:bg-[var(--surface-2)] hover:text-ink'"
          @click="setType(option.value)"
        >
          {{ option.label }}
          <span class="text-[10px] font-500 tabular-nums opacity-55">
            {{ typeCounts[option.value] }}
          </span>
        </button>
      </nav>

      <div class="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div class="control-shell flex h-9 w-[290px] max-w-full items-center gap-2 rounded-[7px] border border-line bg-surface px-2.5">
          <Search :size="14" class="shrink-0 text-subtle" />
          <Input
            v-model="filters.search"
            class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] shadow-none"
            placeholder="搜索技能、发布者或标识"
            aria-label="搜索技能、发布者或标识"
          />
          <Button
            v-if="filters.search"
            variant="ghost"
            size="icon-sm"
            type="button"
            class="!h-6 !w-6"
            title="清除搜索"
            aria-label="清除搜索"
            @click="filters.search = ''"
          >
            <X :size="12" />
          </Button>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <Select v-model="filters.visibility">
            <SelectTrigger class="h-8 w-[120px] text-[12px]" aria-label="技能来源筛选">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="option in skillVisibilityOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </SelectItem>
            </SelectContent>
          </Select>
          <Select v-model="filters.sort">
            <SelectTrigger class="h-8 w-[132px] text-[12px]" aria-label="技能排序">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="option in skillSortOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="icon-sm"
            class="!h-8 !w-8 text-subtle"
            :disabled="loading"
            title="刷新技能"
            aria-label="刷新技能"
            @click="load"
          >
            <RefreshCw :size="13" :class="loading ? 'animate-spin' : ''" />
          </Button>
        </div>
      </div>
    </section>

    <section class="min-h-0 flex-1 px-6 py-5 max-md:px-4">
      <div
        v-if="loading && !entries.length"
        class="flex min-h-[360px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
      >
        <LoaderCircle :size="22" class="animate-spin text-primary" />
        正在读取技能目录
      </div>

      <div
        v-else-if="!filteredEntries.length"
        class="surface flex min-h-[320px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
      >
        <SearchX :size="23" />
        <strong class="text-[12px] text-ink">没有匹配技能</strong>
        <span>调整搜索、类型或来源后重试。</span>
        <Button variant="outline" size="sm" class="mt-1" @click="clearFilters">
          清除筛选
        </Button>
      </div>

      <div
        v-else
        class="grid grid-cols-[repeat(auto-fill,minmax(340px,1fr))] items-stretch gap-4 max-xl:grid-cols-[repeat(auto-fill,minmax(300px,1fr))] max-sm:grid-cols-1"
      >
        <SkillMarketCard
          v-for="entry in filteredEntries"
          :key="entry.id"
          :entry="entry"
          @detail="openDetail"
        />
      </div>
    </section>
  </main>

  <SkillDetailDrawer
    :open="Boolean(detailEntry)"
    :entry="detailEntry"
    @update:open="!$event && closeDetail()"
  />
</template>

<script setup lang="ts">
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ai-reflow/ui'
import {
  LoaderCircle,
  RefreshCw,
  Search,
  SearchX,
  X,
} from 'lucide-vue-next'
import PageHeaderActions from '@/components/PageHeaderActions.vue'
import SkillDetailDrawer from './components/SkillDetailDrawer.vue'
import SkillMarketCard from './components/SkillMarketCard.vue'
import { useSkillMarket } from './composables/useSkillMarket'
import {
  skillSortOptions,
  skillTypeOptions,
  skillVisibilityOptions,
} from './utils'

const {
  entries,
  loading,
  filters,
  typeCounts,
  filteredEntries,
  detailEntry,
  load,
  setType,
  clearFilters,
  openDetail,
  closeDetail,
} = useSkillMarket()
</script>
