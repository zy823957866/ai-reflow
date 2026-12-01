<template>
  <Dialog :open="open" @update:open="$emit('update:open', $event)">
    <DialogContent class="w-[min(500px,calc(100vw-32px))]" :show-close="false">
      <div class="flex items-start justify-between gap-3">
        <div>
          <DialogTitle class="text-[15px] font-700 text-ink">配置插件凭据</DialogTitle>
          <DialogDescription class="mt-1 block text-[12px] text-subtle">
            {{ entry?.name }} · 密钥会加密保存到数据库，仅显示末四位
          </DialogDescription>
        </div>
        <DialogClose as-child>
          <Button variant="ghost" size="icon" title="关闭凭据配置" aria-label="关闭凭据配置">
            <X :size="15" />
          </Button>
        </DialogClose>
      </div>

      <div v-if="credentialRows.length" class="mt-4 space-y-3">
        <div
          v-for="(credential, index) in credentialRows"
          :key="credential.key"
          class="rounded-[7px] border border-line p-3"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <Label :for="`plugin-credential-${credential.key}`" class="text-[12px]">
              {{ credential.label || credential.key }}
              <span v-if="credential.required" class="text-danger">*</span>
            </Label>
            <span
              class="rounded-[4px] px-1.5 py-0.5 text-[11px]"
              :class="!credential.required
                ? 'bg-[var(--surface-3)] text-subtle'
                : credential.state === 'missing'
                  ? 'bg-warning-soft text-warning'
                  : 'bg-success-soft text-success'"
            >
              {{ !credential.required
                ? '选填'
                : credential.state === 'missing'
                  ? '待配置'
                  : '已配置' }}
            </span>
          </div>
          <p class="mb-0 mt-1 font-mono text-[10px] text-subtle">
            {{ credential.key }}
          </p>
          <div class="mt-2">
            <PluginCredentialField
              :model-value="values[credential.key] ?? ''"
              :field="credential"
              :input-id="inputId(index)"
              :placeholder="inputPlaceholder(index)"
              @update:model-value="setInputValue(index, $event)"
            />
          </div>
          <p
            v-if="credential.help"
            class="mb-0 mt-1.5 text-[11px] leading-[1.5] text-muted"
          >
            {{ credential.help }}
          </p>
          <p class="mb-0 mt-1.5 text-[11px] leading-[1.5] text-subtle">
            {{ !credential.required
              ? '选填配置，填写后加密保存。'
              : credential.state === 'missing'
                ? '必填配置，提交后加密保存。'
                : '已配置凭据留空保持不变；填写新值将覆盖。' }}
          </p>
        </div>

        <div
          v-if="isAmapPlugin"
          class="rounded-[7px] border border-line bg-[var(--surface-2)] p-3 text-[11px] leading-[1.6] text-subtle"
        >
          高德天气必须使用控制台中“服务平台”为
          <strong class="font-600 text-muted">Web服务</strong>
          的 Key，不能使用“Web端(JS API)”Key。
        </div>

      </div>

      <DialogFooter class="mt-4">
        <Button variant="outline" @click="$emit('update:open', false)">取消</Button>
        <Button :disabled="saving" @click="save">
          <LoaderCircle v-if="saving" :size="13" class="animate-spin" />
          <KeyRound v-else :size="13" />
          {{ saving ? '保存中' : '保存并启用' }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Label,
} from '@ai-reflow/ui'
import {
  KeyRound,
  LoaderCircle,
  X,
} from 'lucide-vue-next'
import { notifyError } from '@/shared/toast'
import PluginCredentialField from './PluginCredentialField.vue'
import {
  configurePluginCredentials,
  setPluginInstallEnabled,
} from '../api'
import type {
  PluginEntry,
  PluginInstall,
} from '../types'

const props = defineProps<{
  open: boolean
  entry?: PluginEntry
  install?: PluginInstall
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  saved: [install: PluginInstall]
}>()

const values = reactive<Record<string, string>>({})
const saving = ref(false)
const credentialRows = computed(() => props.install?.credentials ?? [])
const isAmapPlugin = computed(() => {
  const entryId = props.entry?.id.toLowerCase() ?? ''
  if (entryId.includes('amap')) return true
  return credentialRows.value.some((credential) =>
    credential.key.toLowerCase().startsWith('amap_'))
})

watch(
  () => [props.open, props.install?.installId] as const,
  ([open]) => {
    if (!open) return
    for (const key of Object.keys(values)) delete values[key]
    for (const credential of props.install?.credentials ?? []) {
      if (
        credential.default !== undefined
        && credential.state === 'missing'
      ) {
        values[credential.key] = credential.default
      }
    }
  },
  { immediate: true },
)

async function save() {
  const install = props.install
  if (!install || saving.value) return
  const credentials = install.credentials
    .filter((credential) => values[credential.key]?.trim())
    .map((credential) => ({
      key: credential.key,
      value: values[credential.key]!.trim(),
      authType: credential.authType,
    }))
  const missing = install.credentials.filter(
    (credential) =>
      credential.required
      &&
      credential.state === 'missing'
      && !values[credential.key]?.trim(),
  )
  if (missing.length) {
    notifyError({
      title: '凭据未填写',
      description: `请配置 ${missing.map((item) => item.key).join('、')}。`,
    })
    return
  }
  saving.value = true
  try {
    let updated = credentials.length
      ? await configurePluginCredentials(install.installId, credentials)
      : install
    if (!updated.enabled) {
      updated = await setPluginInstallEnabled(updated.installId, true)
    }
    emit('saved', updated)
    emit('update:open', false)
  } catch (cause) {
    notifyError({
      title: '凭据配置失败',
      description:
      cause instanceof Error && cause.message
        ? cause.message
        : '凭据配置失败。',
    })
  } finally {
    saving.value = false
  }
}
function inputId(index: number) {
  return `plugin-credential-${credentialRows.value[index]?.key ?? index}`
}

function inputValue(index: number) {
  const key = credentialRows.value[index]?.key
  return key ? values[key] ?? '' : ''
}

function inputPlaceholder(index: number) {
  const credential = credentialRows.value[index]
  if (!credential) return ''
  if (credential.state === 'missing') return `输入 ${credential.key}`
  return credential.masked
    ? `已配置（${credential.masked}），留空保持不变`
    : '已配置，留空保持不变'
}

function setInputValue(index: number, value: string | number) {
  const key = credentialRows.value[index]?.key
  if (key) values[key] = String(value)
}
</script>
