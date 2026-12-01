import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { notifyError, notifySuccess } from '@/shared/toast'
import {
  createPluginInstallPlan,
  getWorkflow,
  importPluginSnapshot,
  installPlugin,
  listPluginAudit,
  loadPluginMarket,
  setPluginInstallEnabled,
  syncRegistry,
  updateWorkflow,
} from '../api'
import type {
  PluginAudit,
  PluginEntry,
  PluginInstall,
  PluginImportInput,
  PluginMarketFilters,
  PluginMethod,
  PluginWorkflow,
} from '../types'
import {
  appendPluginMethodNode,
  filterPluginEntries,
  installForEntry,
  pluginCategoryOptions,
  pluginMethodAddability,
  pluginNeedsCredentials,
  sortPluginEntries,
} from '../utils'

/**
 * 插件市场状态与操作入口。
 *
 * PluginWorkflowPickerDialog 由页面挂载，本 composable 负责为它准备
 * pendingMethod、workflowPickerOpen 和写回工作流所需的数据。
 */
export function usePluginMarket() {
  const router = useRouter()
  const route = useRoute()
  const entries = ref<PluginEntry[]>([])
  const installs = ref<PluginInstall[]>([])
  const workflows = ref<PluginWorkflow[]>([])
  const methods = ref<PluginMethod[]>([])
  const syncStatus = ref<{
    source: string
    state: string
    entries: number
    versions: number
    syncedAt?: string
  }>()
  const loading = ref(false)
  const syncing = ref(false)
  const loadRequestId = ref(0)

  const filters = reactive<PluginMarketFilters>({
    search: '',
    category: 'all',
    status: 'all',
    sort: 'popular',
  })
  const activatingIds = ref<Set<string>>(new Set())

  const detailEntryId = ref('')
  const detailAudit = ref<PluginAudit[]>([])
  const detailLoading = ref(false)

  const credentialOpen = ref(false)
  const credentialEntryId = ref('')
  const uninstallOpen = ref(false)
  const uninstallEntry = ref<PluginEntry>()
  const uninstallInstall = ref<PluginInstall>()
  const pendingMethod = ref<PluginMethod>()
  const workflowPickerOpen = ref(false)
  const workflowPickerSubmitting = ref(false)
  const importOpen = ref(false)
  const importSubmitting = ref(false)
  let keepPendingOnClose = false
  let routeEntryHandled = false

  const categories = computed(() => pluginCategoryOptions(entries.value))
  const filteredEntries = computed(() =>
    sortPluginEntries(
      filterPluginEntries({
        entries: entries.value,
        installs: installs.value,
        filters,
      }),
      installs.value,
      filters.sort,
    ),
  )
  const detailEntry = computed(() =>
    entries.value.find((entry) => entry.id === detailEntryId.value),
  )
  const detailInstall = computed(() =>
    detailEntry.value
      ? installForEntry(installs.value, detailEntry.value.id)
      : undefined,
  )
  const credentialEntry = computed(() => {
    const entryId = credentialEntryId.value
      || pendingMethod.value?.pluginEntryId
      || ''
    return entryId
      ? entries.value.find((entry) => entry.id === entryId)
      : undefined
  })
  const credentialInstall = computed(() =>
    credentialEntry.value
      ? installForEntry(installs.value, credentialEntry.value.id)
      : undefined,
  )
  const pendingEntry = computed(() =>
    pendingMethod.value
      ? entries.value.find(
          (entry) => entry.id === pendingMethod.value?.pluginEntryId,
        )
      : undefined,
  )
  onMounted(load)

  async function load() {
    const requestId = ++loadRequestId.value
    loading.value = true
    try {
      const snapshot = await loadPluginMarket()
      if (requestId !== loadRequestId.value) return
      entries.value = snapshot.entries
      installs.value = snapshot.installs
      workflows.value = snapshot.workflows
      methods.value = snapshot.methods
      syncStatus.value = snapshot.syncStatus
      const routeEntryId =
        typeof route.query.entry === 'string' ? route.query.entry : ''
      if (!routeEntryHandled && routeEntryId) {
        routeEntryHandled = true
        const entry = snapshot.entries.find((item) => item.id === routeEntryId)
        if (entry) {
          const query = { ...route.query }
          delete query.entry
          void router.replace({ path: route.path, query })
          await openDetail(entry)
        }
      }
    } catch (cause) {
      if (requestId === loadRequestId.value) {
        reportError(cause, '插件市场加载失败。', '加载失败')
      }
    } finally {
      if (requestId === loadRequestId.value) loading.value = false
    }
  }

  function setCategory(category: string) {
    filters.category = category
  }

  function openImport() {
    importOpen.value = true
  }

  function setImportOpen(open: boolean) {
    importOpen.value = open
  }

  async function importSnapshot(input: PluginImportInput) {
    if (importSubmitting.value) return
    importSubmitting.value = true
    try {
      const result = await importPluginSnapshot(input.snapshot)
      await load()
      importOpen.value = false
      notifySuccess('插件已导入', result.entry.name)
      const entry = findEntry(result.entry.id) ?? result.entry
      await openDetail(entry)
    } catch (cause) {
      reportError(cause, '插件导入失败。', '导入失败')
    } finally {
      importSubmitting.value = false
    }
  }

  async function openDetail(entry: PluginEntry) {
    detailEntryId.value = entry.id
    detailAudit.value = []
    const install = installForEntry(installs.value, entry.id)
    if (!install) return
    detailLoading.value = true
    try {
      detailAudit.value = await listPluginAudit(install.installId)
    } catch (cause) {
      reportError(cause, '插件审计加载失败。', '审计加载失败')
    } finally {
      detailLoading.value = false
    }
  }

  function closeDetail() {
    detailEntryId.value = ''
    detailAudit.value = []
  }

  /**
   * 方法添加先确认插件已接入且凭据完整，再打开工作流选择器。
   *
   * @param entry 插件条目。
   * @param method 待添加方法。
   */
  function addMethod(entry: PluginEntry, method: PluginMethod) {
    pendingMethod.value = method
    const install = installForEntry(installs.value, entry.id)
    const addability = pluginMethodAddability(method, Boolean(install))
    if (addability === 'blocked') {
      pendingMethod.value = undefined
      notifyError({
        title: '方法不可用',
        description: '请先启用插件或升级到包含该方法的版本。',
      })
      return
    }
    if (addability === 'install') {
      void activateEntry(entry)
      return
    }
    if (addability === 'configure_credentials') {
      credentialEntryId.value = entry.id
      credentialOpen.value = true
      return
    }
    openWorkflowPicker()
  }

  /**
   * 将 registry 中的插件按需接入当前工作区。
   *
   * 市场卡片不再暴露安装步骤，首次启用或添加方法时在后台完成接入。
   *
   * @param entry registry 条目。
   * @returns 可用的安装记录。
   */
  async function activateEntry(entry: PluginEntry) {
    const current = installForEntry(installs.value, entry.id)
    if (current) return current
    if (activatingIds.value.has(entry.id)) return undefined
    const nextActivating = new Set(activatingIds.value)
    nextActivating.add(entry.id)
    activatingIds.value = nextActivating
    const pending = pendingMethod.value
    try {
      const plan = await createPluginInstallPlan({
        entryId: entry.id,
        action: 'install',
        version: entry.latestVersion,
      })
      if (!plan.canInstall) {
        throw new Error(plan.blockers.join('；') || '当前插件无法启用。')
      }
      const install = await installPlugin({
        planId: plan.planId,
        idempotencyKey: plan.idempotencyKey,
        highRiskConfirmed: true,
      })
      replaceInstall(install)
      await load()
      if (pending && !pendingMethod.value) pendingMethod.value = pending
      notifySuccess(
        pluginNeedsCredentials(install)
          ? '插件已接入，配置凭据后启用'
          : '插件已启用',
        entry.name,
      )
      if (pluginNeedsCredentials(install)) {
        credentialEntryId.value = entry.id
        credentialOpen.value = true
      } else if (pendingMethod.value) {
        openWorkflowPicker()
      }
      return install
    } catch (cause) {
      pendingMethod.value = undefined
      reportError(cause, '插件接入失败。', '启用失败')
      return undefined
    } finally {
      const remaining = new Set(activatingIds.value)
      remaining.delete(entry.id)
      activatingIds.value = remaining
    }
  }

  function openCredential(entry: PluginEntry) {
    const install = installForEntry(installs.value, entry.id)
    if (!install) {
      notifyError({
        title: '无法配置凭据',
        description: '请先启用插件，再配置凭据。',
      })
      return
    }
    credentialEntryId.value = entry.id
    credentialOpen.value = true
  }

  function setCredentialOpen(open: boolean) {
    credentialOpen.value = open
    if (!open) credentialEntryId.value = ''
    if (!open && !keepPendingOnClose) pendingMethod.value = undefined
    if (!open) keepPendingOnClose = false
  }

  async function completeCredential(install: PluginInstall) {
    const pending = pendingMethod.value
    if (pending) keepPendingOnClose = true
    replaceInstall(install)
    credentialOpen.value = false
    credentialEntryId.value = ''
    await load()
    if (pending && !pendingMethod.value) pendingMethod.value = pending
    const continueToWorkflow = Boolean(pendingMethod.value)
    notifySuccess('凭据已保存', `${install.name} 已启用。`)
    const entry = findEntry(install.entryId)
    if (entry) {
      try {
        await refreshEntryAudit(entry, install)
      } catch (cause) {
        reportError(cause, '插件审计加载失败。', '审计加载失败')
      }
    }
    if (continueToWorkflow) openWorkflowPicker()
  }

  function openWorkflowPicker() {
    workflowPickerOpen.value = true
  }

  function setWorkflowPickerOpen(open: boolean) {
    workflowPickerOpen.value = open
    if (!open && !workflowPickerSubmitting.value) {
      pendingMethod.value = undefined
    }
  }

  async function addPendingMethodToWorkflow(workflowId: string) {
    const method = pendingMethod.value
    if (!method || workflowPickerSubmitting.value) return
    workflowPickerSubmitting.value = true
    try {
      const draft = await getWorkflow(workflowId)
      const next = appendPluginMethodNode(draft.definition, method)
      await updateWorkflow(workflowId, {
        definition: next.definition,
        revision: draft.revision,
      })
      workflowPickerOpen.value = false
      pendingMethod.value = undefined
      await router.push(`/workflows/${workflowId}`)
    } catch (cause) {
      reportError(
        cause,
        '方法未能写入工作流。',
        '添加方法失败',
      )
    } finally {
      workflowPickerSubmitting.value = false
    }
  }

  async function toggleInstall(installId: string, enabled: boolean) {
    try {
      replaceInstall(await setPluginInstallEnabled(installId, enabled))
      await load()
      if (detailEntry.value) await refreshDetailAudit()
      notifySuccess(enabled ? '插件已启用' : '插件已禁用')
    } catch (cause) {
      reportError(cause, '插件状态更新失败。', '更新失败')
    }
  }

  function openUninstall(entry: PluginEntry, install?: PluginInstall) {
    uninstallEntry.value = entry
    uninstallInstall.value = install
    uninstallOpen.value = true
  }

  async function completeUninstall() {
    const entry = uninstallEntry.value
    const install = uninstallInstall.value
    if (!entry) return
    entries.value = entries.value.filter((item) => item.id !== entry.id)
    if (install) {
      installs.value = installs.value.filter(
        (item) => item.installId !== install.installId,
      )
    }
    await load()
    uninstallOpen.value = false
    uninstallEntry.value = undefined
    uninstallInstall.value = undefined
    if (detailEntryId.value === entry.id) closeDetail()
    notifySuccess('插件已删除', entry.name)
  }

  async function syncCatalog() {
    if (syncing.value) return
    syncing.value = true
    try {
      await syncRegistry()
      await load()
      notifySuccess('插件目录已同步')
    } catch (cause) {
      reportError(cause, 'Registry 同步失败。', '同步失败')
    } finally {
      syncing.value = false
    }
  }

  function clearFilters() {
    filters.search = ''
    filters.category = 'all'
    filters.status = 'all'
    filters.sort = 'popular'
  }

  function findEntry(entryId: string) {
    return entries.value.find((entry) => entry.id === entryId)
  }

  function replaceInstall(next: PluginInstall) {
    const index = installs.value.findIndex(
      (install) => install.installId === next.installId,
    )
    installs.value = index >= 0
      ? installs.value.map((install, itemIndex) =>
          itemIndex === index ? next : install,
        )
      : [next, ...installs.value]
  }

  async function refreshEntryAudit(
    entry: PluginEntry,
    install: PluginInstall,
  ) {
    detailEntryId.value = entry.id
    detailAudit.value = await listPluginAudit(install.installId)
  }

  async function refreshDetailAudit() {
    if (!detailInstall.value) return
    try {
      detailAudit.value = await listPluginAudit(
        detailInstall.value.installId,
      )
    } catch (cause) {
      reportError(cause, '插件审计加载失败。', '审计加载失败')
    }
  }

  return {
    entries,
    installs,
    workflows,
    methods,
    syncStatus,
    loading,
    syncing,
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
    syncCatalog,
    clearFilters,
    findEntry,
  }
}

function requestError(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback
}

function reportError(cause: unknown, fallback: string, title: string) {
  notifyError({
    title,
    description: requestError(cause, fallback),
  })
}
