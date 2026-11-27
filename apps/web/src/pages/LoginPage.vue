<template>
  <div class="min-h-screen bg-[#f3f5f9] px-5 py-6">
    <main class="mx-auto grid min-h-[calc(100vh-48px)] w-full max-w-[1040px] items-center gap-12 lg:grid-cols-[minmax(0,1fr)_400px]">
      <section class="hidden min-w-0 lg:block">
        <div class="flex items-center gap-3">
          <BrandMark />
          <div>
            <div class="text-[19px] font-[750] tracking-0 text-ink">Reflow</div>
            <div class="mt-0.5 text-[12px] text-muted">AI 工作流控制台</div>
          </div>
        </div>
        <h1 class="mt-12 max-w-[560px] text-[40px] font-[760] leading-[1.18] tracking-0 text-ink">
          把复杂的自动化，<br>收进一个清晰的工作台。
        </h1>
        <p class="mt-5 max-w-[500px] text-[14px] leading-7 text-muted">
          编排工作流、连接模型与知识库，并在同一条执行链路里观察每一次运行。
        </p>
        <div class="mt-10 grid max-w-[540px] gap-3">
          <div class="flex items-start gap-3 border-t border-line pt-4">
            <Workflow :size="18" class="mt-0.5 text-primary" />
            <div>
              <div class="text-[13px] font-650 text-ink">可视化编排</div>
              <p class="mt-1 text-[12px] leading-5 text-muted">从草稿、试运行到发布版本，状态始终可追踪。</p>
            </div>
          </div>
          <div class="flex items-start gap-3 border-t border-line pt-4">
            <ShieldCheck :size="18" class="mt-0.5 text-primary" />
            <div>
              <div class="text-[13px] font-650 text-ink">账号隔离</div>
              <p class="mt-1 text-[12px] leading-5 text-muted">每个成员使用独立账号，工作流与知识库彼此隔离。</p>
            </div>
          </div>
          <div class="flex items-start gap-3 border-t border-line pt-4">
            <Layers3 :size="18" class="mt-0.5 text-primary" />
            <div>
              <div class="text-[13px] font-650 text-ink">统一执行</div>
              <p class="mt-1 text-[12px] leading-5 text-muted">模型、Agent、MCP 与知识检索共享同一套运行上下文。</p>
            </div>
          </div>
        </div>
      </section>

      <section class="w-full justify-self-center lg:justify-self-end">
        <div class="rounded-[8px] border border-line bg-white p-7 shadow-[0_20px_60px_rgba(18,20,26,0.10)]">
          <div class="flex items-center gap-3 lg:hidden">
            <BrandMark />
            <div>
              <div class="text-[17px] font-[750] tracking-0 text-ink">Reflow</div>
              <div class="mt-0.5 text-[12px] text-muted">AI 工作流控制台</div>
            </div>
          </div>
          <div class="mt-7 lg:mt-0">
            <h2 class="text-[22px] font-[720] tracking-0 text-ink">登录工作台</h2>
            <p class="mt-1.5 text-[12px] leading-5 text-muted">使用管理员分配的账号继续。</p>
          </div>

          <form class="mt-6 flex flex-col gap-4" @submit.prevent="submit">
            <div class="flex flex-col gap-1.5">
              <Label for="login-username">用户名</Label>
              <Input
                id="login-username"
                v-model="username"
                data-testid="login-username"
                autocomplete="username"
                placeholder="请输入用户名"
                class="h-10"
                :disabled="submitting"
              />
            </div>
            <div class="flex flex-col gap-1.5">
              <Label for="login-password">密码</Label>
              <div class="relative">
                <Input
                  id="login-password"
                  v-model="password"
                  data-testid="login-password"
                  :type="passwordVisible ? 'text' : 'password'"
                  autocomplete="current-password"
                  placeholder="6 至 16 位密码"
                  minlength="6"
                  maxlength="16"
                  class="h-10 pr-10"
                  :disabled="submitting"
                />
                <button
                  type="button"
                  class="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[5px] text-subtle transition-colors hover:bg-[var(--surface-3)] hover:text-ink"
                  :aria-label="passwordVisible ? '隐藏密码' : '显示密码'"
                  @click="passwordVisible = !passwordVisible"
                >
                  <EyeOff v-if="passwordVisible" :size="16" />
                  <Eye v-else :size="16" />
                </button>
              </div>
            </div>

            <p
              v-if="inlineError"
              role="alert"
              class="rounded-[6px] border border-[color-mix(in_srgb,var(--danger),white_70%)] bg-danger-soft px-3 py-2 text-[12px] leading-5 text-danger"
            >
              {{ inlineError }}
            </p>

            <Button type="submit" class="mt-1 h-10 w-full justify-center" :disabled="submitting">
              <LoaderCircle v-if="submitting" :size="16" class="animate-spin" />
              <span>{{ submitting ? '登录中' : '登录' }}</span>
              <ArrowRight v-if="!submitting" :size="16" />
            </Button>
          </form>

          <div class="my-5 flex items-center gap-3 text-[11px] text-subtle">
            <span class="h-px flex-1 bg-line" />
            <span>其他方式</span>
            <span class="h-px flex-1 bg-line" />
          </div>

          <div class="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              type="button"
              data-testid="login-google"
              class="h-10 w-full justify-center gap-2"
              disabled
            >
              <span class="flex h-4 w-4 items-center justify-center rounded-[3px] border border-line text-[11px] font-700 text-[#4285f4]">G</span>
              Google
            </Button>
            <Button
              variant="outline"
              type="button"
              data-testid="login-github"
              class="h-10 w-full justify-center gap-2"
              disabled
            >
              <Github :size="16" />
              GitHub
            </Button>
          </div>

          <div class="mt-5 flex items-center justify-center gap-1 text-[12px] text-muted">
            <span>还没有账号？</span>
            <Button
              variant="link"
              type="button"
              data-testid="login-register"
              class="h-auto p-0 text-[12px]"
              disabled
            >
              立即注册
            </Button>
          </div>
        </div>
        <p class="mt-4 text-center text-[11px] leading-5 text-subtle">
          账号由管理员统一创建，忘记密码请联系管理员。
        </p>
      </section>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Button, Input, Label } from '@ai-reflow/ui'
import {
  ArrowRight,
  Eye,
  EyeOff,
  Github,
  Layers3,
  LoaderCircle,
  ShieldCheck,
  Workflow,
} from 'lucide-vue-next'
import BrandMark from '@/components/BrandMark.vue'
import { useAuthStore } from '@/stores'
import {
  loginErrorMessage,
  passwordValidationMessage,
  safeRedirect,
} from './loginPage'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const username = ref('')
const password = ref('')
const passwordVisible = ref(false)
const submitting = ref(false)
const error = ref('')

const inlineError = computed(() => error.value)

async function submit() {
  error.value = ''
  if (!username.value.trim()) {
    error.value = '请输入用户名。'
    return
  }
  const passwordError = passwordValidationMessage(password.value)
  if (passwordError) {
    error.value = passwordError
    return
  }

  submitting.value = true
  try {
    await auth.login(username.value.trim(), password.value)
    await router.replace(safeRedirect(route.query.redirect))
  } catch (loginError) {
    error.value = loginErrorMessage(loginError)
  } finally {
    submitting.value = false
  }
}
</script>
