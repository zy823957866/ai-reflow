import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export interface RunnerConfig {
  apiUrl: string
  runnerId: string
  token: string
  name: string
  workspace: string
}

/**
 * 返回本机 Runner 默认配置文件路径。
 *
 * @param home 用户目录。
 * @returns 配置文件绝对路径。
 */
export function runnerConfigPath(home = homedir()) {
  return join(home, '.ai-reflow', 'local-runner.json')
}

/**
 * 返回默认技能工作目录。
 *
 * @param home 用户目录。
 * @returns 工作目录绝对路径。
 */
export function defaultRunnerWorkspace(home = homedir()) {
  return join(home, '.ai-reflow', 'workspace')
}

/**
 * 保存配对凭据，并尽力把文件限制为当前用户可读写。
 *
 * @param config Runner 配置。
 * @param home 用户目录。
 * @returns 配置文件路径。
 */
export async function saveRunnerConfig(
  config: RunnerConfig,
  home = homedir(),
) {
  assertRunnerConfig(config)
  const path = runnerConfigPath(home)
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  await chmod(dirname(path), 0o700).catch(() => undefined)
  await writeFile(path, `${JSON.stringify(config, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  })
  await chmod(path, 0o600).catch(() => undefined)
  return path
}

/**
 * 读取并校验 Runner 配置。
 *
 * @param home 用户目录。
 * @returns 已校验的 Runner 配置。
 */
export async function loadRunnerConfig(home = homedir()): Promise<RunnerConfig> {
  let value: unknown
  try {
    value = JSON.parse(await readFile(runnerConfigPath(home), 'utf8'))
  } catch (error) {
    throw new Error(
      `LOCAL_RUNNER_CONFIG_INVALID: 无法读取 Runner 配置：${
        error instanceof Error ? error.message : String(error)
      }`,
    )
  }
  assertRunnerConfig(value)
  return value
}

function assertRunnerConfig(value: unknown): asserts value is RunnerConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('LOCAL_RUNNER_CONFIG_INVALID: 配置必须是对象。')
  }
  const record = value as Record<string, unknown>
  const apiUrl = typeof record.apiUrl === 'string' ? record.apiUrl : ''
  let parsed: URL
  try {
    parsed = new URL(apiUrl)
  } catch {
    throw new Error('LOCAL_RUNNER_CONFIG_INVALID: API 地址无效。')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('LOCAL_RUNNER_CONFIG_INVALID: API 地址必须使用 HTTP 或 HTTPS。')
  }
  if (
    typeof record.token !== 'string'
    || !/^lr_[A-Za-z0-9_-]{20,}$/.test(record.token)
  ) {
    throw new Error('LOCAL_RUNNER_CONFIG_INVALID: Runner token 无效。')
  }
  if (
    typeof record.runnerId !== 'string'
    || !/^lrn_[A-Za-z0-9_-]+$/.test(record.runnerId)
  ) {
    throw new Error('LOCAL_RUNNER_CONFIG_INVALID: Runner 标识无效。')
  }
  if (typeof record.name !== 'string' || !record.name.trim()) {
    throw new Error('LOCAL_RUNNER_CONFIG_INVALID: Runner 名称不能为空。')
  }
  if (typeof record.workspace !== 'string' || !record.workspace.trim()) {
    throw new Error('LOCAL_RUNNER_CONFIG_INVALID: 工作目录不能为空。')
  }
}
