import { hostname } from 'node:os'
import { parseArgs } from 'node:util'
import { LocalRunnerApi } from './api'
import {
  defaultRunnerWorkspace,
  loadRunnerConfig,
  saveRunnerConfig,
} from './config'
import {
  discoverInstalledBins,
  runnerCapabilities,
} from './executor'
import { RUNNER_VERSION, startRunner } from './runner'

const parsed = parseArgs({
  allowPositionals: true,
  options: {
    'api-url': { type: 'string' },
    code: { type: 'string' },
    name: { type: 'string' },
    workspace: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
})
const command = parsed.positionals[0] ?? 'help'

try {
  if (parsed.values.help || command === 'help') {
    printHelp()
  } else if (command === 'pair') {
    await pair()
  } else if (command === 'start') {
    await start()
  } else if (command === 'status') {
    await status()
  } else {
    throw new Error(`未知命令：${command}`)
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}

async function pair() {
  const code = parsed.values.code?.trim()
  if (!code) throw new Error('pair 需要 --code。')
  const apiUrl =
    parsed.values['api-url']
    ?? process.env.AI_REFLOW_API_URL
    ?? 'http://localhost:3000'
  const name = parsed.values.name?.trim() || hostname()
  const workspace =
    parsed.values.workspace
    ?? defaultRunnerWorkspace()
  const api = new LocalRunnerApi(apiUrl)
  const result = await api.pair({
    code,
    name,
    capabilities: runnerCapabilities([], RUNNER_VERSION),
  })
  const path = await saveRunnerConfig({
    apiUrl,
    runnerId: result.runnerId,
    token: result.token,
    name,
    workspace,
  })
  console.log(`本机 Runner 已配对：${result.runnerId}`)
  console.log(`配置已保存：${path}`)
}

async function start() {
  const config = await loadRunnerConfig()
  const controller = new AbortController()
  process.once('SIGINT', () => controller.abort())
  process.once('SIGTERM', () => controller.abort())
  await startRunner(config, { signal: controller.signal })
}

async function status() {
  const config = await loadRunnerConfig()
  const api = new LocalRunnerApi(config.apiUrl, config.token)
  const heartbeat = await api.heartbeat(
    runnerCapabilities([], RUNNER_VERSION),
  )
  const installedBins = await discoverInstalledBins([...new Set([
    ...heartbeat.allowedBins,
    ...(heartbeat.declaredBins ?? []),
  ])])
  await api.heartbeat(runnerCapabilities(installedBins, RUNNER_VERSION))
  console.log(`Runner：${config.runnerId}`)
  console.log(`名称：${config.name}`)
  console.log(`API：${config.apiUrl}`)
  console.log(`工作目录：${config.workspace}`)
  console.log(
    `已授权二进制：${
      heartbeat.allowedBins.length
        ? heartbeat.allowedBins.join(', ')
        : '无'
    }`,
  )
  console.log(
    `当前可用：${
      installedBins.length ? installedBins.join(', ') : '无'
    }`,
  )
}

function printHelp() {
  console.log([
    'AI Reflow 本机 Runner',
    '',
    '用法：',
    '  pnpm --filter @ai-reflow/local-runner pair -- --code <配对码> --api-url http://localhost:3000',
    '  pnpm --filter @ai-reflow/local-runner start',
    '  pnpm --filter @ai-reflow/local-runner status',
    '',
    '可选参数：',
    '  --name <名称>          设备名称，默认使用主机名',
    '  --workspace <目录>     技能工作目录',
  ].join('\n'))
}
