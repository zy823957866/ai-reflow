<template>
  <Dialog :open="open" @update:open="$emit('update:open', $event)">
    <DialogContent class="max-w-[760px] gap-0 overflow-hidden p-0">
      <header class="border-b border-line px-5 py-4">
        <DialogTitle class="text-[16px] font-700 text-ink">导入插件</DialogTitle>
        <DialogDescription class="mt-1.5 text-[12px] leading-[1.6] text-subtle">
          从 OpenAPI 或高级快照导入，每个 operation 或工具会成为一个独立方法。
        </DialogDescription>
      </header>

      <div class="flex items-center gap-1 border-b border-line px-5 py-2.5">
        <Button
          v-for="item in importModes"
          :key="item.value"
          variant="ghost"
          size="xs"
          class="h-8 px-2.5 text-[12px]"
          :class="mode === item.value ? 'bg-primary-soft text-primary' : 'text-subtle'"
          @click="mode = item.value"
        >
          <component :is="item.icon" :size="13" />
          {{ item.label }}
        </Button>
      </div>

      <div class="max-h-[64vh] overflow-y-auto px-5 py-4">
        <div v-if="mode === 'openapi'" class="space-y-3">
          <div class="flex flex-wrap items-center gap-2">
            <input
              ref="openApiFileInput"
              class="hidden"
              type="file"
              accept="application/json,text/yaml,application/yaml,.json,.yaml,.yml"
              @change="readOpenApiFile"
            />
            <Button
              variant="outline"
              size="sm"
              class="h-8 text-[12px]"
              :disabled="submitting"
              @click="openApiFileInput?.click()"
            >
              <FileUp :size="13" />
              选择 OpenAPI 文件
            </Button>
            <span v-if="openApiFileName" class="min-w-0 truncate text-[11px] text-subtle">
              {{ openApiFileName }}
            </span>
          </div>

          <Textarea
            v-model="openApiText"
            class="control-shell min-h-[220px] w-full resize-y rounded-[7px] bg-[var(--surface-2)] p-3 font-mono text-[11px] leading-[1.6] text-ink outline-none"
            spellcheck="false"
            aria-label="OpenAPI 或 Swagger 文档"
            placeholder="粘贴 OpenAPI 3 / Swagger 2 的 JSON 或 YAML，例如 Dify 自定义工具的接口描述。"
            :disabled="submitting"
          />

          <div class="grid gap-3 md:grid-cols-2">
            <div>
              <Label class="text-[11px] text-subtle">插件名称</Label>
              <Input
                v-model="openApiName"
                class="mt-1 h-9 text-[12px]"
                placeholder="留空时读取 info.title"
                :disabled="submitting"
              />
            </div>
            <div>
              <Label class="text-[11px] text-subtle">分类</Label>
              <Select v-model="category">
                <SelectTrigger class="mt-1 h-9 text-[12px]" aria-label="插件分类">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem v-for="item in categories" :key="item" :value="item">
                    {{ item }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label class="text-[11px] text-subtle">发布者</Label>
              <Input
                v-model="publisher"
                class="mt-1 h-9 text-[12px]"
                placeholder="留空时读取文档信息"
                :disabled="submitting"
              />
            </div>
            <div>
              <Label class="text-[11px] text-subtle">接口基础地址</Label>
              <Input
                v-model="baseUrl"
                class="mt-1 h-9 text-[12px]"
                placeholder="文档没有 servers 时填写"
                :disabled="submitting"
              />
            </div>
            <div>
              <Label class="text-[11px] text-subtle">凭据变量</Label>
              <Input
                v-model="credentialKey"
                class="mt-1 h-9 font-mono text-[12px]"
                placeholder="例如 WEATHER_API_KEY"
                :disabled="submitting"
              />
            </div>
            <div>
              <Label class="text-[11px] text-subtle">凭据位置</Label>
              <Select v-model="credentialLocation">
                <SelectTrigger class="mt-1 h-9 text-[12px]" aria-label="凭据位置">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">自动识别</SelectItem>
                  <SelectItem value="header">请求头 Header</SelectItem>
                  <SelectItem value="query">查询参数 Query</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label class="text-[11px] text-subtle">{{ credentialNameLabel }}</Label>
              <Input
                v-model="credentialName"
                class="mt-1 h-9 font-mono text-[12px]"
                :placeholder="credentialNamePlaceholder"
                :disabled="submitting"
              />
            </div>
            <div v-if="credentialLocation === 'header'">
              <Label class="text-[11px] text-subtle">凭据前缀</Label>
              <Input
                v-model="credentialPrefix"
                class="mt-1 h-9 font-mono text-[12px]"
                placeholder="例如 Bearer，可留空"
                :disabled="submitting"
              />
            </div>
          </div>
        </div>

        <div v-else class="space-y-3">
          <div class="flex flex-wrap items-center gap-2">
            <input
              ref="snapshotFileInput"
              class="hidden"
              type="file"
              accept="application/json,.json"
              @change="readSnapshotFile"
            />
            <Button
              variant="outline"
              size="sm"
              class="h-8 text-[12px]"
              :disabled="submitting"
              @click="snapshotFileInput?.click()"
            >
              <FileUp :size="13" />
              选择 JSON 文件
            </Button>
            <span v-if="snapshotFileName" class="min-w-0 truncate text-[11px] text-subtle">
              {{ snapshotFileName }}
            </span>
          </div>
          <Textarea
            v-model="snapshotText"
            class="control-shell min-h-[320px] w-full resize-y rounded-[7px] bg-[var(--surface-2)] p-3 font-mono text-[11px] leading-[1.6] text-ink outline-none"
            spellcheck="false"
            aria-label="插件 JSON 快照"
            placeholder='{"id":"plugin_example","name":"示例插件","publisher":"发布者","summary":"插件说明","version":"1.0.0","category":"实用工具","permissions":{},"methods":[]}'
            :disabled="submitting"
          />
        </div>
      </div>

      <footer class="flex items-center justify-end gap-2 border-t border-line bg-[var(--surface-2)] px-5 py-3">
        <Button
          variant="ghost"
          size="sm"
          class="h-8 text-[12px]"
          :disabled="submitting"
          @click="$emit('update:open', false)"
        >
          取消
        </Button>
        <Button
          size="sm"
          class="h-8 text-[12px]"
          :disabled="submitting"
          @click="submit"
        >
          <LoaderCircle v-if="submitting" :size="13" class="animate-spin" />
          <Upload v-else :size="13" />
          {{ submitting ? '导入中' : submitLabel }}
        </Button>
      </footer>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@ai-reflow/ui'
import {
  FileJson,
  FileUp,
  LoaderCircle,
  Upload,
  Waypoints,
} from 'lucide-vue-next'
import { notifyError } from '@/shared/toast'
import {
  buildPluginSnapshotFromOpenApi,
  parseOpenApiText,
} from '../openapi'
import { parsePluginSnapshotText } from '../snapshot'
import type { PluginImportInput } from '../types'
import { pluginCategories } from '../utils'

const props = defineProps<{
  open: boolean
  submitting: boolean
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  submit: [input: PluginImportInput]
}>()

type ImportMode = 'openapi' | 'snapshot'

const importModes = [
  { value: 'openapi' as const, label: 'OpenAPI', icon: Waypoints },
  { value: 'snapshot' as const, label: 'JSON 快照', icon: FileJson },
]
const categories = [...pluginCategories]
const mode = ref<ImportMode>('openapi')
const category = ref('实用工具')
const openApiFileInput = ref<HTMLInputElement>()
const snapshotFileInput = ref<HTMLInputElement>()
const openApiText = ref('')
const openApiName = ref('')
const openApiFileName = ref('')
const publisher = ref('')
const baseUrl = ref('')
const credentialKey = ref('')
const credentialLocation = ref<'auto' | 'header' | 'query'>('auto')
const credentialName = ref('')
const credentialPrefix = ref('')
const snapshotText = ref('')
const snapshotFileName = ref('')

const submitLabel = computed(() => {
  if (mode.value === 'snapshot') return '导入快照'
  return '导入 OpenAPI'
})

const credentialNameLabel = computed(() =>
  credentialLocation.value === 'query'
    ? '查询参数名'
    : credentialLocation.value === 'auto'
      ? '凭据名称'
      : '请求头名称',
)

const credentialNamePlaceholder = computed(() => {
  if (credentialLocation.value === 'query') return '例如 key'
  if (credentialLocation.value === 'auto') return '留空自动识别'
  return '例如 Authorization'
})

watch(
  () => props.open,
  (open) => {
    if (open) return
    openApiFileName.value = ''
    snapshotFileName.value = ''
  },
)

async function readOpenApiFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (file.size > 2_000_000) {
    notifyError({
      title: '文件过大',
      description: 'OpenAPI 文档不能超过 2 MB。',
    })
    input.value = ''
    return
  }
  try {
    openApiText.value = await file.text()
    openApiFileName.value = file.name
  } catch {
    notifyError({
      title: '读取失败',
      description: '无法读取该 OpenAPI 文件。',
    })
  } finally {
    input.value = ''
  }
}

async function readSnapshotFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (file.size > 1_000_000) {
    notifyError({
      title: '文件过大',
      description: '插件快照不能超过 1 MB。',
    })
    input.value = ''
    return
  }
  try {
    snapshotText.value = await file.text()
    snapshotFileName.value = file.name
  } catch {
    notifyError({
      title: '读取失败',
      description: '无法读取该快照文件。',
    })
  } finally {
    input.value = ''
  }
}

function submit() {
  try {
    if (mode.value === 'snapshot') {
      emit('submit', {
        kind: 'snapshot',
        snapshot: parsePluginSnapshotText(snapshotText.value),
      })
      return
    }
    const document = parseOpenApiText(openApiText.value)
    emit('submit', {
      kind: 'snapshot',
      snapshot: buildPluginSnapshotFromOpenApi(document, {
        name: openApiName.value,
        publisher: publisher.value,
        category: category.value,
        baseUrl: baseUrl.value,
        credentialKey: credentialKey.value,
        credentialHeader: credentialName.value,
        credentialLocation: credentialLocation.value,
        credentialPrefix: credentialPrefix.value,
      }),
    })
  } catch (cause) {
    notifyError({
      title: '无法导入插件',
      description:
        cause instanceof Error && cause.message
          ? cause.message
          : '请检查插件导入内容。',
    })
  }
}
</script>
