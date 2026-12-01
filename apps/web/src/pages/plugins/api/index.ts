import {
  configurePluginCredentials,
  createPluginInstallPlan,
  debugPluginMethod,
  deleteRegistryEntry,
  getRegistrySyncStatus,
  getWorkflow,
  importPluginSnapshot,
  importDifyPlugin,
  installPlugin,
  listPluginAudit,
  listPluginInstalls,
  listPluginMethods,
  listPluginMethodsCompat,
  listDifyMarketPlugins,
  listRegistryEntries,
  listWorkflows,
  previewDifyPlugin,
  rollbackPlugin,
  setPluginInstallEnabled,
  syncRegistry,
  uninstallPlugin,
  updateWorkflow,
  upgradePlugin,
} from '@/services/reflowApi'

export type {
  PluginAuditDto,
  PluginCredentialDto,
  DifyCredentialPreviewDto,
  DifyImportResultDto,
  DifyMarketItemDto,
  DifyMarketPageDto,
  DifyPluginPreviewDto,
  DifyToolPreviewDto,
  PluginInstallDto,
  PluginInstallPlanDto,
  PluginKindDto,
  PluginMethodDescriptorDto,
  PluginMethodDebugDto,
  PluginPermissionDto,
  PluginImportResultDto,
  RegistryEntryDto,
  RegistryVersionDto,
} from '@/services/reflowApi'

export type {
  WorkflowCard,
  WorkflowDraft,
} from '@/shared/types'

export {
  configurePluginCredentials,
  createPluginInstallPlan,
  debugPluginMethod,
  deleteRegistryEntry,
  getRegistrySyncStatus,
  getWorkflow,
  importPluginSnapshot,
  importDifyPlugin,
  installPlugin,
  listPluginAudit,
  listPluginInstalls,
  listPluginMethods,
  listPluginMethodsCompat,
  listDifyMarketPlugins,
  listRegistryEntries,
  listWorkflows,
  previewDifyPlugin,
  rollbackPlugin,
  setPluginInstallEnabled,
  syncRegistry,
  uninstallPlugin,
  updateWorkflow,
  upgradePlugin,
}

/**
 * 读取插件市场页面需要的目录、安装、方法与工作流数据。
 *
 * @returns 一次加载完成的真实市场快照。
 */
export async function loadPluginMarket() {
  const [entries, installs, workflows, syncStatus, methods] =
    await Promise.all([
      listRegistryEntries({ limit: 100 }),
      listPluginInstalls(),
      listWorkflows(),
      getRegistrySyncStatus(),
      listPluginMethodsCompat({ enabledOnly: false }),
    ])
  return { entries, installs, workflows, syncStatus, methods }
}
