import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ensureDifyPluginInstalled,
  executeDifyPluginRuntime,
} from '../../packages/platform/src/dify-plugin-runtime'

const ENV = {
  PLUGIN_DAEMON_URL: 'http://127.0.0.1:5002',
  PLUGIN_DAEMON_KEY: 'test-key',
  PLUGIN_DAEMON_TENANT_ID: '018f0000-0000-7000-8000-000000000001',
}

const EXECUTION = {
  protocol: 'daemon' as const,
  pluginId: 'langgenius/email',
  provider: 'email',
  toolName: 'send_mail',
  credentialType: 'api-key',
  pluginUniqueIdentifier: 'langgenius/email:0.0.18@abc',
}

function sse(body: unknown) {
  return new Response(`data: ${JSON.stringify(body)}\n\n`, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  })
}

test('daemon 调用携带凭据并解析 SSE 响应', async () => {
  let captured: { url: string; init: RequestInit } | undefined
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
    captured = { url: String(input), init: init! }
    return sse({
      code: 0,
      message: 'success',
      data: { type: 'text', message: { text: 'sent' }, meta: null },
    })
  }
  const result = await executeDifyPluginRuntime({
    execution: EXECUTION,
    arguments: { subject: 'hi' },
    credentials: { email_password: 'secret-value' },
    env: ENV,
    fetchImpl,
  })

  assert.equal(
    captured?.url,
    'http://127.0.0.1:5002/plugin/018f0000-0000-7000-8000-000000000001/dispatch/tool/invoke',
  )
  const headers = captured!.init.headers as Record<string, string>
  assert.equal(headers['X-Api-Key'], 'test-key')
  assert.equal(headers['X-Plugin-ID'], 'langgenius/email')
  const body = JSON.parse(String(captured!.init.body))
  assert.equal(body.tenant_id, '018f0000-0000-7000-8000-000000000001')
  assert.equal(body.data.provider, 'email')
  assert.equal(body.data.tool, 'send_mail')
  assert.equal(body.data.credential_type, 'api-key')
  assert.equal(body.data.credentials.email_password, 'secret-value')
  assert.deepEqual(body.data.tool_parameters, { subject: 'hi' })
  assert.equal(result.text, 'sent')
  assert.equal(result.type, 'text')
})

test('daemon 业务失败转成可读错误且不泄露凭据', async () => {
  const fetchImpl = async () =>
    sse({
      code: -500,
      message: JSON.stringify({
        message: 'Failed to send email: connection refused',
        error_type: 'PluginInvokeError',
      }),
      data: null,
    })

  await assert.rejects(
    executeDifyPluginRuntime({
      execution: EXECUTION,
      arguments: {},
      credentials: { email_password: 'super-secret-token' },
      env: ENV,
      fetchImpl,
    }),
    (error: unknown) => {
      const typed = error as { code?: string; message?: string }
      assert.equal(typed.code, 'PLUGIN_RUNTIME_INVOKE_FAILED')
      assert.match(String(typed.message), /connection refused/)
      assert.doesNotMatch(String(typed.message), /super-secret-token/)
      return true
    },
  )
})

test('daemon 冷启动未就绪时重试一次', async () => {
  let calls = 0
  const fetchImpl = async () => {
    calls += 1
    if (calls === 1) {
      return sse({
        code: -500,
        message: JSON.stringify({
          message: 'no available node, plugin runtime not found',
          error_type: 'PluginDaemonInternalServerError',
        }),
        data: null,
      })
    }
    return sse({ code: 0, message: 'success', data: { type: 'text', message: { text: 'ok' } } })
  }

  const result = await executeDifyPluginRuntime({
    execution: EXECUTION,
    arguments: {},
    credentials: {},
    env: ENV,
    fetchImpl,
    retryDelayMs: 0,
  })

  assert.equal(calls, 2)
  assert.equal(result.text, 'ok')
})

test('未配置 daemon 时返回明确错误', async () => {
  await assert.rejects(
    executeDifyPluginRuntime({
      execution: EXECUTION,
      arguments: {},
      credentials: {},
      env: {},
    }),
    (error: unknown) => {
      assert.equal((error as { code?: string }).code, 'PLUGIN_RUNTIME_NOT_CONFIGURED')
      return true
    },
  )
})

test('缺少 provider 或工具名时拒绝调用', async () => {
  await assert.rejects(
    executeDifyPluginRuntime({
      execution: { ...EXECUTION, provider: '' },
      arguments: {},
      credentials: {},
      env: ENV,
    }),
    (error: unknown) => {
      assert.equal((error as { code?: string }).code, 'PLUGIN_EXECUTION_INVALID')
      return true
    },
  )
})

test('运行时已安装同插件时跳过上传', async () => {
  const calls: string[] = []
  const fetchImpl = async (input: string | URL | Request) => {
    calls.push(String(input))
    return new Response(JSON.stringify({
      code: 0,
      data: {
        list: [
          {
            plugin_id: 'langgenius/email',
            plugin_unique_identifier: 'langgenius/email:0.0.18@abc',
          },
        ],
        total: 1,
      },
    }))
  }

  const result = await ensureDifyPluginInstalled({
    packageBytes: new Uint8Array([1, 2, 3]),
    pluginId: 'langgenius/email',
    env: ENV,
    fetchImpl,
  })

  assert.equal(result.alreadyPresent, true)
  assert.equal(calls.length, 1)
})

test('运行时空缺时上传并等待安装任务完成', async () => {
  const calls: string[] = []
  let taskPolls = 0
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    calls.push(url)
    if (url.includes('/management/list')) {
      return new Response(JSON.stringify({ code: 0, data: { list: [], total: 0 } }))
    }
    if (url.includes('/install/upload/package')) {
      return new Response(JSON.stringify({
        code: 0,
        unique_identifier: 'langgenius/email:0.0.18@abc',
      }))
    }
    if (url.includes('/install/identifiers')) {
      return new Response(JSON.stringify({
        code: 0,
        data: { all_installed: false, task_id: 'task-1' },
      }))
    }
    if (url.includes('/install/tasks/task-1')) {
      taskPolls += 1
      return new Response(JSON.stringify({
        code: 0,
        data: { id: 'task-1', status: taskPolls > 1 ? 'success' : 'running' },
      }))
    }
    throw new Error(`unexpected url ${url}`)
  }

  const result = await ensureDifyPluginInstalled({
    packageBytes: new Uint8Array([1, 2, 3]),
    pluginId: 'langgenius/email',
    packageIdentifier: 'langgenius/email:0.0.18@abc',
    env: ENV,
    fetchImpl,
    pollIntervalMs: 0,
    timeoutMs: 5_000,
  })

  assert.equal(result.installed, true)
  assert.equal(result.alreadyPresent, false)
  assert.equal(taskPolls, 2)
  const uploadCall = calls.find((url) => url.includes('/install/upload/package'))
  assert.ok(uploadCall)
})

test('运行时安装任务失败时抛错', async () => {
  const fetchImpl = async (input: string | URL | Request) => {
    const url = String(input)
    if (url.includes('/management/list')) {
      return new Response(JSON.stringify({ code: 0, data: { list: [], total: 0 } }))
    }
    if (url.includes('/install/upload/package')) {
      return new Response(JSON.stringify({
        code: 0,
        unique_identifier: 'langgenius/email:0.0.18@abc',
      }))
    }
    if (url.includes('/install/identifiers')) {
      return new Response(JSON.stringify({
        code: 0,
        data: { all_installed: false, task_id: 'task-2' },
      }))
    }
    return new Response(JSON.stringify({
      code: 0,
      data: { id: 'task-2', status: 'failed' },
    }))
  }

  await assert.rejects(
    ensureDifyPluginInstalled({
      packageBytes: new Uint8Array([1, 2, 3]),
      pluginId: 'langgenius/email',
      env: ENV,
      fetchImpl,
      pollIntervalMs: 0,
      timeoutMs: 5_000,
    }),
    (error: unknown) => {
      assert.equal((error as { code?: string }).code, 'PLUGIN_RUNTIME_INSTALL_FAILED')
      return true
    },
  )
})
