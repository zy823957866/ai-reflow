<template>
  <Dialog :open="open" @update:open="$emit('update:open', $event)">
    <DialogContent class="w-[min(500px,calc(100vw-32px))]" :show-close="false">
      <div class="flex items-start justify-between gap-3">
        <div>
          <DialogTitle class="text-[15px] font-700 text-ink">配置插件凭据</DialogTitle>
          <DialogDescription class="mt-1 block text-[12px] text-subtle">
            {{ entry?.name }} · 只保存 secret:// 引用，不接收明文密钥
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
            <Label :for="`plugin-credential-${credential.key}`" class="font-mono text-[12px]">
              {{ credential.key }}
            </Label>
            <span
              class="rounded-[4px] px-1.5 py-0.5 text-[11px]"
              :class="credential.state === 'missing'
                ? 'bg-warning-soft text-warning'
                : 'bg-success-soft text-success'"
            >
              {{ credential.state === 'missing' ? '待配置' : '已配置' }}
            </span>
          </div>
          <Input
            :id="inputId(index)"
            :model-value="inputValue(index)"
            class="mt-2 h-9 font-mono text-[12px]"
            :placeholder="inputPlaceholder(index)"
            @update:model-value="setInputValue(index, $event)"
          />
          <p class="mb-0 mt-1.5 text-[11px] leading-[1.5] text-subtle">
            已配置凭据留空不会覆盖；缺失凭据必须填写完整 secret:// 引用。
          </p>
        </div>

        <div
          v-if="isAmapPlugin"
          class="rounded-[7px] border border-line bg-[var(--surface-2)] p-3 text-[11px] leading-[1.6] text-subtle"
        >
          高德天气必须使用控制台中“服务平台”为
          <strong class="font-600 text-muted">Web服务</strong>
          的 Key，不能使用“Web端(JS API)”Key。将 Key 放入 worker 环境变量
          <code class="mx-1 rounded bg-surface px-1 py-0.5 font-mono text-ink">AMAP_WEB_KEY</code>
          后填写
          <code class="ml-1 rounded bg-surface px-1 py-0.5 font-mono text-ink">secret://env/AMAP_WEB_KEY</code>
        </div>

        <div
          v-else-if="isDifyPlugin"
          class="rounded-[7px] border border-line bg-[var(--surface-2)] p-3 text-[11px] leading-[1.6] text-subtle"
        >
          该插件来自 Dify。请把密钥写入 server 与 worker 都能读取的环境变量
          <code
            v-for="name in difyEnvNames"
            :key="name"
            class="mx-1 rounded bg-surface px-1 py-0.5 font-mono text-ink"
          >{{ name }}</code>
          ，并保持输入框中的
          <code class="mx-1 rounded bg-surface px-1 py-0.5 font-mono text-ink">secret://env/</code>
          引用不变。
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
  Input,
  Label,
} from '@ai-reflow/ui'
import {
  KeyRound,
  LoaderCircle,
  X,
} from 'lucide-vue-next'
import { notifyError } from '@/shared/toast'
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
const isDifyPlugin = computed(() => props.entry?.id.startsWith('dify_') ?? false)
const isAmapPlugin = computed(() => {
  const entryId = props.entry?.id.toLowerCase() ?? ''
  if (entryId.includes('amap')) return true
  return credentialRows.value.some((credential) =>
    credential.key.toLowerCase().startsWith('amap_'))
})
const difyEnvNames = computed(() =>
  credentialRows.value.map((credential) => difyEnvName(credential.key)))

watch(
  () => [props.open, props.install?.installId] as const,
  ([open]) => {
    if (!open) return
    for (const key of Object.keys(values)) delete values[key]
    for (const credential of props.install?.credentials ?? []) {
      values[credential.key] =
        credential.state === 'missing'
          ? defaultCredentialRef(credential.key)
          : ''
    }
  },
  { immediate: true },
)

/**
 * Dify 导入的凭据环境变量包含插件 ID 前缀，避免多个插件共用 api_key 时冲突。
 *
 * @param key 凭据键名。
 * @returns 建议填写的 secret://env/NAME 引用。
 */
function defaultCredentialRef(key: string) {
  if (!isDifyPlugin.value) return `secret://env/${key}`
  return `secret://env/${difyEnvName(key)}`
}

/**
 * 与 server 的 difyEnvName 保持一致，避免建议引用与实际环境变量名不一致。
 *
 * @param key 凭据键名。
 * @returns 大写下划线形式的环境变量名。
 */
function difyEnvName(key: string) {
  const entryId = props.entry?.id ?? ''
  return `${entryId}_${key}`
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

async function save() {
  const install = props.install
  if (!install || saving.value) return
  const credentials = install.credentials
    .filter((credential) => values[credential.key]?.trim())
    .map((credential) => ({
      key: credential.key,
      secretRef: values[credential.key]!.trim(),
      authType: credential.authType,
    }))
  const missing = install.credentials.filter(
    (credential) =>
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
  if (credentials.some((credential) => !credential.secretRef.startsWith('secret://'))) {
    notifyError({
      title: '凭据格式错误',
      description: '凭据必须使用完整 secret:// 引用。',
    })
    return
  }
  if (!credentials.length) {
    notifyError({
      title: '没有可保存的凭据',
      description: '没有可保存的凭据引用。',
    })
    return
  }
  saving.value = true
  try {
    let updated = await configurePluginCredentials(
      install.installId,
      credentials,
    )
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
  return credential.masked ?? `secret://env/${credential.key}`
}

function setInputValue(index: number, value: string | number) {
  const key = credentialRows.value[index]?.key
  if (key) values[key] = String(value)
}
</script>
