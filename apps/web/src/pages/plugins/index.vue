<template>
  <PageHeaderActions>
    <div v-if="auth.isAdmin" class="flex items-center gap-2">
      <Button
        variant="outline"
        @click="openImport"
      >
        <Upload :size="13" />
        导入插件
      </Button>
      <Button
        variant="outline"
        @click="router.push('/plugins/dify')"
      >
        <CloudDownload :size="13" />
        从 Dify 导入
      </Button>
    </div>
  </PageHeaderActions>

  <main class="flex min-h-[calc(100vh-62px)] flex-col bg-canvas">
    <section class="bg-white sticky top-0 z-10 border-b border-line bg-canvas/95 px-6 pb-3 pt-5 backdrop-blur max-md:px-4">
      <nav
        class="-mx-1 flex min-w-0 items-center gap-1 overflow-x-auto px-1 pb-1"
        aria-label="插件分类"
      >
        <Button
          variant="unstyled"
          type="button"
          class="h-8 shrink-0 rounded-[6px] border-0 px-3 text-[13px] transition-colors"
          :class="filters.category === 'all'
            ? 'bg-[var(--surface-3)] font-650 text-ink'
            : 'bg-transparent text-muted hover:bg-[var(--surface-2)] hover:text-ink'"
          @click="setCategory('all')"
        >
          全部
        </Button>
        <Button
          variant="unstyled"
          v-for="categoryOption in categories"
          :key="categoryOption.value"
          type="button"
          class="h-8 shrink-0 rounded-[6px] border-0 px-3 text-[13px] transition-colors"
          :class="filters.category === categoryOption.value
            ? 'bg-[var(--surface-3)] font-650 text-ink'
            : 'bg-transparent text-muted hover:bg-[var(--surface-2)] hover:text-ink'"
          @click="setCategory(categoryOption.value)"
        >
          {{ categoryOption.label }}
        </Button>
      </nav>

      <div class="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <div class="control-shell flex h-9 w-[270px] max-w-full items-center gap-2 rounded-[7px] border border-line bg-surface px-2.5">
            <Search :size="14" class="shrink-0 text-subtle" />
            <Input
              v-model="filters.search"
              class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] shadow-none"
              placeholder="搜索插件或方法"
              aria-label="搜索插件或方法"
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
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <Select v-model="filters.status">
            <SelectTrigger class="h-8 w-[118px] text-[12px]" aria-label="启用状态筛选">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="option in pluginStatusOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </SelectItem>
            </SelectContent>
          </Select>
          <Select v-model="filters.sort">
            <SelectTrigger class="h-8 w-[132px] text-[12px]" aria-label="插件排序">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="option in pluginSortOptions"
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
            title="刷新插件"
            aria-label="刷新插件"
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
        正在读取插件目录
      </div>

      <div
        v-else-if="!filteredEntries.length"
        class="surface flex min-h-[320px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
      >
        <SearchX :size="23" />
        <strong class="text-[12px] text-ink">没有匹配插件</strong>
        <span>调整搜索、分类或启用状态后重试。</span>
        <Button variant="outline" size="sm" class="mt-1" @click="clearFilters">
          清除筛选
        </Button>
      </div>

      <div
        v-else
        class="grid grid-cols-[repeat(auto-fill,minmax(340px,1fr))] items-stretch gap-4 max-xl:grid-cols-[repeat(auto-fill,minmax(300px,1fr))] max-sm:grid-cols-1"
      >
        <PluginMarketCard
          v-for="entry in filteredEntries"
          :key="entry.id"
          :entry="entry"
          :install="findInstall(entry.id)"
          :activating="activatingIds.has(entry.id)"
          @activate="activateEntry"
          @toggle="toggleInstall"
          @detail="openDetail"
          @uninstall="openUninstall"
        />
      </div>
    </section>
  </main>

  <PluginDetailDrawer
    :open="Boolean(detailEntry)"
    :entry="detailEntry"
    :install="detailInstall"
    :audit="detailAudit"
    :loading-audit="detailLoading"
    @update:open="!$event && closeDetail()"
    @request-activate="activateEntry"
    @request-credentials="openCredential"
    @toggle="toggleInstall"
    @uninstall="openUninstall"
    @add-method="addMethod"
  />

  <PluginCredentialDialog
    :open="credentialOpen"
    :entry="credentialEntry"
    :install="credentialInstall"
    @update:open="setCredentialOpen"
    @saved="completeCredential"
  />

  <PluginWorkflowPickerDialog
    :open="workflowPickerOpen"
    :entry="pendingEntry"
    :method="pendingMethod"
    :workflows="workflows"
    :submitting="workflowPickerSubmitting"
    @update:open="setWorkflowPickerOpen"
    @confirm="addPendingMethodToWorkflow"
  />

  <PluginImportDialog
    :open="importOpen"
    :submitting="importSubmitting"
    @update:open="setImportOpen"
    @submit="importSnapshot"
  />

  <PluginUninstallDialog
    v-model:open="uninstallOpen"
    :entry="uninstallEntry"
    :install="uninstallInstall"
    @uninstalled="completeUninstall"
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
  CloudDownload,
  LoaderCircle,
  RefreshCw,
  Search,
  SearchX,
  Upload,
  X,
} from 'lucide-vue-next'
import { useRouter } from 'vue-router'
import PageHeaderActions from '@/components/PageHeaderActions.vue'
import { useAuthStore } from '@/stores'
import PluginCredentialDialog from './components/PluginCredentialDialog.vue'
import PluginDetailDrawer from './components/PluginDetailDrawer.vue'
import PluginImportDialog from './components/PluginImportDialog.vue'
import PluginMarketCard from './components/PluginMarketCard.vue'
import PluginUninstallDialog from './components/PluginUninstallDialog.vue'
import PluginWorkflowPickerDialog from './components/PluginWorkflowPickerDialog.vue'
import { usePluginMarket } from './composables/usePluginMarket'
import {
  installForEntry,
  pluginSortOptions,
  pluginStatusOptions,
} from './utils'

const {
  entries,
  installs,
  workflows,
  loading,
  filters,
  activatingIds,
  categories,
  filteredEntries,
  detailEntry,
  detailInstall,
  detailAudit,
  detailLoading,
  credentialOpen,
  credentialEntry,
  credentialInstall,
  pendingEntry,
  pendingMethod,
  workflowPickerOpen,
  workflowPickerSubmitting,
  importOpen,
  importSubmitting,
  uninstallOpen,
  uninstallEntry,
  uninstallInstall,
  load,
  setCategory,
  openImport,
  setImportOpen,
  importSnapshot,
  openDetail,
  closeDetail,
  addMethod,
  activateEntry,
  openCredential,
  setCredentialOpen,
  completeCredential,
  setWorkflowPickerOpen,
  addPendingMethodToWorkflow,
  toggleInstall,
  openUninstall,
  completeUninstall,
  clearFilters,
} = usePluginMarket()

const auth = useAuthStore()
const router = useRouter()

function findInstall(entryId: string) {
  return installForEntry(installs.value, entryId)
}
</script>
