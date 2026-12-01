import { computed, onMounted, reactive, ref } from 'vue'
import { notifyError } from '@/shared/toast'
import { loadSkillMarket } from '../api'
import type {
  SkillEntry,
  SkillMarketFilters,
} from '../types'
import {
  filterSkillEntries,
  skillTypeCounts,
  sortSkillEntries,
} from '../utils'

/**
 * 技能目录的加载、筛选与详情状态。
 */
export function useSkillMarket() {
  const entries = ref<SkillEntry[]>([])
  const loading = ref(false)
  const filters = reactive<SkillMarketFilters>({
    search: '',
    type: 'all',
    visibility: 'all',
    sort: 'name',
  })
  const detailEntryId = ref('')
  let loadRequestId = 0

  const typeCounts = computed(() => skillTypeCounts(entries.value))
  const filteredEntries = computed(() =>
    sortSkillEntries(
      filterSkillEntries(entries.value, filters),
      filters.sort,
    ),
  )
  const detailEntry = computed(() =>
    entries.value.find((entry) => entry.id === detailEntryId.value),
  )

  onMounted(load)

  /**
   * 读取技能目录，并丢弃过期的并发响应。
   */
  async function load() {
    const requestId = ++loadRequestId
    loading.value = true
    try {
      const next = await loadSkillMarket()
      if (requestId !== loadRequestId) return
      entries.value = next
    } catch (cause) {
      if (requestId !== loadRequestId) return
      notifyError({
        title: '技能目录加载失败',
        description:
          cause instanceof Error && cause.message
            ? cause.message
            : '请稍后重试。',
      })
    } finally {
      if (requestId === loadRequestId) loading.value = false
    }
  }

  function setType(type: SkillMarketFilters['type']) {
    filters.type = type
  }

  function clearFilters() {
    filters.search = ''
    filters.type = 'all'
    filters.visibility = 'all'
    filters.sort = 'name'
  }

  function openDetail(entry: SkillEntry) {
    detailEntryId.value = entry.id
  }

  function closeDetail() {
    detailEntryId.value = ''
  }

  return {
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
  }
}
