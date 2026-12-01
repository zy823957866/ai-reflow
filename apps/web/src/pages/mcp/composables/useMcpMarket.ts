import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue'
import { notifyError } from '@/shared/toast'
import {
  getMcpMarketEntry,
  listMcpMarket,
  listMcpServersPage,
} from '@/services/reflowApi'
import type {
  McpMarketDetailDto,
  McpMarketEntryDto,
  McpMarketFacetsDto,
  McpMarketFilters,
  McpServerDto,
} from '../types'
import {
  connectionMatchesMarketEntry,
  marketAuthLabel,
  marketSourceLabel,
  marketTransportLabel,
} from '../utils'

const emptyFacets: McpMarketFacetsDto = {
  sources: [],
  categories: [],
  auth: [],
  transports: [],
}

/**
 * MCP 市场查询、筛选和详情抽屉状态。
 */
export function useMcpMarket() {
  const entries = ref<McpMarketEntryDto[]>([])
  const connections = ref<McpServerDto[]>([])
  const loading = ref(false)
  const page = ref(1)
  const pageSize = 24
  const total = ref(0)
  const facets = ref<McpMarketFacetsDto>(emptyFacets)
  const filters = reactive<McpMarketFilters>({
    search: '',
    source: 'all',
    category: 'all',
    auth: 'all',
    transport: 'all',
    sort: 'featured',
  })
  const detailEntry = ref<McpMarketDetailDto>()
  const detailLoading = ref(false)
  let loadRequestId = 0
  let searchTimer: ReturnType<typeof setTimeout> | undefined

  const totalPages = computed(() =>
    Math.max(1, Math.ceil(total.value / pageSize)),
  )
  const sourceOptions = computed(() => [
    { value: 'all', label: '全部来源' },
    ...facets.value.sources.map((item) => ({
      value: item.value,
      label: `${marketSourceLabel(item.value)} (${item.count})`,
    })),
  ])
  const categoryOptions = computed(() => [
    { value: 'all', label: '全部分类' },
    ...facets.value.categories.map((item) => ({
      value: item.value,
      label: `${item.value} (${item.count})`,
    })),
  ])
  const authOptions = computed(() => [
    { value: 'all', label: '全部认证' },
    ...facets.value.auth.map((item) => ({
      value: item.value,
      label: `${marketAuthLabel(item.value)} (${item.count})`,
    })),
  ])
  const transportOptions = computed(() => [
    { value: 'all', label: '全部协议' },
    ...facets.value.transports.map((item) => ({
      value: item.value,
      label: `${marketTransportLabel(item.value)} (${item.count})`,
    })),
  ])

  onMounted(() => {
    void refresh()
  })

  watch(
    () => [
      filters.source,
      filters.category,
      filters.auth,
      filters.transport,
      filters.sort,
    ],
    () => {
      page.value = 1
      void refresh()
    },
  )

  watch(
    () => filters.search,
    () => {
      if (searchTimer) clearTimeout(searchTimer)
      searchTimer = setTimeout(() => {
        page.value = 1
        void refresh()
      }, 280)
    },
  )

  onBeforeUnmount(() => {
    if (searchTimer) clearTimeout(searchTimer)
  })

  /**
   * 读取市场快照与当前工作区连接状态。
   */
  async function refresh() {
    const requestId = ++loadRequestId
    loading.value = true
    try {
      const [market, connectionPage] = await Promise.all([
        listMcpMarket({
          q: filters.search.trim() || undefined,
          source: filters.source === 'all' ? undefined : filters.source,
          category: filters.category === 'all' ? undefined : filters.category,
          auth: filters.auth === 'all' ? undefined : filters.auth,
          transport:
            filters.transport === 'all' ? undefined : filters.transport,
          sort: filters.sort,
          page: page.value,
          pageSize,
        }),
        listMcpServersPage({ limit: 100 }),
      ])
      if (requestId !== loadRequestId) return
      entries.value = market.items
      total.value = market.total
      facets.value = market.facets
      connections.value = connectionPage.items
    } catch (cause) {
      if (requestId !== loadRequestId) return
      notifyError({
        title: 'MCP 市场加载失败',
        description:
          cause instanceof Error && cause.message
            ? cause.message
            : '请稍后重试。',
        retry: refresh,
      })
    } finally {
      if (requestId === loadRequestId) loading.value = false
    }
  }

  /**
   * 打开条目详情，版本历史和认证要求由服务端返回。
   */
  async function openDetail(entry: McpMarketEntryDto) {
    detailEntry.value = undefined
    detailLoading.value = true
    try {
      detailEntry.value = await getMcpMarketEntry(entry.id)
    } catch (cause) {
      notifyError({
        title: 'MCP 详情加载失败',
        description:
          cause instanceof Error && cause.message
            ? cause.message
            : '请稍后重试。',
      })
    } finally {
      detailLoading.value = false
    }
  }

  function closeDetail() {
    detailEntry.value = undefined
    detailLoading.value = false
  }

  function clearFilters() {
    filters.search = ''
    filters.source = 'all'
    filters.category = 'all'
    filters.auth = 'all'
    filters.transport = 'all'
    filters.sort = 'featured'
    page.value = 1
  }

  function goPage(nextPage: number) {
    if (nextPage < 1 || nextPage > totalPages.value) return
    page.value = nextPage
    void refresh()
  }

  /**
   * 查找市场条目对应的现有连接。
   */
  function connectionForEntry(
    entry: Pick<McpMarketEntryDto, 'id' | 'internalId'>,
  ) {
    return connections.value.find(
      (connection) =>
        connectionMatchesMarketEntry(entry, connection.marketEntryId),
    )
  }

  /**
   * 连接成功后局部更新市场卡片状态，并重新读取筛选 facets。
   */
  function markConnected(connection: McpServerDto) {
    const index = connections.value.findIndex(
      (item) => item.id === connection.id,
    )
    connections.value = index >= 0
      ? connections.value.map((item, itemIndex) =>
          itemIndex === index ? connection : item,
        )
      : [connection, ...connections.value]
  }

  return {
    entries,
    connections,
    loading,
    filters,
    page,
    total,
    totalPages,
    facets,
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
  }
}
