import assert from 'node:assert/strict'
import test from 'node:test'
import {
  normalizePluginMethods,
  type PluginMethodDefinition,
} from '@ai-reflow/core'
import { executePluginMethod } from '../../packages/platform/src/plugin-executor'

const AMAP_EXECUTION = {
  protocol: 'http' as const,
  adapter: 'amap-weather',
  method: 'GET',
  url: 'https://restapi.amap.com/v3/weather/weatherInfo',
  query: {
    key: '{{ credentials.AMAP_WEB_KEY }}',
    city: '{{ arguments.adcode }}',
    extensions: 'base',
  },
  outputMode: 'live',
}

const FEISHU_EXECUTION = {
  protocol: 'http' as const,
  adapter: 'dify-feishu-document',
  operation: 'search_documents',
  method: 'POST',
  url: 'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal',
  credentialRefs: [
    '{{ credentials.app_id }}',
    '{{ credentials.app_secret }}',
  ],
}

function amapMethod(
  overrides: Record<string, unknown> = {},
): PluginMethodDefinition {
  return normalizePluginMethods({
    methods: [
      {
        id: 'weather_live',
        title: '实时天气',
        inputSchema: {
          type: 'object',
          required: ['adcode'],
          properties: {
            adcode: { type: 'string' },
          },
        },
        execution: {
          ...AMAP_EXECUTION,
          ...overrides,
        },
      },
    ],
  })[0]!
}

function feishuMethod(
  operation = 'search_documents',
  overrides: Record<string, unknown> = {},
): PluginMethodDefinition {
  return normalizePluginMethods({
    methods: [
      {
        id: operation,
        title: operation,
        inputSchema: {
          type: 'object',
          properties: {},
        },
        execution: {
          ...FEISHU_EXECUTION,
          operation,
          ...overrides,
        },
      },
    ],
  })[0]!
}

test('Feishu adapter exchanges app credentials before calling the document API', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const result = await executePluginMethod({
    method: feishuMethod(),
    arguments: { query: '季度规划' },
    credentials: {
      app_id: 'cli_test',
      app_secret: 'app-secret-value',
    },
    allowedHosts: ['open.feishu.cn'],
    lookupImpl: async () => [{ address: '1.1.1.1', family: 4 }],
    fetchImpl: async (input, init) => {
      const url = String(input)
      calls.push({ url, init })
      if (url.endsWith('/open-apis/auth/v3/tenant_access_token/internal')) {
        return new Response(JSON.stringify({
          code: 0,
          tenant_access_token: 'tenant-token',
          expire: 7200,
        }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({
        code: 0,
        data: {
          res_units: [{
            title_highlighted: '<em>季度</em>规划',
            summary_highlighted: '目标与进度',
            result_meta: {
              doc_types: 'DOCX',
              token: 'doccn_demo',
              url: 'https://example.feishu.cn/docx/doccn_demo',
              owner_name: '张三',
              update_time: 1700000000,
            },
          }],
          total: 1,
          has_more: false,
          page_token: '',
        },
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })

  assert.equal(calls.length, 2)
  assert.equal(
    calls[1]?.url,
    'https://open.feishu.cn/open-apis/search/v2/doc_wiki/search',
  )
  assert.equal(
    (calls[1]?.init?.headers as Record<string, string>).Authorization,
    'Bearer tenant-token',
  )
  assert.deepEqual(result, {
    items: [{
      title: '季度规划',
      summary: '目标与进度',
      type: 'DOCX',
      token: 'doccn_demo',
      url: 'https://example.feishu.cn/docx/doccn_demo',
      owner: '张三',
      update_time: 1700000000,
    }],
    total: 1,
    has_more: false,
    page_token: '',
  })
})

test('Feishu list folder clamps page size and resolves folder links', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const result = await executePluginMethod({
    method: feishuMethod('list_folder'),
    arguments: {
      folder_token: 'https://example.feishu.cn/drive/folder/fld_demo',
      page_size: 999,
    },
    credentials: {
      app_id: 'cli_folder',
      app_secret: 'folder-secret',
    },
    allowedHosts: ['open.feishu.cn'],
    lookupImpl: async () => [{ address: '1.1.1.1', family: 4 }],
    fetchImpl: async (input, init) => {
      const url = String(input)
      calls.push({ url, init })
      if (url.endsWith('/open-apis/auth/v3/tenant_access_token/internal')) {
        return new Response(JSON.stringify({
          code: 0,
          tenant_access_token: 'folder-token',
        }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({
        code: 0,
        data: {
          files: [{
            name: '季度规划',
            token: 'doccn_folder',
            type: 'docx',
          }],
          has_more: false,
          next_page_token: '',
        },
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })

  const url = new URL(calls[1]!.url)
  assert.equal(url.pathname, '/open-apis/drive/v1/files')
  assert.equal(url.searchParams.get('folder_token'), 'fld_demo')
  assert.equal(url.searchParams.get('page_size'), '200')
  assert.equal(url.searchParams.get('order_by'), 'EditedTime')
  assert.equal(url.searchParams.get('direction'), 'DESC')
  assert.deepEqual(result, {
    files: [{
      name: '季度规划',
      token: 'doccn_folder',
      type: 'docx',
    }],
    has_more: false,
    next_page_token: '',
  })
})

test('Feishu text content uses the raw-content endpoint', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const result = await executePluginMethod({
    method: feishuMethod('get_document_content'),
    arguments: {
      document_id: 'https://example.feishu.cn/docx/doccn_content',
      mode: 'text',
      lang: '1',
    },
    credentials: {
      app_id: 'cli_content',
      app_secret: 'content-secret',
    },
    allowedHosts: ['open.feishu.cn'],
    lookupImpl: async () => [{ address: '1.1.1.1', family: 4 }],
    fetchImpl: async (input, init) => {
      const url = String(input)
      calls.push({ url, init })
      if (url.endsWith('/open-apis/auth/v3/tenant_access_token/internal')) {
        return new Response(JSON.stringify({
          code: 0,
          tenant_access_token: 'content-token',
        }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({
        code: 0,
        data: { content: '正文内容' },
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })

  const url = new URL(calls[1]!.url)
  assert.equal(
    url.pathname,
    '/open-apis/docx/v1/documents/doccn_content/raw_content',
  )
  assert.equal(url.searchParams.get('lang'), '1')
  assert.equal(result, '正文内容')
})

test('Feishu add comment posts a document-wide comment payload', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const result = await executePluginMethod({
    method: feishuMethod('add_comment'),
    arguments: {
      document_id: 'doccn_comment',
      content: '请补充预算说明',
    },
    credentials: {
      app_id: 'cli_comment',
      app_secret: 'comment-secret',
    },
    allowedHosts: ['open.feishu.cn'],
    lookupImpl: async () => [{ address: '1.1.1.1', family: 4 }],
    fetchImpl: async (input, init) => {
      const url = String(input)
      calls.push({ url, init })
      if (url.endsWith('/open-apis/auth/v3/tenant_access_token/internal')) {
        return new Response(JSON.stringify({
          code: 0,
          tenant_access_token: 'comment-token',
        }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({
        code: 0,
        data: { comment_id: 'comment_demo' },
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })

  const url = new URL(calls[1]!.url)
  assert.equal(
    url.pathname,
    '/open-apis/drive/v1/files/doccn_comment/comments',
  )
  assert.equal(url.searchParams.get('file_type'), 'docx')
  assert.deepEqual(JSON.parse(String(calls[1]!.init?.body)), {
    reply_list: {
      replies: [{
        content: {
          elements: [{
            type: 'text_run',
            text_run: { text: '请补充预算说明' },
          }],
        },
      }],
    },
  })
  assert.deepEqual(result, { comment_id: 'comment_demo' })
})

test('Feishu write document converts Markdown before inserting descendants', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const result = await executePluginMethod({
    method: feishuMethod('write_document'),
    arguments: {
      document_id: 'doccn_write',
      content: '## 新章节',
      position: 'start',
    },
    credentials: {
      app_id: 'cli_write',
      app_secret: 'write-secret',
    },
    allowedHosts: ['open.feishu.cn'],
    lookupImpl: async () => [{ address: '1.1.1.1', family: 4 }],
    fetchImpl: async (input, init) => {
      const url = String(input)
      calls.push({ url, init })
      if (url.endsWith('/open-apis/auth/v3/tenant_access_token/internal')) {
        return new Response(JSON.stringify({
          code: 0,
          tenant_access_token: 'write-token',
        }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      if (url.endsWith('/open-apis/docx/v1/documents/blocks/convert')) {
        return new Response(JSON.stringify({
          code: 0,
          data: {
            first_level_block_ids: ['heading_block'],
            blocks: [{
              block_id: 'heading_block',
              block_type: 4,
              heading2: { elements: [] },
            }],
          },
        }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({
        code: 0,
        data: { document_revision_id: 12 },
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })

  assert.equal(calls.length, 3)
  const insertUrl = new URL(calls[2]!.url)
  assert.equal(
    insertUrl.pathname,
    '/open-apis/docx/v1/documents/doccn_write/blocks/doccn_write/descendant',
  )
  assert.equal(insertUrl.searchParams.get('document_revision_id'), '-1')
  assert.deepEqual(JSON.parse(String(calls[2]!.init?.body)), {
    children_id: ['heading_block'],
    descendants: [{
      block_id: 'heading_block',
      block_type: 4,
      heading2: { elements: [] },
    }],
    index: 0,
  })
  assert.deepEqual(result, {
    document_id: 'doccn_write',
    inserted_blocks: 1,
    document_revision_id: 12,
  })
})

test('Feishu document info merges metadata without making it mandatory', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const result = await executePluginMethod({
    method: feishuMethod('get_document_info'),
    arguments: { document_id: 'doccn_info' },
    credentials: {
      app_id: 'cli_info',
      app_secret: 'info-secret',
    },
    allowedHosts: ['open.feishu.cn'],
    lookupImpl: async () => [{ address: '1.1.1.1', family: 4 }],
    fetchImpl: async (input, init) => {
      const url = String(input)
      calls.push({ url, init })
      if (url.endsWith('/open-apis/auth/v3/tenant_access_token/internal')) {
        return new Response(JSON.stringify({
          code: 0,
          tenant_access_token: 'info-token',
        }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      if (url.endsWith('/open-apis/drive/v1/metas/batch_query')) {
        return new Response(JSON.stringify({
          code: 0,
          data: {
            metas: [{
              url: 'https://example.feishu.cn/docx/doccn_info',
              owner_id: 'ou_owner',
              create_time: 1700000000,
              latest_modify_time: 1700000100,
              latest_modify_user: '李四',
            }],
          },
        }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({
        code: 0,
        data: {
          document: {
            title: '项目说明',
            revision_id: 7,
          },
        },
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })

  assert.equal(calls.length, 3)
  assert.deepEqual(result, {
    document_id: 'doccn_info',
    title: '项目说明',
    revision_id: 7,
    url: 'https://example.feishu.cn/docx/doccn_info',
    owner_id: 'ou_owner',
    create_time: 1700000000,
    latest_modify_time: 1700000100,
    latest_modify_user: '李四',
  })
})

test('Feishu comments are normalized into stable reply records', async () => {
  const result = await executePluginMethod({
    method: feishuMethod('list_comments'),
    arguments: {
      document_id: 'doccn_comments',
      status: 'open',
      page_size: 30,
    },
    credentials: {
      app_id: 'cli_comments',
      app_secret: 'comments-secret',
    },
    allowedHosts: ['open.feishu.cn'],
    lookupImpl: async () => [{ address: '1.1.1.1', family: 4 }],
    fetchImpl: async (input) => {
      const url = String(input)
      if (url.endsWith('/open-apis/auth/v3/tenant_access_token/internal')) {
        return new Response(JSON.stringify({
          code: 0,
          tenant_access_token: 'comments-token',
        }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      assert.equal(new URL(url).searchParams.get('is_solved'), 'false')
      return new Response(JSON.stringify({
        code: 0,
        data: {
          items: [{
            comment_id: 'comment_1',
            quote: '预算',
            is_solved: false,
            create_time: 1700000200,
            reply_list: {
              replies: [{
                user_id: 'ou_author',
                create_time: 1700000300,
                content: {
                  elements: [{
                    text_run: { text: '请补充说明' },
                  }],
                },
              }],
            },
          }],
          has_more: false,
          page_token: '',
        },
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })

  assert.deepEqual(result, {
    comments: [{
      comment_id: 'comment_1',
      quote: '预算',
      is_solved: false,
      create_time: 1700000200,
      replies: [{
        user_id: 'ou_author',
        text: '请补充说明',
        create_time: 1700000300,
      }],
    }],
    has_more: false,
    page_token: '',
  })
})

test('Feishu export polls the task and returns downloaded bytes', async () => {
  const calls: string[] = []
  const result = await executePluginMethod({
    method: feishuMethod('export_document'),
    arguments: {
      document_id: 'doccn_export',
      file_extension: 'pdf',
    },
    credentials: {
      app_id: 'cli_export',
      app_secret: 'export-secret',
    },
    allowedHosts: ['open.feishu.cn'],
    lookupImpl: async () => [{ address: '1.1.1.1', family: 4 }],
    fetchImpl: async (input) => {
      const url = String(input)
      calls.push(url)
      if (url.endsWith('/open-apis/auth/v3/tenant_access_token/internal')) {
        return new Response(JSON.stringify({
          code: 0,
          tenant_access_token: 'export-token',
        }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      if (url.endsWith('/open-apis/drive/v1/export_tasks')) {
        return new Response(JSON.stringify({
          code: 0,
          data: { ticket: 'ticket_demo' },
        }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      if (url.includes('/open-apis/drive/v1/export_tasks/ticket_demo')) {
        return new Response(JSON.stringify({
          code: 0,
          data: {
            result: {
              job_status: 0,
              file_token: 'file_demo',
              file_name: '项目说明',
            },
          },
        }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'content-type': 'application/pdf' },
      })
    },
  })

  assert.equal(calls.length, 4)
  assert.equal(
    calls[3],
    'https://open.feishu.cn/open-apis/drive/v1/export_tasks/file/file_demo/download',
  )
  assert.deepEqual(result, {
    fileName: '项目说明.pdf',
    mimeType: 'application/pdf',
    contentBase64: Buffer.from([1, 2, 3]).toString('base64'),
  })
})

function feishuCreateMock(calls: Array<{ url: string; init?: RequestInit }>) {
  return async (input: unknown, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init })
    if (url.endsWith('/open-apis/auth/v3/tenant_access_token/internal')) {
      return new Response(JSON.stringify({
        code: 0,
        tenant_access_token: 'create-token',
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (url.endsWith('/open-apis/docx/v1/documents')) {
      return new Response(JSON.stringify({
        code: 0,
        data: {
          document: { document_id: 'doccn_created', title: '测试' },
        },
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (url.endsWith('/open-apis/drive/v1/metas/batch_query')) {
      return new Response(JSON.stringify({
        code: 0,
        data: {
          metas: [{ url: 'https://example.feishu.cn/docx/doccn_created' }],
        },
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(JSON.stringify({ code: 0, data: {} }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
}

test('Feishu create_document shares the new document with the given member', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const result = await executePluginMethod({
    method: feishuMethod('create_document'),
    arguments: {
      title: '测试',
      share_with: 'someone@example.com',
    },
    credentials: {
      app_id: 'cli_create',
      app_secret: 'create-secret-value',
    },
    allowedHosts: ['open.feishu.cn'],
    lookupImpl: async () => [{ address: '1.1.1.1', family: 4 }],
    fetchImpl: feishuCreateMock(calls),
  })

  const shareCall = calls.find((call) =>
    call.url.includes('/open-apis/drive/v1/permissions/doccn_created/members'))
  assert.ok(shareCall, '创建后应调用权限成员接口')
  assert.match(shareCall.url, /type=docx/)
  assert.match(shareCall.url, /need_notification=true/)
  assert.deepEqual(JSON.parse(String(shareCall.init?.body)), {
    member_type: 'email',
    member_id: 'someone@example.com',
    perm: 'full_access',
    type: 'user',
  })
  assert.deepEqual(result, {
    title: '测试',
    url: 'https://example.feishu.cn/docx/doccn_created',
    type: 'docx',
    token: 'doccn_created',
    shared_with: 'someone@example.com',
  })
})

test('Feishu create_document skips sharing when no member is provided', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const result = await executePluginMethod({
    method: feishuMethod('create_document'),
    arguments: { title: '测试' },
    credentials: {
      app_id: 'cli_create_plain',
      app_secret: 'create-secret-value',
    },
    allowedHosts: ['open.feishu.cn'],
    lookupImpl: async () => [{ address: '1.1.1.1', family: 4 }],
    fetchImpl: feishuCreateMock(calls),
  })

  assert.equal(
    calls.some((call) => call.url.includes('/permissions/')),
    false,
  )
  assert.deepEqual(result, {
    title: '测试',
    url: 'https://example.feishu.cn/docx/doccn_created',
    type: 'docx',
    token: 'doccn_created',
  })
})

test('Feishu create_document reports the created document when sharing fails', async () => {
  const base = feishuCreateMock([])
  await assert.rejects(
    executePluginMethod({
      method: feishuMethod('create_document'),
      arguments: {
        title: '分享失败',
        share_with: 'someone@example.com',
      },
      credentials: {
        app_id: 'cli_create_fail',
        app_secret: 'create-secret-value',
      },
      allowedHosts: ['open.feishu.cn'],
      lookupImpl: async () => [{ address: '1.1.1.1', family: 4 }],
      fetchImpl: async (input, init) => {
        const url = String(input)
        if (url.includes('/permissions/')) {
          return new Response(JSON.stringify({
            code: 99991672,
            msg: 'Access denied. One of the following scopes is required: [docs:permission.member:create]',
          }), {
            status: 400,
            headers: { 'content-type': 'application/json' },
          })
        }
        return base(input, init)
      },
    }),
    (error: unknown) => {
      const detail = error as {
        code?: string
        message?: string
        details?: Record<string, unknown>
      }
      assert.equal(detail.code, 'PLUGIN_FEISHU_PERMISSION_DENIED')
      assert.equal(detail.details?.token, 'doccn_created')
      assert.match(detail.message ?? '', /doccn_created/)
      assert.match(detail.message ?? '', /docs:permission\.member:create/)
      return true
    },
  )
})

test('Feishu permission failures expose the required scopes without credentials', async () => {
  await assert.rejects(
    executePluginMethod({
      method: feishuMethod('list_folder'),
      arguments: {},
      credentials: {
        app_id: 'cli_permission',
        app_secret: 'permission-secret-value',
      },
      allowedHosts: ['open.feishu.cn'],
      lookupImpl: async () => [{ address: '1.1.1.1', family: 4 }],
      fetchImpl: async (input) => {
        const url = String(input)
        if (url.endsWith('/open-apis/auth/v3/tenant_access_token/internal')) {
          return new Response(JSON.stringify({
            code: 0,
            tenant_access_token: 'permission-token',
          }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        }
        return new Response(JSON.stringify({
          code: 99991672,
          msg: 'Access denied. One of the following scopes is required: [drive:drive, drive:drive:readonly]',
        }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        })
      },
    }),
    (error: unknown) => {
      const detail = error as { code?: string; message?: string }
      assert.equal(detail.code, 'PLUGIN_FEISHU_PERMISSION_DENIED')
      assert.match(detail.message ?? '', /drive:drive/)
      assert.equal(detail.message?.includes('permission-secret-value'), false)
      return true
    },
  )
})

test('amap live weather is normalized into a stable output contract', async () => {
  let requestedUrl = ''
  const result = await executePluginMethod({
    method: amapMethod(),
    arguments: { adcode: '110000' },
    credentials: { AMAP_WEB_KEY: 'secret-value' },
    allowedHosts: ['restapi.amap.com'],
    fetchImpl: async (url) => {
      requestedUrl = String(url)
      return new Response(JSON.stringify({
        status: '1',
        info: 'OK',
        infocode: '10000',
        lives: [{
          province: '北京',
          city: '北京市',
          adcode: '110000',
          weather: '晴',
          temperature: '8',
          winddirection: '西北',
          windpower: '3',
          humidity: '32',
          reporttime: '2026-11-30 10:00:00',
        }],
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })

  const url = new URL(requestedUrl)
  assert.equal(url.hostname, 'restapi.amap.com')
  assert.equal(url.searchParams.get('key'), 'secret-value')
  assert.equal(url.searchParams.get('city'), '110000')
  assert.equal(url.searchParams.get('extensions'), 'base')
  assert.deepEqual(result, {
    city: '北京市',
    province: '北京',
    adcode: '110000',
    weather: '晴',
    temperature: '8',
    windDirection: '西北',
    windPower: '3',
    humidity: '32',
    reportTime: '2026-11-30 10:00:00',
    source: 'amap',
  })
})

test('amap forecast is normalized into date ordered days', async () => {
  const result = await executePluginMethod({
    method: amapMethod({
      query: {
        key: '{{ credentials.AMAP_WEB_KEY }}',
        city: '{{ arguments.adcode }}',
        extensions: 'all',
      },
      outputMode: 'forecast',
    }),
    arguments: { adcode: '110000' },
    credentials: { AMAP_WEB_KEY: 'secret-value' },
    allowedHosts: ['restapi.amap.com'],
    fetchImpl: async () => new Response(JSON.stringify({
      status: '1',
      forecasts: [{
        province: '北京',
        city: '北京市',
        adcode: '110000',
        reporttime: '2026-11-30 10:00:00',
        casts: [{
          date: '2026-11-30',
          dayweather: '晴',
          nightweather: '多云',
          daytemp: '8',
          nighttemp: '-2',
          daywind: '西北',
          nightwind: '北',
          daypower: '3',
          nightpower: '2',
        }],
      }],
    }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  })

  assert.deepEqual(result, {
    city: '北京市',
    province: '北京',
    adcode: '110000',
    reportTime: '2026-11-30 10:00:00',
    days: [{
      date: '2026-11-30',
      dayWeather: '晴',
      nightWeather: '多云',
      dayTemp: '8',
      nightTemp: '-2',
      dayWind: '西北',
      nightWind: '北',
      dayPower: '3',
      nightPower: '2',
    }],
    source: 'amap',
  })
})

test('plugin HTTP execution enforces host allowlist before fetching', async () => {
  let called = false
  await assert.rejects(
    executePluginMethod({
      method: amapMethod({ url: 'https://evil.example.com/weather' }),
      arguments: { adcode: '110000' },
      credentials: { AMAP_WEB_KEY: 'secret-value' },
      allowedHosts: ['restapi.amap.com'],
      fetchImpl: async () => {
        called = true
        return new Response('{}')
      },
    }),
    (error: unknown) => {
      assert.equal((error as { code?: string }).code, 'PLUGIN_HOST_NOT_ALLOWED')
      return true
    },
  )
  assert.equal(called, false)
})

test('required plugin method arguments fail with a stable code', async () => {
  await assert.rejects(
    executePluginMethod({
      method: amapMethod(),
      arguments: {},
      credentials: { AMAP_WEB_KEY: 'secret-value' },
      allowedHosts: ['restapi.amap.com'],
      fetchImpl: async () => new Response('{}'),
    }),
    (error: unknown) => {
      assert.equal((error as { code?: string }).code, 'PLUGIN_ARGUMENT_REQUIRED')
      return true
    },
  )
})

test('optional query parameters are omitted instead of failing the request', async () => {
  let requestedUrl = ''
  await executePluginMethod({
    method: amapMethod({
      query: {
        key: '{{ credentials.AMAP_WEB_KEY }}',
        city: '{{ arguments.adcode }}',
        extensions: '{{ arguments.extensions }}',
      },
    }),
    arguments: { adcode: '110000' },
    credentials: { AMAP_WEB_KEY: 'secret-value' },
    allowedHosts: ['restapi.amap.com'],
    fetchImpl: async (url) => {
      requestedUrl = String(url)
      return new Response(JSON.stringify({
        status: '1',
        lives: [{ city: '北京市' }],
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })

  const url = new URL(requestedUrl)
  assert.equal(url.searchParams.get('city'), '110000')
  assert.equal(url.searchParams.has('extensions'), false)
})

test('amap business errors do not expose the API key', async () => {
  await assert.rejects(
    executePluginMethod({
      method: amapMethod(),
      arguments: { adcode: '110000' },
      credentials: { AMAP_WEB_KEY: 'secret-value' },
      allowedHosts: ['restapi.amap.com'],
      fetchImpl: async () => new Response(JSON.stringify({
        status: '0',
        info: 'INVALID_USER_KEY',
        infocode: '10001',
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    }),
    (error: unknown) => {
      const detail = error as { code?: string; message?: string }
      assert.equal(detail.code, 'AMAP_WEATHER_ERROR')
      assert.equal(detail.message?.includes('secret-value'), false)
      return true
    },
  )
})

test('amap platform mismatch explains that a Web service key is required', async () => {
  await assert.rejects(
    executePluginMethod({
      method: amapMethod(),
      arguments: { adcode: '110000' },
      credentials: { AMAP_WEB_KEY: 'web-client-key' },
      allowedHosts: ['restapi.amap.com'],
      fetchImpl: async () => new Response(JSON.stringify({
        status: '0',
        info: 'USERKEY_PLAT_NOMATCH',
        infocode: '10009',
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    }),
    (error: unknown) => {
      const detail = error as { code?: string; message?: string }
      assert.equal(detail.code, 'AMAP_KEY_PLATFORM_MISMATCH')
      assert.match(detail.message ?? '', /Web服务/)
      return true
    },
  )
})

test('plugin HTTP execution resolves inline credential templates', async () => {
  let captured: { url: string; headers: HeadersInit | undefined } | undefined
  await executePluginMethod({
    method: amapMethod({
      url: 'https://restapi.amap.com/v3/weather/weatherInfo?key={{ credentials.AMAP_WEB_KEY }}',
      query: {
        city: '{{ arguments.adcode }}',
        extensions: 'base',
      },
      headers: {
        Authorization: 'Bearer {{ credentials.AMAP_WEB_KEY }}',
      },
    }),
    arguments: { adcode: '110000' },
    credentials: { AMAP_WEB_KEY: 'secret-value' },
    allowedHosts: ['restapi.amap.com'],
    fetchImpl: async (url, init) => {
      captured = { url: String(url), headers: init?.headers }
      return new Response(JSON.stringify({
        status: '1',
        lives: [{ city: '北京市' }],
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })

  const url = new URL(captured!.url)
  assert.equal(url.searchParams.get('key'), 'secret-value')
  assert.equal(
    new Headers(captured!.headers).get('authorization'),
    'Bearer secret-value',
  )
})

test('plugin HTTP execution rejects private hosts even when allowlisted', async () => {
  let called = false
  await assert.rejects(
    executePluginMethod({
      method: amapMethod({
        url: 'http://127.0.0.1:8790/weather',
      }),
      arguments: { adcode: '110000' },
      credentials: { AMAP_WEB_KEY: 'secret-value' },
      allowedHosts: ['127.0.0.1'],
      fetchImpl: async () => {
        called = true
        return new Response('{}')
      },
    }),
    (error: unknown) => {
      assert.equal(
        (error as { code?: string }).code,
        'PLUGIN_PRIVATE_HOST_BLOCKED',
      )
      return true
    },
  )
  assert.equal(called, false)
})

test('plugin HTTP execution rejects hostnames resolving to private addresses', async () => {
  let called = false
  await assert.rejects(
    executePluginMethod({
      method: amapMethod({
        url: 'https://internal.example/weather',
      }),
      arguments: { adcode: '110000' },
      credentials: { AMAP_WEB_KEY: 'secret-value' },
      allowedHosts: ['internal.example'],
      lookupImpl: async () => [{ address: '10.0.0.8', family: 4 }],
      fetchImpl: async () => {
        called = true
        return new Response('{}')
      },
    }),
    (error: unknown) => {
      assert.equal(
        (error as { code?: string }).code,
        'PLUGIN_PRIVATE_HOST_BLOCKED',
      )
      return true
    },
  )
  assert.equal(called, false)
})

test('plugin HTTP execution enforces its own timeout', async (t) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('outer timeout')), 200)
  t.after(() => clearTimeout(timer))
  await assert.rejects(
    executePluginMethod({
      method: amapMethod(),
      arguments: { adcode: '110000' },
      credentials: { AMAP_WEB_KEY: 'secret-value' },
      allowedHosts: ['restapi.amap.com'],
      timeoutMs: 10,
      signal: controller.signal,
      fetchImpl: async (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(init.signal?.reason),
            { once: true },
          )
        }),
    }),
    (error: unknown) => {
      assert.equal((error as { code?: string }).code, 'PLUGIN_TIMEOUT')
      return true
    },
  )
})

test('Dify JSON parse transform returns Python-style JSON for a matched object', async () => {
  const result = await executePluginMethod({
    method: transformMethod('parse'),
    arguments: {
      content: '{"name":"Alice","age":30}',
      json_filter: '$.name',
      ensure_ascii: true,
    },
    credentials: {},
    allowedHosts: [],
  })

  assert.equal(result, 'Alice')
})

test('Dify JSON parse transform preserves multiple matches as an ordered array', async () => {
  const result = await executePluginMethod({
    method: transformMethod('parse'),
    arguments: {
      content: '{"items":[{"name":"A"},{"name":"B"}]}',
      json_filter: '$.items[*].name',
      ensure_ascii: true,
    },
    credentials: {},
    allowedHosts: [],
  })

  assert.equal(result, '["A", "B"]')
})

test('Dify JSON delete transform removes object and array matches without shifting', async () => {
  const objectResult = await executePluginMethod({
    method: transformMethod('delete'),
    arguments: {
      content: '{"a":1,"b":2}',
      query: 'b',
      ensure_ascii: true,
    },
    credentials: {},
    allowedHosts: [],
  })
  assert.equal(objectResult, '{"a": 1}')

  const arrayResult = await executePluginMethod({
    method: transformMethod('delete'),
    arguments: {
      content: '{"items":[1,2,3,4]}',
      query: '$.items[*]',
      ensure_ascii: true,
    },
    credentials: {},
    allowedHosts: [],
  })
  assert.equal(arrayResult, '{"items": []}')
})

test('Dify JSON replace transform supports key, value and literal pattern modes', async () => {
  const keyResult = await executePluginMethod({
    method: transformMethod('replace'),
    arguments: {
      content: '{"old":1}',
      query: '$.old',
      replace_model: 'key',
      replace_value: 'new',
      ensure_ascii: true,
    },
    credentials: {},
    allowedHosts: [],
  })
  assert.equal(keyResult, '{"new": 1}')

  const valueResult = await executePluginMethod({
    method: transformMethod('replace'),
    arguments: {
      content: '{"count":"1"}',
      query: '$.count',
      replace_model: 'value',
      replace_value: '2',
      value_decode: true,
      ensure_ascii: true,
    },
    credentials: {},
    allowedHosts: [],
  })
  assert.equal(valueResult, '{"count": 2}')

  const patternResult = await executePluginMethod({
    method: transformMethod('replace'),
    arguments: {
      content: '{"message":"hello world"}',
      query: '$.message',
      replace_model: 'pattern',
      replace_pattern: 'world',
      replace_value: 'there',
      ensure_ascii: true,
    },
    credentials: {},
    allowedHosts: [],
  })
  assert.equal(patternResult, '{"message": "hello there"}')
})

test('Dify JSON insert transform appends decoded values and creates missing paths', async () => {
  const appendResult = await executePluginMethod({
    method: transformMethod('insert'),
    arguments: {
      content: '{"items":[1]}',
      query: '$.items',
      new_value: '2',
      value_decode: true,
      create_path: 'False',
      ensure_ascii: true,
    },
    credentials: {},
    allowedHosts: [],
  })
  assert.equal(appendResult, '{"items": [1, 2]}')

  const createResult = await executePluginMethod({
    method: transformMethod('insert'),
    arguments: {
      content: '{}',
      query: '$.a.b',
      new_value: 'created',
      create_path: 'True',
      ensure_ascii: true,
    },
    credentials: {},
    allowedHosts: [],
  })
  assert.equal(createResult, '{"a": {"b": "created"}}')
})

test('Dify JSON transform rejects malformed JSON and prohibited JSONPath evaluation', async () => {
  await assert.rejects(
    executePluginMethod({
      method: transformMethod('parse'),
      arguments: {
        content: '{"broken":',
        json_filter: '$.name',
      },
      credentials: {},
      allowedHosts: [],
    }),
    (error: unknown) => {
      assert.equal((error as { code?: string }).code, 'PLUGIN_JSON_INVALID')
      return true
    },
  )

  await assert.rejects(
    executePluginMethod({
      method: transformMethod('parse'),
      arguments: {
        content: '{"name":"Alice"}',
        json_filter: '$[?(@.name ==)]',
      },
      credentials: {},
      allowedHosts: [],
    }),
    (error: unknown) => {
      assert.equal((error as { code?: string }).code, 'PLUGIN_JSONPATH_INVALID')
      return true
    },
  )
})

function transformMethod(operation: string): PluginMethodDefinition {
  return normalizePluginMethods({
    methods: [{
      id: `json_${operation}`,
      title: `JSON ${operation}`,
      inputSchema: {
        type: 'object',
        properties: {},
      },
      execution: {
        protocol: 'transform',
        adapter: 'dify-json',
        operation,
      },
    }],
  })[0]!
}
