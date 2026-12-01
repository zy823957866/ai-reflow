<template>
  <Dialog :open="open" @update:open="handleOpenChange">
    <DialogContent
      class="flex max-h-[min(88vh,760px)] w-[min(760px,calc(100vw-28px))] flex-col overflow-hidden p-0"
    >
      <header class="border-b border-line px-5 py-4">
        <DialogTitle class="m-0 text-[17px] font-700">导入本地技能</DialogTitle>
        <DialogDescription class="mb-0 mt-1 text-[12px] leading-[1.6] text-subtle">
          选择包含 SKILL.md 的技能文件夹或 ZIP 包。技能仅保存在当前空间。
        </DialogDescription>
      </header>

      <div class="min-h-0 flex-1 overflow-y-auto p-5">
        <input
          ref="zipInput"
          type="file"
          class="hidden"
          accept=".zip,application/zip"
          @change="handleZipInput"
        />

        <template v-if="!preview">
          <div
            class="flex min-h-[280px] flex-col items-center justify-center rounded-[8px] border border-dashed border-line bg-[var(--surface-2)] px-5 py-8 text-center transition-colors"
            :class="dragging ? 'border-primary bg-primary-soft/40' : ''"
            @dragenter.prevent="dragging = true"
            @dragover.prevent="dragging = true"
            @dragleave.prevent="dragging = false"
            @drop.prevent="handleDrop"
          >
            <span class="flex h-12 w-12 items-center justify-center rounded-[10px] bg-primary-soft text-primary">
              <FolderUp :size="22" />
            </span>
            <strong class="mt-4 text-[13px] text-ink">拖入 ZIP 或文件夹，或从本机选择技能</strong>
            <p class="mb-0 mt-1.5 max-w-[440px] text-[12px] leading-[1.65] text-subtle">
              文件夹会先在浏览器内读取并确认，随后打包上传，执行内容哈希和安全审计。
            </p>
            <div class="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Button
                class="h-9 text-[12px]"
                :disabled="scanning || loading || installing"
                @click="chooseFolder"
              >
                <LoaderCircle v-if="scanning" :size="14" class="animate-spin" />
                <FolderUp v-else :size="14" />
                {{ scanning ? '读取中' : '选择文件夹' }}
              </Button>
              <Button
                variant="outline"
                class="h-9 text-[12px]"
                :disabled="scanning || loading || installing"
                @click="zipInput?.click()"
              >
                <FileArchive :size="14" />
                选择 ZIP
              </Button>
            </div>
          </div>
        </template>

        <template v-else>
          <div class="flex flex-wrap items-center justify-between gap-2 rounded-[7px] border border-line bg-[var(--surface-2)] px-3 py-2.5">
            <div class="min-w-0">
              <strong class="block text-[12px] text-ink">{{ sourceName }}</strong>
              <span class="mt-0.5 block text-[11px] text-subtle">
                发现 {{ preview.skills.length }} 个技能，已选择 {{ selectedIds.size }} 个
              </span>
            </div>
            <span class="font-mono text-[10px] text-subtle">
              {{ preview.commit.slice(0, 12) }}
            </span>
          </div>

          <div class="mt-4 flex flex-col gap-2">
            <label
              v-for="skill in preview.skills"
              :key="skill.skillId"
              class="flex cursor-pointer items-start gap-3 rounded-[7px] border px-3 py-3 transition-colors"
              :class="selectedIds.has(skill.skillId)
                ? 'border-primary/35 bg-primary-soft/25'
                : 'border-line bg-surface hover:border-primary/25'"
            >
              <input
                :checked="selectedIds.has(skill.skillId)"
                type="checkbox"
                class="mt-0.5 accent-[var(--primary)]"
                :disabled="Boolean(plan)"
                @change="toggleSkill(skill.skillId)"
              />
              <span class="min-w-0 flex-1">
                <span class="flex flex-wrap items-center gap-1.5">
                  <strong class="text-[13px] text-ink">{{ skill.name }}</strong>
                  <span
                    class="rounded-[4px] px-1.5 py-0.5 text-[10px]"
                    :class="skillAuditTone(skill.audit.status)"
                  >
                    {{ skillAuditLabel(skill.audit.status) }}
                  </span>
                  <span class="rounded-[4px] bg-[var(--surface-3)] px-1.5 py-0.5 text-[10px] text-subtle">
                    {{ skillTypeMeta(skill.type).label }}
                  </span>
                </span>
                <span class="mt-1 block line-clamp-2 text-[11px] leading-[1.55] text-muted">
                  {{ skill.description || '暂无说明' }}
                </span>
                <span class="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-subtle">
                  <span>{{ skill.path || '技能根目录' }}</span>
                  <span>{{ skill.files.length }} 个文件</span>
                  <span>v{{ skill.version }}</span>
                  <span>{{ skill.contentHash.slice(0, 10) }}</span>
                </span>
              </span>
            </label>
          </div>

          <div v-if="plan?.blockers.length" class="mt-3 rounded-[6px] bg-danger-soft px-3 py-2 text-[11px] leading-[1.55] text-danger">
            {{ plan.blockers.join('；') }}
          </div>

          <div
            v-if="planNeedsRiskConfirmation"
            class="mt-3 rounded-[7px] border border-warning/30 bg-warning-soft p-3"
          >
            <label class="flex items-start gap-2 text-[11px] leading-[1.55] text-muted">
              <input
                v-model="highRiskConfirmed"
                type="checkbox"
                class="mt-0.5 accent-[var(--warning)]"
              />
              <span>我已知晓高风险审计项，并愿意继续安装。</span>
            </label>
            <Input
              v-model="confirmationReason"
              class="mt-2 h-8 text-[11px]"
              placeholder="填写安装原因（必填，将写入审计日志）"
            />
          </div>
        </template>

        <p v-if="error" role="alert" class="mb-0 mt-3 text-[12px] text-danger">
          {{ error }}
        </p>
      </div>

      <footer class="flex items-center justify-between gap-3 border-t border-line bg-[var(--surface-2)] px-5 py-3">
        <span class="inline-flex min-w-0 items-center gap-1.5 text-[11px] text-subtle">
          <ShieldCheck :size="13" class="shrink-0" />
          只解析文件，不执行技能脚本
        </span>
        <div class="flex shrink-0 items-center gap-2">
          <Button variant="ghost" class="h-8 text-[12px]" :disabled="loading || installing" @click="preview ? reset() : close()">
            {{ preview ? '重新选择' : '取消' }}
          </Button>
          <Button
            v-if="preview"
            class="h-8 text-[12px]"
            :disabled="installDisabled"
            @click="installSelected"
          >
            <LoaderCircle v-if="loading || installing" :size="13" class="animate-spin" />
            <Download v-else :size="13" />
            {{ installing ? '安装中' : plan ? '确认安装' : '安装选中技能' }}
          </Button>
        </div>
      </footer>
    </DialogContent>
  </Dialog>

  <AlertDialog :open="confirmOpen" @update:open="handleConfirmOpenChange">
    <AlertDialogContent class="w-[min(420px,calc(100vw-28px))]">
      <div class="flex items-start gap-3">
        <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
          <FolderUp :size="17" />
        </span>
        <div class="min-w-0 pt-0.5">
          <AlertDialogTitle class="m-0 text-[17px] font-700">
            确认导入技能文件夹
          </AlertDialogTitle>
          <AlertDialogDescription class="mb-0 mt-1.5 text-[12px] leading-[1.65] text-subtle">
            将读取「{{ pendingFolder?.name }}」中的
            {{ pendingFolder?.files.length ?? 0 }} 个文件（{{ formatBytes(pendingFolder?.totalBytes ?? 0) }}），
            打包后执行内容哈希与安全审计。只解析文件，不执行技能脚本。
          </AlertDialogDescription>
        </div>
      </div>
      <p v-if="folderError" role="alert" class="m-0 mt-1 text-[12px] text-danger">
        {{ folderError }}
      </p>
      <AlertDialogFooter class="mt-2">
        <AlertDialogCancel as-child>
          <Button variant="outline" :disabled="importingFolder">取消</Button>
        </AlertDialogCancel>
        <Button :disabled="importingFolder" @click="confirmFolderImport">
          <LoaderCircle v-if="importingFolder" :size="14" class="animate-spin" />
          <Download v-else :size="14" />
          {{ importingFolder ? '导入中' : '确认导入' }}
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { zipSync } from 'fflate'
import {
  Download,
  FileArchive,
  FolderUp,
  LoaderCircle,
  ShieldCheck,
} from 'lucide-vue-next'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
} from '@ai-reflow/ui'
import { notifyError, notifySuccess } from '@/shared/toast'
import {
  createSkillInstallPlan,
  installSkills,
  previewLocalSkillImport,
} from '../api'
import type {
  SkillImportPreviewDto,
  SkillInstallDto,
  SkillInstallPlanDto,
} from '../api'
import {
  skillAuditLabel,
  skillAuditTone,
  skillTypeMeta,
} from '../utils'

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
const MAX_EXTRACTED_BYTES = 40 * 1024 * 1024
const MAX_FILES = 2000
const SKIP_NAMES = new Set([
  '.git',
  '.DS_Store',
  'node_modules',
  '__pycache__',
  '__pypackages__',
])

interface PendingFolderFile {
  path: string
  file: File
}

interface PendingFolder {
  name: string
  files: PendingFolderFile[]
  totalBytes: number
}

type DirectoryHandleWithEntries = FileSystemDirectoryHandle & {
  values(): AsyncIterableIterator<FileSystemFileHandle | FileSystemDirectoryHandle>
}

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (options?: { mode?: 'read' }) => Promise<DirectoryHandleWithEntries>
}

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  installed: [installs?: SkillInstallDto[]]
}>()

const zipInput = ref<HTMLInputElement>()
const dragging = ref(false)
const scanning = ref(false)
const loading = ref(false)
const installing = ref(false)
const error = ref('')
const preview = ref<SkillImportPreviewDto>()
const sourceName = ref('')
const selectedIds = ref(new Set<string>())
const plan = ref<SkillInstallPlanDto>()
const highRiskConfirmed = ref(false)
const confirmationReason = ref('')
const pendingFolder = ref<PendingFolder>()
const confirmOpen = ref(false)
const importingFolder = ref(false)
const folderError = ref('')

const planNeedsRiskConfirmation = computed(() =>
  plan.value?.skills.some((skill) => skill.auditStatus === 'fail') ?? false,
)

const installDisabled = computed(() => {
  if (loading.value || installing.value || !selectedIds.value.size) return true
  if (!plan.value) return false
  if (!plan.value.canInstall) return true
  return planNeedsRiskConfirmation.value
    && (!highRiskConfirmed.value || !confirmationReason.value.trim())
})

watch(
  () => props.open,
  (open) => {
    if (!open) reset()
  },
)

function handleOpenChange(open: boolean) {
  if (loading.value || installing.value) return
  emit('update:open', open)
  if (!open) reset()
}

function close() {
  emit('update:open', false)
}

function reset() {
  preview.value = undefined
  sourceName.value = ''
  selectedIds.value = new Set()
  plan.value = undefined
  highRiskConfirmed.value = false
  confirmationReason.value = ''
  error.value = ''
  folderError.value = ''
  importingFolder.value = false
  confirmOpen.value = false
  pendingFolder.value = undefined
  if (zipInput.value) zipInput.value.value = ''
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function handleConfirmOpenChange(open: boolean) {
  if (!open && importingFolder.value) return
  confirmOpen.value = open
  if (!open) {
    pendingFolder.value = undefined
    folderError.value = ''
  }
}

async function chooseFolder() {
  const pickerWindow = window as DirectoryPickerWindow
  if (!pickerWindow.showDirectoryPicker) {
    error.value = '当前浏览器不支持直接选择文件夹，请将文件夹拖入此处，或改用 ZIP 导入。'
    return
  }
  scanning.value = true
  error.value = ''
  try {
    const handle = await pickerWindow.showDirectoryPicker({ mode: 'read' })
    const files = await collectFromDirectoryHandle(handle)
    stageFolder(handle.name, files)
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') return
    error.value = cause instanceof Error ? cause.message : '读取文件夹失败。'
  } finally {
    scanning.value = false
  }
}

function stageFolder(name: string, files: PendingFolderFile[]) {
  if (!files.length) throw new Error('所选文件夹中没有可上传的文件。')
  pendingFolder.value = {
    name,
    files,
    totalBytes: files.reduce((total, item) => total + item.file.size, 0),
  }
  folderError.value = ''
  confirmOpen.value = true
}

async function confirmFolderImport() {
  const pending = pendingFolder.value
  if (!pending || importingFolder.value) return
  importingFolder.value = true
  folderError.value = ''
  try {
    const entries: Record<string, Uint8Array> = {}
    for (const item of pending.files) {
      entries[item.path] = new Uint8Array(await item.file.arrayBuffer())
    }
    const bytes = zipSync(entries, { level: 6 })
    if (bytes.byteLength > MAX_UPLOAD_BYTES) {
      throw new Error('打包后的技能 ZIP 超过 20 MB 限制。')
    }
    confirmOpen.value = false
    pendingFolder.value = undefined
    await loadPreview(
      new File([bytes], `${pending.name}.zip`, { type: 'application/zip' }),
      `${pending.name}（文件夹）`,
    )
  } catch (cause) {
    folderError.value = cause instanceof Error ? cause.message : '读取文件夹失败。'
    if (pendingFolder.value) confirmOpen.value = true
  } finally {
    importingFolder.value = false
  }
}

async function collectFromDirectoryHandle(
  handle: DirectoryHandleWithEntries,
): Promise<PendingFolderFile[]> {
  const files: PendingFolderFile[] = []
  let totalBytes = 0

  async function walk(directory: DirectoryHandleWithEntries, prefix: string) {
    for await (const child of directory.values()) {
      if (SKIP_NAMES.has(child.name)) continue
      const path = `${prefix}/${child.name}`
      if (child.kind === 'directory') {
        await walk(child as DirectoryHandleWithEntries, path)
        continue
      }
      const file = await child.getFile()
      if (files.length >= MAX_FILES) {
        throw new Error('技能文件数超过 2000 个限制。')
      }
      totalBytes += file.size
      if (totalBytes > MAX_EXTRACTED_BYTES) {
        throw new Error('技能文件总大小超过 40 MB 限制。')
      }
      files.push({ path, file })
    }
  }

  await walk(handle, handle.name)
  return files
}

function readEntryBatch(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => {
    reader.readEntries(resolve, reject)
  })
}

function readEntryFile(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => {
    entry.file(resolve, reject)
  })
}

async function collectFromEntry(entry: FileSystemEntry): Promise<PendingFolderFile[]> {
  const files: PendingFolderFile[] = []
  let totalBytes = 0

  async function walk(node: FileSystemEntry, prefix: string) {
    if (SKIP_NAMES.has(node.name)) return
    const path = prefix ? `${prefix}/${node.name}` : node.name
    if (node.isDirectory) {
      const reader = (node as FileSystemDirectoryEntry).createReader()
      while (true) {
        const batch = await readEntryBatch(reader)
        if (!batch.length) break
        for (const child of batch) await walk(child, path)
      }
      return
    }
    const file = await readEntryFile(node as FileSystemFileEntry)
    if (files.length >= MAX_FILES) {
      throw new Error('技能文件数超过 2000 个限制。')
    }
    totalBytes += file.size
    if (totalBytes > MAX_EXTRACTED_BYTES) {
      throw new Error('技能文件总大小超过 40 MB 限制。')
    }
    files.push({ path, file })
  }

  await walk(entry, '')
  return files
}

async function handleZipInput(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (file) await loadPreview(file, file.name)
}

async function handleDrop(event: DragEvent) {
  dragging.value = false
  const entry = event.dataTransfer?.items?.[0]?.webkitGetAsEntry?.()
  if (entry?.isDirectory) {
    scanning.value = true
    error.value = ''
    try {
      const files = await collectFromEntry(entry)
      stageFolder(entry.name, files)
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : '读取文件夹失败。'
    } finally {
      scanning.value = false
    }
    return
  }
  const file = event.dataTransfer?.files?.[0]
  if (!file) return
  await loadPreview(file, file.name)
}

async function loadPreview(file: File, displayName: string) {
  loading.value = true
  error.value = ''
  preview.value = undefined
  plan.value = undefined
  try {
    if (!file.size) throw new Error('技能文件为空。')
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error('技能 ZIP 超过 20 MB 限制。')
    }
    const next = await previewLocalSkillImport(file)
    preview.value = next
    sourceName.value = displayName
    selectedIds.value = new Set(next.skills.map((skill) => skill.skillId))
  } catch (cause) {
    notifyError({
      title: '本地技能解析失败',
      description: cause instanceof Error ? cause.message : '请检查技能包。',
    })
    error.value = cause instanceof Error ? cause.message : '请检查技能包。'
  } finally {
    loading.value = false
  }
}

function toggleSkill(skillId: string) {
  if (plan.value) return
  const next = new Set(selectedIds.value)
  if (next.has(skillId)) next.delete(skillId)
  else next.add(skillId)
  selectedIds.value = next
}

async function installSelected() {
  if (!preview.value || installDisabled.value) return
  installing.value = true
  error.value = ''
  try {
    let currentPlan = plan.value
    if (!currentPlan) {
      currentPlan = await createSkillInstallPlan({
        previewId: preview.value.previewId,
        skillIds: [...selectedIds.value],
      })
      plan.value = currentPlan
      if (!currentPlan.canInstall) return
      if (
        currentPlan.skills.some((skill) => skill.auditStatus === 'fail')
        && (!highRiskConfirmed.value || !confirmationReason.value.trim())
      ) {
        return
      }
    }
    const installs = await installSkills({
      planId: currentPlan.planId,
      idempotencyKey: `local:${currentPlan.planId}`,
      highRiskConfirmed: planNeedsRiskConfirmation.value
        ? highRiskConfirmed.value
        : false,
      confirmationReason: planNeedsRiskConfirmation.value
        ? confirmationReason.value.trim()
        : undefined,
    })
    notifySuccess(`已安装 ${installs.length} 个本地技能`)
    emit('installed', installs)
    emit('update:open', false)
    reset()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '安装失败，请稍后重试。'
  } finally {
    installing.value = false
  }
}
</script>
