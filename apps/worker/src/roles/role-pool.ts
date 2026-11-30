export interface PollDelayOptions {
  pollIntervalMs: number
  maxPollIntervalMs?: number
  jitterRatio?: number
  random?: () => number
}

export interface RolePoolOptions<Job> extends PollDelayOptions {
  concurrency: number
  fastPollers?: number
  signal: AbortSignal
  claim(): Promise<Job | null>
  execute(job: Job): Promise<void>
  onError?(error: unknown, phase: 'claim' | 'execute'): void
  sleep?(milliseconds: number, signal: AbortSignal): Promise<void>
}

/**
 * 计算下一次空闲轮询的间隔，并在上限内加入抖动。
 * @param previousDelayMs 上一次轮询间隔。
 * @param options 轮询基础配置。
 * @returns 下一次轮询间隔。
 */
export function nextPollDelay(
  previousDelayMs: number,
  options: PollDelayOptions,
) {
  const base = Math.max(1, Math.floor(options.pollIntervalMs))
  const maximum = Math.max(
    base,
    Math.floor(options.maxPollIntervalMs ?? 5_000),
  )
  const jitter = Math.min(
    1,
    Math.max(0, options.jitterRatio ?? 0.2),
  )
  const expected = Math.min(
    maximum,
    Math.max(base, Math.floor(previousDelayMs * 2)),
  )
  const factor =
    1 + ((options.random ?? Math.random)() * 2 - 1) * jitter
  return Math.min(
    maximum,
    Math.max(base, Math.round(expected * factor)),
  )
}

/**
 * 以固定并发运行一个 worker 角色，停止时等待在途任务结束。
 * @param options 角色领取与执行函数。
 */
export async function runRolePool<Job>(options: RolePoolOptions<Job>) {
  const concurrency = Math.max(1, Math.floor(options.concurrency))
  const baseDelay = Math.max(1, Math.floor(options.pollIntervalMs))
  const fastPollers = Math.min(
    concurrency,
    Math.max(0, Math.floor(options.fastPollers ?? 1)),
  )
  const wait = options.sleep ?? delay
  const workers = Array.from({ length: concurrency }, async (_value, index) => {
    const usesBackoff = index >= fastPollers
    let idleDelay = baseDelay
    while (!options.signal.aborted) {
      let job: Job | null
      try {
        job = await options.claim()
      } catch (error) {
        options.onError?.(error, 'claim')
        await wait(usesBackoff ? idleDelay : baseDelay, options.signal)
        if (usesBackoff) {
          idleDelay = nextPollDelay(idleDelay, options)
        }
        continue
      }
      if (!job) {
        await wait(usesBackoff ? idleDelay : baseDelay, options.signal)
        if (usesBackoff) {
          idleDelay = nextPollDelay(idleDelay, options)
        }
        continue
      }
      idleDelay = baseDelay
      try {
        await options.execute(job)
      } catch (error) {
        options.onError?.(error, 'execute')
      }
    }
  })
  await Promise.all(workers)
}

function delay(milliseconds: number, signal: AbortSignal) {
  if (signal.aborted) return Promise.resolve()
  return new Promise<void>((resolve) => {
    const timer = setTimeout(done, milliseconds)
    signal.addEventListener('abort', done, { once: true })

    function done() {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
  })
}
