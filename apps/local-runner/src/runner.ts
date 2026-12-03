import { mkdir } from 'node:fs/promises'
import type { LocalRunnerJobResult } from '@ai-reflow/core'
import { LocalRunnerApi } from './api'
import type { RunnerConfig } from './config'
import {
  discoverInstalledBins,
  executeJob,
  runnerCapabilities,
} from './executor'

export const RUNNER_VERSION = '0.1.0'

/**
 * 持续心跳、领取并执行任务，直到收到取消信号。
 */
export async function startRunner(
  config: RunnerConfig,
  input: {
    signal?: AbortSignal
    logger?: (message: string) => void
    pollIntervalMs?: number
  } = {},
) {
  const api = new LocalRunnerApi(config.apiUrl, config.token)
  const logger = input.logger ?? console.log
  let allowedBins: string[] = []
  let knownBins: string[] = []
  await mkdir(config.workspace, { recursive: true, mode: 0o700 })
  logger(`本机 Runner ${config.runnerId} 已启动。`)

  while (!input.signal?.aborted) {
    try {
      const installedBins = await discoverInstalledBins(knownBins)
      const heartbeat = await api.heartbeat(
        runnerCapabilities(installedBins, RUNNER_VERSION),
      )
      // 已授权列表用于执行，声明列表只用于探测是否已安装。
      allowedBins = heartbeat.allowedBins ?? []
      knownBins = [...new Set([
        ...allowedBins,
        ...(heartbeat.declaredBins ?? []),
      ])]
      const job = await api.claim()
      if (job) {
        logger(`执行本机任务 ${job.id}（${job.kind}）。`)
        let result: LocalRunnerJobResult
        try {
          result = await executeJob(job, {
            allowedBins,
            workspace: config.workspace,
          })
        } catch (error) {
          result = {
            ok: false,
            error: {
              code: 'LOCAL_RUNNER_EXECUTION_FAILED',
              message: error instanceof Error ? error.message : String(error),
            },
          }
        }
        await api.complete(job.id, result)
        logger(
          result.ok
            ? `本机任务 ${job.id} 已完成。`
            : `本机任务 ${job.id} 失败：${result.error?.code ?? 'UNKNOWN'}。`,
        )
        continue
      }
    } catch (error) {
      logger(
        `Runner 轮询失败：${
          error instanceof Error ? error.message : String(error)
        }`,
      )
    }
    await delay(input.pollIntervalMs ?? 1_500, input.signal)
  }
}

function delay(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal?.aborted) {
      resolve()
      return
    }
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      resolve()
    }, { once: true })
  })
}
