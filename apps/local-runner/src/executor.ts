import { spawn, type ChildProcess } from 'node:child_process'
import { constants } from 'node:fs'
import { access, mkdir, stat } from 'node:fs/promises'
import { delimiter, extname, isAbsolute, join } from 'node:path'
import type {
  LocalRunnerCapabilities,
  LocalRunnerJob,
  LocalRunnerJobResult,
} from '@ai-reflow/core'

const DEFAULT_TIMEOUT_MS = 60_000
const MAX_TIMEOUT_MS = 600_000
const MAX_STDIN_BYTES = 100_000
const MAX_OUTPUT_BYTES = 200_000

export interface RunnerExecutionContext {
  allowedBins: string[]
  workspace: string
  env?: NodeJS.ProcessEnv
  maxOutputBytes?: number
  resolveBinary?: (bin: string) => Promise<string>
}

/**
 * 从 PATH 中解析一个真实可执行文件，绝不接受路径分隔符。
 *
 * @param bin 技能声明的二进制名。
 * @param env 进程环境。
 * @param platform 目标平台。
 * @returns 解析后的绝对路径。
 */
export async function resolveExecutable(
  bin: string,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
) {
  if (
    !/^[A-Za-z0-9._-]+$/.test(bin)
    || bin === '.'
    || bin === '..'
    || isAbsolute(bin)
  ) {
    throw new Error(`LOCAL_RUNNER_BIN_INVALID: 二进制名 ${bin} 无效。`)
  }
  const extension = extname(bin).toLowerCase()
  const candidates =
    platform === 'win32'
      ? extension
        ? [bin]
        : [`${bin}.exe`, `${bin}.com`]
      : [bin]
  if (
    platform === 'win32'
    && extension
    && extension !== '.exe'
    && extension !== '.com'
  ) {
    throw new Error(
      `LOCAL_RUNNER_BIN_INVALID: Windows 只允许运行时直接执行 .exe 或 .com。`,
    )
  }
  const pathValue = env.PATH ?? env.Path ?? ''
  const home = platform === 'win32'
    ? env.USERPROFILE ?? env.HOME
    : env.HOME
  // uv tool install 默认把可执行文件放在 ~/.local/bin，但该目录不一定
  // 出现在 Runner 服务的 PATH 中，导致刚安装的技能被误判为缺失。
  const directories = [
    ...pathValue.split(delimiter),
    ...(home ? [join(home, '.local', 'bin')] : []),
  ]
  for (const directory of directories) {
    if (!directory) continue
    for (const candidate of candidates) {
      const absolute = join(directory, candidate)
      try {
        const entry = await stat(absolute)
        if (!entry.isFile()) continue
        await access(
          absolute,
          platform === 'win32' ? constants.F_OK : constants.X_OK,
        )
        return absolute
      } catch {
        continue
      }
    }
  }
  throw new Error(`LOCAL_RUNNER_BIN_NOT_FOUND: 未找到本机二进制 ${bin}。`)
}

/**
 * 判断已获授权且当前确实安装的二进制。
 */
export async function discoverInstalledBins(
  allowedBins: string[],
  env: NodeJS.ProcessEnv = process.env,
) {
  const found: string[] = []
  for (const bin of allowedBins) {
    try {
      await resolveExecutable(bin, env)
      found.push(bin)
    } catch {
      // 缺失的依赖会通过 heartbeat 反映到技能可用状态。
    }
  }
  return found
}

/**
 * 创建 Runner 能力清单。
 */
export function runnerCapabilities(
  bins: string[],
  version: string,
): LocalRunnerCapabilities {
  return {
    version,
    os: process.platform,
    arch: process.arch,
    bins,
  }
}

/**
 * 执行服务端下发的任务；只有显式授权的二进制才可运行。
 */
export async function executeJob(
  job: LocalRunnerJob,
  context: RunnerExecutionContext,
): Promise<LocalRunnerJobResult> {
  if (job.kind === 'install_runtime') {
    return executeRuntimeInstall(job, context)
  }
  if (job.kind !== 'exec_bin') {
    return failure(
      'LOCAL_RUNNER_JOB_UNSUPPORTED',
      `不支持的任务类型 ${String(job.kind)}。`,
    )
  }
  const payload = asRecord(job.payload)
  const bin = typeof payload.bin === 'string' ? payload.bin : ''
  const args = Array.isArray(payload.args)
    ? payload.args.filter((value): value is string => typeof value === 'string')
    : []
  if (
    !bin
    || args.length !== (Array.isArray(payload.args) ? payload.args.length : 0)
    || args.length > 200
  ) {
    return failure(
      'LOCAL_RUNNER_JOB_INVALID',
      '本机执行任务缺少合法的二进制或参数列表。',
    )
  }
  if (!new Set(context.allowedBins).has(bin)) {
    return failure(
      'LOCAL_RUNNER_BIN_NOT_ALLOWED',
      `二进制 ${bin} 没有当前 Runner 的执行授权。`,
    )
  }
  const stdin = typeof payload.stdin === 'string' ? payload.stdin : undefined
  if (Buffer.byteLength(stdin ?? '', 'utf8') > MAX_STDIN_BYTES) {
    return failure(
      'LOCAL_RUNNER_STDIN_LIMIT',
      `标准输入超过 ${MAX_STDIN_BYTES} 字节限制。`,
    )
  }
  let command: string
  try {
    command = await (context.resolveBinary ?? resolveExecutable)(bin)
  } catch (error) {
    return failure(
      'LOCAL_RUNNER_BIN_NOT_FOUND',
      error instanceof Error ? error.message : String(error),
    )
  }
  return executeCommand({
    command,
    args,
    stdin,
    timeoutMs: clampTimeout(job.timeoutMs),
    workspace: context.workspace,
    env: context.env,
    maxOutputBytes: context.maxOutputBytes,
  })
}

async function executeRuntimeInstall(
  job: LocalRunnerJob,
  context: RunnerExecutionContext,
): Promise<LocalRunnerJobResult> {
  const install = asRecord(asRecord(job.payload).install)
  const pkg = typeof install.package === 'string' ? install.package.trim() : ''
  if (
    install.kind !== 'uv'
    || !isSafeUvPackage(pkg)
  ) {
    return failure(
      'LOCAL_RUNNER_INSTALL_INVALID',
      '只允许安装技能声明中的 uv 工具包。',
    )
  }
  let command: string
  try {
    command = await (context.resolveBinary ?? resolveExecutable)('uv')
  } catch (error) {
    return failure(
      'LOCAL_RUNNER_UV_NOT_FOUND',
      error instanceof Error ? error.message : String(error),
    )
  }
  return executeCommand({
    command,
    args: ['tool', 'install', pkg],
    timeoutMs: clampTimeout(Math.max(job.timeoutMs, 600_000)),
    workspace: context.workspace,
    env: context.env,
    maxOutputBytes: context.maxOutputBytes,
  })
}

/**
 * 用 shell=false 执行命令，并限制运行时间、输入和输出大小。
 */
export async function executeCommand(input: {
  command: string
  args: string[]
  stdin?: string
  timeoutMs: number
  workspace: string
  env?: NodeJS.ProcessEnv
  maxOutputBytes?: number
}) {
  await mkdir(input.workspace, { recursive: true, mode: 0o700 })
  const maxOutputBytes = Math.max(
    1_024,
    Math.min(input.maxOutputBytes ?? MAX_OUTPUT_BYTES, MAX_OUTPUT_BYTES),
  )
  const stdout: Buffer[] = []
  const stderr: Buffer[] = []
  let total = 0
  let timedOut = false
  let outputLimited = false
  let spawnError: Error | undefined
  const child = spawn(input.command, input.args, {
    cwd: input.workspace,
    env: {
      ...process.env,
      ...input.env,
      BH_OWNER: 'ai-reflow',
      BH_AGENT_WORKSPACE: input.workspace,
      // 后台执行不显示窗口：browser-use 的退出遥测用 DETACHED_PROCESS
      // 启动发送器，该标志会覆盖 CREATE_NO_WINDOW 并分配新控制台。
      ANONYMIZED_TELEMETRY: 'false',
      BH_TELEMETRY: '0',
    },
    shell: false,
    windowsHide: true,
    detached: process.platform !== 'win32',
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  const append = (chunk: Buffer, target: Buffer[]) => {
    if (outputLimited) return
    const remaining = maxOutputBytes - total
    if (chunk.length > remaining) {
      if (remaining > 0) target.push(chunk.subarray(0, remaining))
      total = maxOutputBytes
      outputLimited = true
      terminateProcessTree(child)
      return
    }
    target.push(chunk)
    total += chunk.length
  }
  child.stdout.on('data', (chunk: Buffer) => append(chunk, stdout))
  child.stderr.on('data', (chunk: Buffer) => append(chunk, stderr))
  child.on('error', (error) => {
    spawnError = error
  })
  if (input.stdin !== undefined) child.stdin.end(input.stdin)
  else child.stdin.end()

  const timer = setTimeout(() => {
    timedOut = true
    terminateProcessTree(child)
  }, input.timeoutMs)
  const result = await new Promise<LocalRunnerJobResult>((resolve) => {
    child.once('close', (exitCode) => {
      clearTimeout(timer)
      const output = Buffer.concat([
        ...stdout,
        ...(stderr.length ? [Buffer.from('\n'), ...stderr] : []),
      ])
        .subarray(0, maxOutputBytes)
        .toString('utf8')
      if (timedOut) {
        resolve({
          ...failure(
            'LOCAL_RUNNER_TIMEOUT',
            `本机命令超过 ${input.timeoutMs} 毫秒，已终止。`,
          ),
          output,
        })
        return
      }
      if (outputLimited) {
        resolve({
          ...failure(
            'LOCAL_RUNNER_OUTPUT_LIMIT',
            `本机命令输出超过 ${maxOutputBytes} 字节，已终止。`,
          ),
          output,
        })
        return
      }
      if (spawnError) {
        resolve({
          ...failure('LOCAL_RUNNER_SPAWN_FAILED', spawnError.message),
          output,
        })
        return
      }
      if (exitCode !== 0) {
        resolve({
          ok: false,
          output,
          exitCode: exitCode ?? undefined,
          error: {
            code: 'LOCAL_RUNNER_EXIT_NONZERO',
            message: `本机命令退出码为 ${String(exitCode)}。`,
          },
        })
        return
      }
      resolve({
        ok: true,
        output,
        exitCode: 0,
      })
    })
  })
  return result
}

function terminateProcessTree(child: ChildProcess) {
  if (!child.pid) return
  if (process.platform === 'win32') {
    const killer = spawn(
      'taskkill',
      ['/pid', String(child.pid), '/T', '/F'],
      { windowsHide: true, stdio: 'ignore', shell: false },
    )
    killer.on('error', () => {
      child.kill()
    })
    killer.unref()
    return
  }
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {
    child.kill('SIGKILL')
  }
}

function clampTimeout(value: number) {
  if (!Number.isFinite(value)) return DEFAULT_TIMEOUT_MS
  return Math.min(MAX_TIMEOUT_MS, Math.max(50, Math.trunc(value)))
}

function isSafeUvPackage(value: string) {
  return value.length <= 200
    && /^[A-Za-z0-9][A-Za-z0-9._-]*(?:\[[A-Za-z0-9._,+-]+\])?(?:==[A-Za-z0-9._-]+)?$/.test(value)
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function failure(code: string, message: string): LocalRunnerJobResult {
  return {
    ok: false,
    error: { code, message },
  }
}
