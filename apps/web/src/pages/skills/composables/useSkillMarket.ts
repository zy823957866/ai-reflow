import {
  computed,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue'
import { notifyError, notifySuccess } from '@/shared/toast'
import {
  getSkillDetail,
  listSkillInstalls,
  listSkills,
  uninstallSkill,
  updateSkillInstall,
} from '../api'
import type {
  SkillDetail,
  SkillEntry,
  SkillInstall,
  SkillMarketFilters,
  SkillView,
} from '../types'
import {
  filterSkillEntries,
  skillTypeCounts,
  sortSkillEntries,
  skillSourceLabel,
} from '../utils'

/**
 * 技能市场的发现、详情与已安装状态。
 */
export function useSkillMarket() {
  const view = ref<SkillView>('discover')
  const entries = ref<SkillEntry[]>([])
  const installs = ref<SkillInstall[]>([])
  const loading = ref(false)
  const loadingInstalls = ref(false)
  const page = ref(1)
  const pageSize = 24
  const total = ref(0)
  const filters = reactive<SkillMarketFilters>({
    search: '',
    type: 'all',
    source: 'all',
  })
  const sourceFacets = ref<Array<{ value: string; count: number }>>([])
  const detailEntry = ref<SkillDetail>()
  const detailLoading = ref(false)
  let loadRequestId = 0
  let searchTimer: ReturnType<typeof setTimeout> | undefined

  const typeCounts = computed(() => skillTypeCounts(entries.value))
  const sourceOptions = computed(() => [
    { value: 'all', label: '全部来源' },
    ...sourceFacets.value.map((source) => ({
      value: source.value,
      label: skillSourceLabel(source.value),
    })),
  ])
  const visibleEntries = computed(() =>
    sortSkillEntries(
      filterSkillEntries(entries.value, filters),
      'installs',
    ),
  )
  const totalPages = computed(() =>
    Math.max(1, Math.ceil(total.value / pageSize)),
  )

  onMounted(async () => {
    await Promise.all([load(), loadInstalls()])
  })

  watch(
    () => [
      filters.type,
      filters.source,
    ],
    () => {
      page.value = 1
      void load()
    },
  )

  watch(
    () => filters.search,
    () => {
      if (searchTimer) clearTimeout(searchTimer)
      searchTimer = setTimeout(() => {
        page.value = 1
        void load()
      }, 280)
    },
  )

  /**
   * 读取技能目录，并丢弃过期的并发响应。
   */
  async function load() {
    const requestId = ++loadRequestId
    loading.value = true
    try {
      const result = await listSkills({
        q: filters.search.trim() || undefined,
        type: filters.type === 'all' ? undefined : filters.type,
        source: filters.source === 'all' ? undefined : filters.source,
        sort: 'installs',
        page: page.value,
        pageSize,
      })
      if (requestId !== loadRequestId) return
      entries.value = result.items
      total.value = result.total
      sourceFacets.value = result.facets?.sources ?? []
    } catch (cause) {
      if (requestId !== loadRequestId) return
      notifyError({
        title: '技能目录加载失败',
        description:
          cause instanceof Error && cause.message
            ? cause.message
            : '请稍后重试。',
        retry: load,
      })
    } finally {
      if (requestId === loadRequestId) loading.value = false
    }
  }

  /**
   * 读取当前用户的已安装技能。
   */
  async function loadInstalls() {
    loadingInstalls.value = true
    try {
      installs.value = await listSkillInstalls()
    } catch (cause) {
      notifyError({
        title: '已安装技能加载失败',
        description:
          cause instanceof Error && cause.message
            ? cause.message
            : '请稍后重试。',
        retry: loadInstalls,
      })
    } finally {
      loadingInstalls.value = false
    }
  }

  /**
   * 打开技能详情并读取完整版本信息。
   *
   * @param entry 目录条目。
   */
  async function openDetail(entry: SkillEntry) {
    detailEntry.value = undefined
    detailLoading.value = true
    try {
      detailEntry.value = await getSkillDetail(entry.id)
    } catch (cause) {
      notifyError({
        title: '技能详情加载失败',
        description:
          cause instanceof Error ? cause.message : '请稍后重试。',
      })
    } finally {
      detailLoading.value = false
    }
  }

  function closeDetail() {
    detailEntry.value = undefined
  }

  /**
   * 启用或停用安装。
   *
   * @param install 安装记录。
   */
  async function toggleInstall(install: SkillInstall) {
    try {
      const updated = await updateSkillInstall(
        install.installId,
        !install.enabled,
      )
      replaceInstall(updated)
      notifySuccess(updated.enabled ? '技能已启用' : '技能已停用')
    } catch (cause) {
      notifyError({
        title: '更新技能状态失败',
        description:
          cause instanceof Error ? cause.message : '请稍后重试。',
      })
    }
  }

  /**
   * 删除未被 Agent 挂载的技能安装。
   *
   * @param install 安装记录。
   * @returns 删除结果与可展示错误。
   */
  async function removeInstall(install: Pick<SkillInstall, 'installId'>) {
    try {
      await uninstallSkill(install.installId)
      installs.value = installs.value.filter(
        (item) => item.installId !== install.installId,
      )
      notifySuccess('技能已删除')
      await load()
      return { ok: true as const }
    } catch (cause) {
      return {
        ok: false as const,
        error: cause instanceof Error ? cause.message : '请先解除 Agent 挂载。',
      }
    }
  }

  /**
   * 替换安装列表中的单条记录。
   *
   * @param install 新记录。
   */
  function replaceInstall(install: SkillInstall) {
    const index = installs.value.findIndex(
      (item) => item.installId === install.installId,
    )
    if (index >= 0) installs.value.splice(index, 1, install)
    else installs.value.unshift(install)
  }

  /**
   * 安装或升级完成后刷新两个视图。
   */
  async function refreshAll() {
    await Promise.all([load(), loadInstalls()])
  }

  function setType(type: SkillMarketFilters['type']) {
    filters.type = type
  }

  function clearFilters() {
    filters.search = ''
    filters.type = 'all'
    filters.source = 'all'
  }

  function goPage(next: number) {
    page.value = Math.min(totalPages.value, Math.max(1, next))
    void load()
  }

  return {
    view,
    entries,
    installs,
    loading,
    loadingInstalls,
    filters,
    page,
    total,
    totalPages,
    typeCounts,
    sourceOptions,
    visibleEntries,
    detailEntry,
    detailLoading,
    load,
    loadInstalls,
    refreshAll,
    setType,
    clearFilters,
    openDetail,
    closeDetail,
    toggleInstall,
    removeInstall,
    replaceInstall,
    goPage,
  }
}
