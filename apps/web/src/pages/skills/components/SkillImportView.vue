<template>
  <section class="min-h-0 flex-1 overflow-y-auto bg-canvas">
    <section class="sticky top-0 z-10 border-b border-line bg-canvas/95 px-6 py-3 backdrop-blur max-md:px-4">
      <div class="flex flex-col gap-2 md:flex-row md:items-center">
        <div class="grid grid-cols-2 gap-2 md:flex md:items-center">
          <Select v-model="filters.category">
            <SelectTrigger class="h-9 w-full text-[12px] md:w-[142px]" aria-label="网页技能分类">
              <SelectValue placeholder="全部分类" />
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

          <Select v-model="filters.source">
            <SelectTrigger class="h-9 w-full text-[12px] md:w-[190px]" aria-label="网页技能来源">
              <SelectValue placeholder="全部来源" />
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
        </div>

        <div class="control-shell flex h-9 min-w-0 flex-1 items-center gap-2 rounded-[7px] border border-line bg-surface px-2.5 md:ml-auto md:max-w-[380px]">
          <Search :size="14" class="shrink-0 text-subtle" />
          <Input
            v-model="filters.search"
            class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] shadow-none"
            placeholder="搜索网页技能名称或来源"
            aria-label="搜索网页技能"
          />
          <Button
            v-if="filters.search"
            variant="ghost"
            size="icon-sm"
            class="!h-6 !w-6"
            title="清除搜索"
            @click="filters.search = ''"
          >
            <X :size="12" />
          </Button>
        </div>
        <Button
          variant="outline"
          class="h-9 w-full shrink-0 text-[12px] md:w-auto"
          @click="localImportOpen = true"
        >
          <FolderUp :size="14" />
          本地导入
        </Button>
      </div>
    </section>

    <section class="px-6 py-5 max-md:px-4">
      <div
        v-if="loading && !entries.length"
        class="flex min-h-[360px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
      >
        <LoaderCircle :size="22" class="animate-spin text-primary" />
        正在读取 skills.sh 技能目录
      </div>

      <div
        v-else-if="error"
        class="surface flex min-h-[320px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
      >
        <CircleAlert :size="23" class="text-danger" />
        <strong class="text-[12px] text-ink">网页技能加载失败</strong>
        <span>{{ error }}</span>
        <Button variant="outline" size="sm" class="mt-2" @click="load">
          重试
        </Button>
      </div>

      <div
        v-else-if="!entries.length"
        class="surface flex min-h-[320px] flex-col items-center justify-center gap-2 text-[12px] text-subtle"
      >
        <SearchX :size="23" />
        <strong class="text-[12px] text-ink">没有匹配技能</strong>
        <span>调整分类、来源或搜索关键词后重试。</span>
        <Button variant="outline" size="sm" class="mt-2" @click="clearFilters">
          清除筛选
        </Button>
      </div>

      <div
        v-else
        class="grid grid-cols-1 items-stretch gap-3 md:grid-cols-2 xl:grid-cols-3"
      >
        <WebSkillCard
          v-for="entry in entries"
          :key="entry.id"
          :entry="entry"
          @detail="openSkill"
        />
      </div>

      <div v-if="totalPages > 1" class="mt-5 flex items-center justify-center gap-2">
        <Button variant="outline" size="sm" :disabled="page <= 1" @click="goPage(page - 1)">
          上一页
        </Button>
        <span class="text-[12px] text-subtle">{{ page }} / {{ totalPages }}</span>
        <Button variant="outline" size="sm" :disabled="page >= totalPages" @click="goPage(page + 1)">
          下一页
        </Button>
      </div>
    </section>
  </section>

  <SkillDetailDrawer
    :open="Boolean(selectedEntry) || detailLoading"
    :entry="selectedDetail"
    :preview-id="preview?.previewId"
    :loading="detailLoading"
    @close="closeDetail"
    @installed="handleInstalled"
    @open-related="openRelated"
  />

  <LocalSkillImportDialog
    v-model:open="localImportOpen"
    @installed="handleInstalled"
  />
</template>

<script setup lang="ts">
import {
  computed,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue'
import {
  CircleAlert,
  FolderUp,
  LoaderCircle,
  Search,
  SearchX,
  X,
} from 'lucide-vue-next'
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ai-reflow/ui'
import { notifyError } from '@/shared/toast'
import {
  listWebSkills,
  previewSkillImport,
} from '../api'
import type {
  SkillImportPreviewDto,
  SkillInstallDto,
  WebSkillDto,
} from '../api'
import type { SkillDetail } from '../types'
import SkillDetailDrawer from './SkillDetailDrawer.vue'
import LocalSkillImportDialog from './LocalSkillImportDialog.vue'
import WebSkillCard from './WebSkillCard.vue'

const emit = defineEmits<{
  installed: []
}>()

const pageSize = 24
const filters = reactive({
  search: '',
  category: 'all',
  source: 'all',
})
const entries = ref<WebSkillDto[]>([])
const facets = ref<{
  categories: Array<{ value: string; label: string; count: number }>
  sources: Array<{ value: string; count: number }>
}>({ categories: [], sources: [] })
const loading = ref(false)
const error = ref('')
const page = ref(1)
const total = ref(0)
const selectedEntry = ref<WebSkillDto>()
const selectedDetail = ref<SkillDetail>()
const detailLoading = ref(false)
const preview = ref<SkillImportPreviewDto>()
const localImportOpen = ref(false)
const installedBySkillId = ref(new Map<string, SkillInstallDto>())
let loadRequestId = 0
let searchTimer: ReturnType<typeof setTimeout> | undefined

const categoryOptions = computed(() => [
  { value: 'all', label: '全部分类' },
  ...facets.value.categories
    .filter((category) => category.count > 0)
    .map((category) => ({
      value: category.value,
      label: category.label,
    })),
])

const sourceOptions = computed(() => [
  { value: 'all', label: '全部来源' },
  ...facets.value.sources.map((source) => ({
    value: source.value,
    label: source.value,
  })),
])

const totalPages = computed(() =>
  Math.max(1, Math.ceil(total.value / pageSize)),
)

onMounted(load)

watch(
  () => [filters.category, filters.source],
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

async function load() {
  const requestId = ++loadRequestId
  loading.value = true
  error.value = ''
  try {
    const result = await listWebSkills({
      q: filters.search.trim().length >= 2
        ? filters.search.trim()
        : undefined,
      category: filters.category === 'all' ? undefined : filters.category,
      source: filters.source === 'all' ? undefined : filters.source,
      page: page.value,
      pageSize,
    })
    if (requestId !== loadRequestId) return
    entries.value = result.items
    total.value = result.total
    facets.value = result.facets
  } catch (cause) {
    if (requestId !== loadRequestId) return
    error.value = cause instanceof Error
      ? cause.message
      : '请稍后重试。'
  } finally {
    if (requestId === loadRequestId) loading.value = false
  }
}

function clearFilters() {
  filters.search = ''
  filters.category = 'all'
  filters.source = 'all'
}

function goPage(next: number) {
  page.value = Math.min(totalPages.value, Math.max(1, next))
  void load()
}

/**
 * 打开网页技能详情，并通过 GitHub 预览固定本次安装内容。
 *
 * @param entry 网页技能卡片。
 */
async function openSkill(entry: WebSkillDto) {
  selectedEntry.value = entry
  selectedDetail.value = undefined
  detailLoading.value = true
  try {
    const nextPreview = await previewSkillImport({
      sourceUrl: entry.sourceUrl,
    })
    const skill =
      nextPreview.skills.find((item) => item.skillId === entry.id)
      ?? nextPreview.skills.find((item) => item.slug === entry.slug)
    if (!skill) {
      throw new Error('上游仓库中已找不到该技能，可能已被移动或删除。')
    }
    preview.value = nextPreview
    selectedDetail.value = toDetail(entry, nextPreview, skill)
  } catch (cause) {
    notifyError({
      title: '技能详情加载失败',
      description: cause instanceof Error
        ? cause.message
        : '请稍后重试。',
    })
    closeDetail()
  } finally {
    detailLoading.value = false
  }
}

function toDetail(
  entry: WebSkillDto,
  sourcePreview: SkillImportPreviewDto,
  skill: SkillImportPreviewDto['skills'][number],
): SkillDetail {
  const installed = installedBySkillId.value.get(skill.skillId)
  return {
    id: skill.skillId,
    name: entry.name || skill.name,
    source: sourcePreview.source,
    slug: skill.slug,
    publisher: entry.source.split('/')[0] ?? '',
    summary: skill.description || entry.summary,
    type: skill.type as SkillDetail['type'],
    visibility: entry.official ? 'official' : 'community',
    version: skill.version,
    status: installed
      ? installed.enabled
        ? 'installed'
        : 'disabled'
      : 'available',
    contentHash: skill.contentHash,
    official: entry.official,
    installCount: entry.installs,
    license: skill.license,
    audit: skill.audit,
    sourceUrl: sourcePreview.sourceUrl,
    sourceSubdir: sourcePreview.sourceSubdir,
    readme: skill.body,
    files: skill.files,
    scripts: skill.scripts as SkillDetail['scripts'],
    versions: [{
      version: skill.version,
      commit: sourcePreview.commit,
      contentHash: skill.contentHash,
      createdAt: new Date().toISOString(),
    }],
    audits: [skill.audit],
    installed: installed
      ? {
          installId: installed.installId,
          enabled: installed.enabled,
          version: installed.version,
        }
      : undefined,
    related: sourcePreview.skills
      .filter((item) => item.skillId !== skill.skillId)
      .map((item) => ({
        id: item.skillId,
        name: item.name,
        summary: item.description,
      })),
  }
}

async function openRelated(skillId: string) {
  const skill = preview.value?.skills.find((item) => item.skillId === skillId)
  if (!skill) return
  const entry = entries.value.find((item) => item.id === skillId)
  if (entry) {
    await openSkill(entry)
    return
  }
  selectedEntry.value = {
    id: skill.skillId,
    name: skill.name,
    source: preview.value?.source ?? '',
    slug: skill.slug,
    summary: skill.description,
    category: 'other',
    categoryLabel: '其他',
    categories: [],
    installs: 0,
    official: false,
    sourceUrl: preview.value?.sourceUrl ?? '',
  }
  selectedDetail.value = toDetail(selectedEntry.value, preview.value!, skill)
}

function closeDetail() {
  selectedEntry.value = undefined
  selectedDetail.value = undefined
}

function handleInstalled(installs?: SkillInstallDto[]) {
  if (installs?.length) {
    const next = new Map(installedBySkillId.value)
    for (const install of installs) next.set(install.skillId, install)
    installedBySkillId.value = next
  }
  emit('installed')
}
</script>
