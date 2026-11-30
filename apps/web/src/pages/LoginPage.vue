<template>
  <div class="min-h-screen bg-white">
    <div class="grid min-h-screen lg:grid-cols-[minmax(420px,39%)_minmax(0,1fr)]">
      <aside class="relative flex min-h-[250px] flex-col overflow-hidden px-7 py-7 text-white sm:px-10 lg:min-h-screen lg:px-[54px] lg:py-11">
        <div
          class="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_82%_108%,rgba(255,126,106,0.78),transparent_36%),radial-gradient(circle_at_18%_16%,rgba(124,95,255,0.92),transparent_36%),linear-gradient(135deg,#7054f5_0%,#2b1f56_48%,#171222_100%)]"
          aria-hidden="true"
        />
        <div class="pointer-events-none absolute -right-[150px] -top-[110px] h-[430px] w-[430px] rounded-full border border-white/10" aria-hidden="true" />

        <div class="relative flex items-center gap-2.5">
          <Sparkles :size="20" :stroke-width="1.8" />
          <span class="text-[18px] font-[650]">Reflow</span>
        </div>

        <div class="relative mt-10 max-w-[410px] lg:my-auto">
          <div class="text-[10px] font-600 tracking-[0.24em] text-white/55">AI WORKFLOW · 工作台</div>
          <h1 class="mb-0 mt-5 text-[34px] font-[680] leading-[1.25] tracking-[0.02em] sm:text-[40px]">
            把想法，<br>
            做成产品。
          </h1>
          <p class="mb-0 mt-5 max-w-[360px] text-[13px] leading-6 text-white/65">
            在统一的工作台里编排流程、连接知识与工具，并追踪每一次真实运行。
          </p>
        </div>

        <div class="relative mt-9 flex items-center justify-between gap-4 text-[9px] tracking-[0.08em] text-white/40 lg:mt-0">
          <span>© 2026 Reflow</span>
          <span>AI 工作流工作室</span>
        </div>
      </aside>

      <main class="flex min-h-[calc(100vh-250px)] items-center justify-center px-5 py-10 sm:px-8 lg:min-h-screen lg:px-12">
        <section class="w-full max-w-[400px]">
          <div class="mb-9">
            <h2 class="m-0 text-[32px] font-[720] leading-tight tracking-[0.01em] text-ink">欢迎回来</h2>
            <p class="mb-0 mt-2 text-[12px] leading-[1.65] text-subtle">
              登录以继续使用 Reflow 工作台。
            </p>
          </div>

          <form class="flex flex-col gap-5" @submit.prevent="submit">
            <div class="flex flex-col gap-2">
              <Label for="login-user-no">工号</Label>
              <div class="relative">
                <UserRound :size="15" class="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle" />
                <Input
                  id="login-user-no"
                  v-model="userNo"
                  data-testid="login-user-no"
                  autocomplete="username"
                  placeholder="请输入工号，例如 E1001"
                  class="h-11 pl-10"
                  :disabled="submitting"
                />
              </div>
            </div>
            <div class="flex flex-col gap-2">
              <Label for="login-password">密码</Label>
              <div class="relative">
                <LockKeyhole :size="15" class="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle" />
                <Input
                  id="login-password"
                  v-model="password"
                  data-testid="login-password"
                  :type="passwordVisible ? 'text' : 'password'"
                  autocomplete="current-password"
                  placeholder="6 至 16 位密码"
                  minlength="6"
                  maxlength="16"
                  class="h-11 pl-10 pr-10"
                  :disabled="submitting"
                />
                <button
                  type="button"
                  class="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-[6px] text-subtle transition-colors hover:bg-[var(--surface-3)] hover:text-ink"
                  :aria-label="passwordVisible ? '隐藏密码' : '显示密码'"
                  @click="passwordVisible = !passwordVisible"
                >
                  <EyeOff v-if="passwordVisible" :size="16" />
                  <Eye v-else :size="16" />
                </button>
              </div>
            </div>

            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-2">
                <Checkbox id="login-remember" v-model="rememberMe" data-testid="login-remember" :disabled="submitting" />
                <Label for="login-remember" class="text-[12px] font-400 text-muted">记住我</Label>
              </div>
              <span class="text-[11px] text-subtle">忘记密码请联系管理员</span>
            </div>

            <p
              v-if="inlineError"
              role="alert"
              class="m-0 rounded-[6px] border border-[#efbfc1] bg-danger-soft px-3 py-2 text-[12px] leading-5 text-danger"
            >
              {{ inlineError }}
            </p>

            <Button type="submit" class="mt-1 h-11 w-full justify-center" :disabled="submitting">
              <LoaderCircle v-if="submitting" :size="15" class="animate-spin" />
              <span>{{ submitting ? '登录中' : '登录' }}</span>
            </Button>
          </form>

          <div class="my-6 flex items-center gap-3 text-[11px] text-subtle">
            <span class="h-px flex-1 bg-line" />
            <span>或</span>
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
              <span class="flex h-4 w-4 items-center justify-center rounded-[3px] border border-line text-[10px] font-700 text-[#4285f4]">G</span>
              使用 Google 登录
            </Button>
            <Button
              variant="outline"
              type="button"
              data-testid="login-github"
              class="h-10 w-full justify-center gap-2"
              disabled
            >
              <Github :size="15" />
              使用 GitHub 登录
            </Button>
          </div>

          <div class="mt-7 flex items-center justify-center gap-1 text-[12px] text-muted">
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
          <p class="mb-0 mt-5 text-center text-[11px] leading-5 text-subtle">
            账号由管理员统一创建。
          </p>
        </section>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Button, Checkbox, Input, Label } from '@ai-reflow/ui'
import {
  Eye,
  EyeOff,
  Github,
  LockKeyhole,
  LoaderCircle,
  Sparkles,
  UserRound,
} from 'lucide-vue-next'
import { useAuthStore } from '@/stores'
import {
  loginErrorMessage,
  passwordValidationMessage,
  safeRedirect,
} from './loginPage'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const userNo = ref('')
const password = ref('')
const passwordVisible = ref(false)
const rememberMe = ref(false)
const submitting = ref(false)
const error = ref('')

const inlineError = computed(() => error.value)

const REMEMBERED_USER_NO_KEY = 'reflow.login.userNo'
const LEGACY_USERNAME_KEY = 'reflow.login.username'

onMounted(() => {
  localStorage.removeItem(LEGACY_USERNAME_KEY)
  const remembered = localStorage.getItem(REMEMBERED_USER_NO_KEY)
  if (remembered) {
    userNo.value = remembered
    rememberMe.value = true
  }
})

async function submit() {
  error.value = ''
  if (!userNo.value.trim()) {
    error.value = '请输入工号。'
    return
  }
  const passwordError = passwordValidationMessage(password.value)
  if (passwordError) {
    error.value = passwordError
    return
  }

  submitting.value = true
  try {
    await auth.login(userNo.value.trim(), password.value)
    if (rememberMe.value) {
      localStorage.setItem(REMEMBERED_USER_NO_KEY, userNo.value.trim())
    } else {
      localStorage.removeItem(REMEMBERED_USER_NO_KEY)
    }
    await router.replace(safeRedirect(route.query.redirect))
  } catch (loginError) {
    error.value = loginErrorMessage(loginError)
  } finally {
    submitting.value = false
  }
}
</script>
