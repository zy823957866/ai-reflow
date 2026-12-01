import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '@ai-reflow/core'
import { executePluginMethod } from '@ai-reflow/platform'
import { zipSync, strToU8 } from 'fflate'
import { preparePluginSnapshot } from '../../apps/server/src/plugin-import'
import {
  buildDifyPluginPreview,
  selectReadyMethods,
  unzipDifyPackage,
} from '../../apps/server/src/dify-plugin'

const encoder = new TextEncoder()

test('Dify Jina fixture converts a direct requests tool into a runnable snapshot', () => {
  const preview = buildDifyPluginPreview({
    files: textFiles(jinaFixture()),
    pluginId: 'langgenius/jina_tool',
    version: '0.0.15',
    detail: {
      name: 'Jina AI',
      publisher: 'langgenius',
      brief: '您的搜索底座，从此不同!',
      iconUrl: '',
      tags: ['search', 'productivity'],
    },
  })

  const reader = preview.tools.find((tool) => tool.id === 'jina_reader')
  assert.equal(reader?.status, 'ready')
  assert.equal(reader?.title, '获取单页面')
  assert.deepEqual(reader?.credentialKeys, ['api_key'])
  assert.deepEqual(reader?.inputSchema.required, ['url'])
  const properties = reader?.inputSchema.properties as Record<string, Record<string, unknown>>
  assert.equal(properties.url?.type, 'string')
  assert.equal(properties.url?.description, '网页链接')
  assert.equal(properties.limit?.type, 'number')
  assert.equal(properties.limit?.default, 3)
  assert.deepEqual(properties.format?.enum, ['markdown', 'text'])

  const tokenizer = preview.tools.find((tool) => tool.id === 'tokenizer')
  assert.equal(tokenizer?.status, 'needs_manual')
  assert.deepEqual(tokenizer?.credentialKeys, [])
  assert.match(tokenizer?.reason ?? '', /源码/)

  assert.deepEqual(preview.credentials, [{
    key: 'api_key',
    required: false,
    label: 'API 密钥',
    type: 'secret-input',
    options: [],
  }])
  assert.deepEqual(preview.network, ['r.jina.ai'])
  assert.ok(preview.warnings.some((warning) => warning.includes('X-Retain-Images')))
  assert.ok(preview.warnings.some((warning) => warning.includes('api_key')))

  const methods = preview.snapshot?.methods as Array<Record<string, unknown>>
  const readerMethod = methods.find((method) => method.id === 'jina_reader')
  const execution = readerMethod?.execution as Record<string, unknown>
  assert.equal(execution.url, 'https://r.jina.ai/{{ arguments.url }}')
  assert.deepEqual(execution.headers, {
    Accept: 'application/json',
    Authorization: 'Bearer {{ credentials.api_key }}',
  })

  const selected = selectReadyMethods(preview, ['jina_reader'])
  assert.deepEqual(
    (selected.methods as Array<Record<string, unknown>>).map((method) => method.id),
    ['jina_reader'],
  )
  assert.deepEqual(
    (selected.permissions as Record<string, unknown>).network,
    ['r.jina.ai'],
  )
  const prepared = preparePluginSnapshot(selected)
  assert.equal(prepared.entry.id, 'dify_langgenius_jina_tool')
  assert.equal(prepared.manifest.methods[0]?.id, 'jina_reader')
})

test('Dify email credentials preserve text, secret and select controls', () => {
  const preview = buildDifyPluginPreview({
    files: textFiles(emailFixture()),
    pluginId: 'langgenius/email',
    version: '0.0.18',
    runtimeEnabled: true,
    detail: {
      name: '邮件',
      publisher: 'langgenius',
      brief: '通过 SMTP 发送电子邮件',
      iconUrl: '',
      tags: ['utilities'],
    },
  })

  const password = preview.credentials.find(
    (credential) => credential.key === 'email_password',
  )
  assert.equal(password?.type, 'secret-input')
  assert.equal(password?.required, true)

  const server = preview.credentials.find(
    (credential) => credential.key === 'smtp_server',
  )
  assert.equal(server?.type, 'text-input')
  assert.equal(server?.label, '发信smtp服务器地址')
  assert.equal(server?.placeholder, '发信smtp服务器地址')

  const encryptMethod = preview.credentials.find(
    (credential) => credential.key === 'encrypt_method',
  )
  assert.equal(encryptMethod?.type, 'select')
  assert.deepEqual(encryptMethod?.options, [
    { label: '无加密', value: 'NONE' },
    { label: 'SSL加密', value: 'SSL' },
    { label: 'START TLS加密', value: 'TLS' },
  ])

  const sender = preview.credentials.find(
    (credential) => credential.key === 'sender_address',
  )
  assert.equal(sender?.required, false)

  const sendMail = preview.tools.find((tool) => tool.id === 'send_mail')
  assert.equal(sendMail?.protocol, 'daemon')
  assert.deepEqual(sendMail?.credentialKeys, [
    'email_account',
    'email_password',
    'encrypt_method',
    'smtp_port',
    'smtp_server',
    'sender_address',
  ])

  const selected = selectReadyMethods(preview, ['send_mail'])
  const permissions = selected.permissions as Record<string, unknown>
  assert.deepEqual(permissions.secrets, sendMail?.credentialKeys)
  assert.deepEqual(
    (permissions.credentialFields as Array<Record<string, unknown>>)
      .map((field) => [field.key, field.type, field.required]),
    [
      ['email_account', 'text-input', true],
      ['email_password', 'secret-input', true],
      ['encrypt_method', 'select', true],
      ['smtp_port', 'text-input', true],
      ['smtp_server', 'text-input', true],
      ['sender_address', 'text-input', false],
    ],
  )
  const prepared = preparePluginSnapshot(selected)
  assert.equal(
    ((prepared.manifest.permissions as Record<string, unknown>)
      .credentialFields as Array<Record<string, unknown>>)
      .find((field) => field.key === 'encrypt_method')
      ?.type,
    'select',
  )
})

test('Dify json_process converts JSONPath tools into local transform methods', () => {
  const preview = buildDifyPluginPreview({
    files: textFiles(jsonProcessFixture()),
    pluginId: 'langgenius/json_process',
    version: '0.0.14',
    detail: {
      name: 'JSON 处理',
      publisher: 'langgenius',
      brief: '利用 jsonpath_ng 处理 JSON 内容的工具',
      iconUrl: '',
      tags: ['utilities'],
    },
  })

  assert.deepEqual(
    preview.tools.map((tool) => [tool.id, tool.status]),
    [
      ['parse', 'ready'],
      ['json_delete', 'ready'],
      ['json_replace', 'ready'],
      ['json_insert', 'ready'],
    ],
  )
  assert.equal(preview.network.length, 0)
  assert.equal(preview.credentials.length, 0)

  const methods = preview.snapshot?.methods as Array<Record<string, unknown>>
  assert.deepEqual(
    methods.map((method) => method.execution),
    [
      {
        protocol: 'transform',
        adapter: 'dify-json',
        operation: 'parse',
      },
      {
        protocol: 'transform',
        adapter: 'dify-json',
        operation: 'delete',
      },
      {
        protocol: 'transform',
        adapter: 'dify-json',
        operation: 'replace',
      },
      {
        protocol: 'transform',
        adapter: 'dify-json',
        operation: 'insert',
      },
    ],
  )

  const prepared = preparePluginSnapshot(
    selectReadyMethods(preview, preview.tools.map((tool) => tool.id)),
  )
  assert.deepEqual(
    (prepared.manifest.permissions as Record<string, unknown>).network,
    [],
  )
  assert.deepEqual(
    prepared.manifest.methods.map((method) => method.execution?.protocol),
    ['transform', 'transform', 'transform', 'transform'],
  )
})

test('Dify Feishu tools use the audited app-identity adapter', () => {
  const preview = buildDifyPluginPreview({
    files: textFiles(feishuDocumentFixture()),
    pluginId: 'langgenius/feishu_document',
    version: '1.0.0',
    detail: {
      name: '飞书云文档',
      publisher: 'langgenius',
      brief: '搜索、读取、创建、编辑、评论、分享、导入和导出飞书云文档。',
      iconUrl: '',
      tags: ['social', 'productivity'],
    },
  })

  const search = preview.tools.find((tool) => tool.id === 'search_documents')
  assert.equal(search?.status, 'ready')
  assert.equal(search?.protocol, 'http')
  assert.deepEqual(search?.credentialKeys, ['app_id', 'app_secret'])

  const content = preview.tools.find((tool) => tool.id === 'get_document_content')
  assert.equal(content?.status, 'ready')
  const exported = preview.tools.find((tool) => tool.id === 'export_document')
  assert.equal(exported?.status, 'ready')

  const created = preview.tools.find((tool) => tool.id === 'create_document')
  assert.equal(created?.status, 'ready')
  assert.match(created?.description ?? '', /应用身份/)
  assert.deepEqual(
    Object.keys(
      (created?.inputSchema as { properties?: Record<string, unknown> })
        .properties ?? {},
    ).sort(),
    ['content', 'folder_token', 'share_with', 'title'],
  )

  const signOut = preview.tools.find((tool) => tool.id === 'sign_out')
  assert.equal(signOut?.status, 'needs_manual')
  assert.match(signOut?.reason ?? '', /用户登录/)

  assert.deepEqual(preview.network, ['open.feishu.cn'])
  const methods = preview.snapshot?.methods as Array<Record<string, unknown>>
  const searchMethod = methods.find((method) => method.id === 'search_documents')
  assert.deepEqual(searchMethod?.execution, {
    protocol: 'http',
    method: 'POST',
    url: 'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal',
    adapter: 'dify-feishu-document',
    operation: 'search_documents',
    credentialRefs: [
      '{{ credentials.app_id }}',
      '{{ credentials.app_secret }}',
    ],
  })

  const selected = selectReadyMethods(
    preview,
    preview.tools
      .filter((tool) => tool.status === 'ready')
      .map((tool) => tool.id),
  )
  const prepared = preparePluginSnapshot(selected)
  assert.equal(prepared.entry.id, 'dify_langgenius_feishu_document')
  assert.deepEqual(
    (prepared.manifest.permissions as Record<string, unknown>).network,
    ['open.feishu.cn'],
  )
  assert.deepEqual(
    (prepared.manifest.permissions as Record<string, unknown>).secrets,
    ['app_id', 'app_secret'],
  )
})

test('Dify SDK wrappers are marked needs_manual instead of guessed', () => {
  const preview = buildDifyPluginPreview({
    files: textFiles(firecrawlFixture()),
    pluginId: 'langgenius/firecrawl',
    version: '0.2.4',
    detail: {
      name: 'Firecrawl',
      publisher: 'langgenius',
      brief: 'Firecrawl',
      iconUrl: '',
      tags: [],
    },
  })

  assert.equal(preview.tools.length, 1)
  assert.equal(preview.tools[0]?.status, 'needs_manual')
  assert.match(preview.tools[0]?.reason ?? '', /SDK|requests/)
  assert.equal(preview.snapshot, undefined)
})

test('Dify tools with multiple HTTP requests require manual adaptation', () => {
  const fixture = jinaFixture()
  fixture['tools/jina_reader.py'] = `
import requests

class MultiTool(Tool):
    def _invoke(self, tool_parameters):
        requests.get("https://r.jina.ai/first")
        requests.post("https://r.jina.ai/second", json={"ok": True})
`
  const preview = buildDifyPluginPreview({
    files: textFiles(fixture),
    pluginId: 'langgenius/jina_tool',
    version: '0.0.15',
    detail: {
      name: 'Jina AI',
      publisher: 'langgenius',
      brief: '',
      iconUrl: '',
      tags: [],
    },
  })
  const reader = preview.tools.find((tool) => tool.id === 'jina_reader')
  assert.equal(reader?.status, 'needs_manual')
  assert.match(reader?.reason ?? '', /多个 HTTP 请求/)
})

test('Dify httpx tools convert local URL and payload variables', () => {
  const preview = previewForPython(`
import httpx

class WecomTool(Tool):
    def _invoke(self, tool_parameters):
        content = tool_parameters.get("content", "")
        hook_key = tool_parameters.get("hook_key", "")
        payload = {"msgtype": "text", "text": {"content": content}}
        api_url = "https://qyapi.weixin.qq.com/cgi-bin/webhook/send"
        headers = {"Content-Type": "application/json"}
        params = {"key": hook_key}
        res = httpx.post(api_url, headers=headers, params=params, json=payload)
`, {
    parameters: `
  - name: content
    type: string
    required: true
  - name: hook_key
    type: string
    required: true
`,
  })

  assert.equal(preview.tools[0]?.status, 'ready')
  const execution = previewMethod(preview).execution as Record<string, unknown>
  assert.equal(execution.method, 'POST')
  assert.equal(
    execution.url,
    'https://qyapi.weixin.qq.com/cgi-bin/webhook/send',
  )
  assert.deepEqual(execution.headers, {
    'Content-Type': 'application/json',
  })
  assert.deepEqual(execution.query, {
    key: '{{ arguments.hook_key }}',
  })
  assert.deepEqual(execution.body, {
    msgtype: 'text',
    text: { content: '{{ arguments.content }}' },
  })
})

test('Dify requests keyword URL and local credential variables convert', () => {
  const preview = previewForPython(`
import requests

class GoogleSearchTool(Tool):
    SERP_API_URL = "https://serpapi.com/search"

    def _invoke(self, tool_parameters):
        query = tool_parameters.get("query", "")
        serpapi_api_key = self.runtime.credentials.get("serpapi_api_key")
        params = {
            "api_key": serpapi_api_key,
            "q": query,
            "engine": "google",
            "num": 10,
        }
        response = requests.get(
            url=self.SERP_API_URL,
            params=params,
            timeout=10,
        )
        return response.json()
`, {
    parameters: `
  - name: query
    type: string
    required: true
`,
    credentials: `
  serpapi_api_key:
    required: true
    label:
      zh_Hans: SerpAPI 密钥
`,
  })

  assert.equal(preview.tools[0]?.status, 'ready')
  const execution = previewMethod(preview).execution as Record<string, unknown>
  assert.equal(execution.url, 'https://serpapi.com/search')
  assert.deepEqual(execution.query, {
    api_key: '{{ credentials.serpapi_api_key }}',
    q: '{{ arguments.query }}',
    engine: 'google',
    num: 10,
  })
})

test('Dify session request with an f-string URL converts to an HTTP method', () => {
  const preview = previewForPython(`
import requests

class GithubRepositoryInfoTool(Tool):
    def _invoke(self, tool_parameters):
        owner = tool_parameters.get("owner")
        repo = tool_parameters.get("repo")
        access_token = self.runtime.credentials.get("access_tokens")
        headers = {
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {access_token}",
        }
        session = requests.session()
        api_domain = "https://api.github.com"
        url = f"{api_domain}/repos/{owner}/{repo}"
        response = session.request(
            method="GET",
            headers=headers,
            url=url,
        )
        return response.json()
`, {
    parameters: `
  - name: owner
    type: string
    required: true
  - name: repo
    type: string
    required: true
`,
    credentials: `
  access_tokens:
    required: true
    label:
      zh_Hans: GitHub Access Token
`,
  })

  assert.equal(preview.tools[0]?.status, 'ready')
  const execution = previewMethod(preview).execution as Record<string, unknown>
  assert.equal(execution.method, 'GET')
  assert.equal(
    execution.url,
    'https://api.github.com/repos/{{ arguments.owner }}/{{ arguments.repo }}',
  )
  assert.deepEqual(execution.headers, {
    Accept: 'application/vnd.github+json',
    Authorization: 'Bearer {{ credentials.access_tokens }}',
  })
})

test('Dify request URLs that cannot be resolved statically remain manual', () => {
  const preview = previewForPython(`
import requests

class DynamicTool(Tool):
    def _invoke(self, tool_parameters):
        response = requests.get(build_url(tool_parameters), timeout=10)
        return response.text
`, {
    parameters: `
  - name: url
    type: string
    required: true
`,
  })

  assert.equal(preview.tools[0]?.status, 'needs_manual')
  assert.match(preview.tools[0]?.reason ?? '', /请求地址/)
})

test('Dify SMTP tools run through the plugin runtime when enabled', () => {
  const preview = previewForPython(`
import smtplib

class SendMail(Tool):
    def _invoke(self, tool_parameters):
        server = smtplib.SMTP("smtp.example.com", 587)
        server.sendmail("bot@example.com", tool_parameters["send_to"], "hi")
        server.quit()
`, {
    parameters: `
  - name: send_to
    type: string
    required: true
`,
    runtimeEnabled: true,
    packageIdentifier: 'langgenius/http_tool:1.0.0@abc',
  })

  const tool = preview.tools[0]
  assert.equal(tool?.status, 'ready')
  assert.equal(tool?.protocol, 'daemon')
  assert.deepEqual(tool?.credentialKeys, ['api_key'])

  const method = previewMethod(preview)
  assert.deepEqual(method.execution, {
    protocol: 'daemon',
    pluginId: 'langgenius/http_tool',
    provider: 'http_tool',
    toolName: 'http_tool',
    credentialType: 'api-key',
    pluginUniqueIdentifier: 'langgenius/http_tool:1.0.0@abc',
  })
})

test('Dify branch-dependent request bodies remain manual', () => {
  const preview = previewForPython(`
import httpx

class BranchTool(Tool):
    def _invoke(self, tool_parameters):
        mode = tool_parameters.get("mode")
        if mode == "markdown":
            payload = {"msgtype": "markdown"}
        else:
            payload = {"msgtype": "text"}
        api_url = "https://example.com/hook"
        res = httpx.post(api_url, json=payload)
`, {
    parameters: `
  - name: mode
    type: string
    required: true
`,
  })

  assert.equal(preview.tools[0]?.status, 'needs_manual')
  assert.match(preview.tools[0]?.reason ?? '', /请求体/)
})

test('Dify import rejects methods that need manual adaptation', () => {
  const preview = buildDifyPluginPreview({
    files: textFiles(jinaFixture()),
    pluginId: 'langgenius/jina_tool',
    version: '0.0.15',
    detail: {
      name: 'Jina AI',
      publisher: 'langgenius',
      brief: '',
      iconUrl: '',
      tags: [],
    },
  })
  assert.throws(
    () => selectReadyMethods(preview, ['tokenizer']),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === 'DIFY_METHOD_NOT_IMPORTABLE' &&
      error.status === 422,
  )
  assert.throws(
    () => selectReadyMethods(preview, []),
    (error: unknown) =>
      error instanceof AppError && error.code === 'DIFY_METHOD_REQUIRED',
  )
})

test('converted Jina method resolves arguments and credentials in the HTTP executor', async () => {
  const preview = buildDifyPluginPreview({
    files: textFiles(jinaFixture()),
    pluginId: 'langgenius/jina_tool',
    version: '0.0.15',
    detail: {
      name: 'Jina AI',
      publisher: 'langgenius',
      brief: '',
      iconUrl: '',
      tags: [],
    },
  })
  const prepared = preparePluginSnapshot(
    selectReadyMethods(preview, ['jina_reader']),
  )
  const method = prepared.manifest.methods[0]!
  let capturedUrl = ''
  let capturedHeaders: Record<string, string> = {}
  const result = await executePluginMethod({
    method,
    arguments: { url: 'https://example.com/article' },
    credentials: { api_key: 'test-key' },
    allowedHosts: ['r.jina.ai'],
    lookupImpl: async () => [{ address: '93.184.216.34', family: 4 }],
    fetchImpl: async (input, init) => {
      capturedUrl = String(input)
      capturedHeaders = init?.headers as Record<string, string>
      return new Response('reader-ok', {
        status: 200,
        headers: { 'content-type': 'text/plain' },
      })
    },
  })

  assert.equal(capturedUrl, 'https://r.jina.ai/https://example.com/article')
  assert.equal(capturedHeaders.Authorization, 'Bearer test-key')
  assert.equal(capturedHeaders.Accept, 'application/json')
  assert.equal(result, 'reader-ok')
})

test('Dify package unzip enforces file count and extracted size limits', () => {
  const archive = zipSync({
    'manifest.yaml': strToU8('type: plugin'),
    'tools/a.py': strToU8('print(1)'),
    'tools/b.yaml': strToU8('name: b'),
  })
  assert.throws(
    () => unzipDifyPackage(archive, { maxFiles: 2 }),
    (error: unknown) =>
      error instanceof AppError && error.code === 'DIFY_PACKAGE_TOO_MANY_FILES',
  )
  assert.throws(
    () => unzipDifyPackage(archive, { maxBytes: 8 }),
    (error: unknown) =>
      error instanceof AppError && error.code === 'DIFY_PACKAGE_EXTRACTED_TOO_LARGE',
  )
})

test('Dify package unzip rejects invalid archives', () => {
  assert.throws(
    () => unzipDifyPackage(new Uint8Array([1, 2, 3, 4])),
    (error: unknown) =>
      error instanceof AppError && error.code === 'DIFY_PACKAGE_INVALID',
  )
})

function textFiles(files: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(files).map(([path, content]) => [path, encoder.encode(content)]),
  )
}

function previewForPython(
  python: string,
  options: {
    parameters?: string
    credentials?: string
    runtimeEnabled?: boolean
    packageIdentifier?: string
  } = {},
) {
  return buildDifyPluginPreview({
    files: textFiles({
      'manifest.yaml': `
author: langgenius
name: http_tool
type: plugin
version: 1.0.0
plugins:
  tools:
    - provider/http.yaml
`,
      'provider/http.yaml': `
credentials_for_provider:${options.credentials ?? '\n  api_key:\n    required: false\n    label:\n      zh_Hans: API Key\n'}
tools:
  - tools/http_tool.yaml
`,
      'tools/http_tool.yaml': `
identity:
  name: http_tool
  label:
    en_US: HTTP Tool
parameters:${options.parameters ?? ' []'}
extra:
  python:
    source: tools/http_tool.py
`,
      'tools/http_tool.py': python,
    }),
    pluginId: 'langgenius/http_tool',
    version: '1.0.0',
    runtimeEnabled: options.runtimeEnabled,
    packageIdentifier: options.packageIdentifier,
    detail: {
      name: 'HTTP Tool',
      publisher: 'langgenius',
      brief: '',
      iconUrl: '',
      tags: [],
    },
  })
}

function previewMethod(preview: ReturnType<typeof buildDifyPluginPreview>) {
  const methods = preview.snapshot?.methods as Array<Record<string, unknown>>
  assert.ok(methods?.[0], '缺少转换后的 HTTP 方法')
  return methods[0]!
}

function jinaFixture(): Record<string, string> {
  return {
    'manifest.yaml': `
author: langgenius
name: jina_tool
type: plugin
version: 0.0.15
label:
  en_US: Jina AI
  zh_Hans: Jina AI
plugins:
  tools:
    - provider/jina.yaml
tags:
  - search
`,
    'provider/jina.yaml': `
credentials_for_provider:
  api_key:
    required: false
    label:
      en_US: API Key
      zh_Hans: API 密钥
    type: secret-input
tools:
  - tools/jina_reader.yaml
  - tools/tokenizer.yaml
`,
    'tools/jina_reader.yaml': `
identity:
  name: jina_reader
  label:
    en_US: Fetch Single Page
    zh_Hans: 获取单页面
description:
  human:
    en_US: Fetch a page
    zh_Hans: 获取目标网址
parameters:
  - name: url
    type: string
    required: true
    human_description:
      en_US: Web link
      zh_Hans: 网页链接
  - name: limit
    type: number
    required: false
    default: 3
  - name: format
    type: select
    required: false
    options:
      - value: markdown
      - value: text
extra:
  python:
    source: tools/jina_reader.py
`,
    'tools/tokenizer.yaml': `
identity:
  name: tokenizer
  label:
    en_US: Tokenizer
tools: []
`,
    'tools/jina_reader.py': `
import requests
from yarl import URL

class JinaReaderTool(Tool):
    _jina_reader_endpoint = "https://r.jina.ai/"

    def _invoke(self, tool_parameters):
        url = tool_parameters["url"]
        headers = {"Accept": "application/json"}
        if "api_key" in self.runtime.credentials:
            headers["Authorization"] = "Bearer " + self.runtime.credentials.get("api_key")
        if tool_parameters.get("remove_images", False):
            headers["X-Retain-Images"] = "none"
        request_params = tool_parameters.get("request_params")
        response = requests.get(
            str(URL(self._jina_reader_endpoint + url)),
            headers=headers,
            params=request_params,
        )
        return response.text
`,
  }
}

function firecrawlFixture(): Record<string, string> {
  return {
    'manifest.yaml': `
author: langgenius
name: firecrawl
type: plugin
version: 0.2.4
plugins:
  tools:
    - provider/firecrawl.yaml
`,
    'provider/firecrawl.yaml': `
credentials_for_provider:
  firecrawl_api_key:
    required: true
    label:
      zh_Hans: Firecrawl API 密钥
tools:
  - tools/scrape.yaml
`,
    'tools/scrape.yaml': `
identity:
  name: scrape
  label:
    en_US: Scrape
extra:
  python:
    source: tools/scrape.py
`,
    'tools/scrape.py': `
from firecrawl import FirecrawlApp

class ScrapeTool(Tool):
    def _invoke(self, tool_parameters):
        app = FirecrawlApp(api_key=self.runtime.credentials.get("firecrawl_api_key"))
        return app.scrape_url(tool_parameters["url"])
`,
  }
}

function emailFixture(): Record<string, string> {
  return {
    'manifest.yaml': `
author: langgenius
name: email
type: plugin
version: 0.0.18
plugins:
  tools:
    - provider/email.yaml
`,
    'provider/email.yaml': `
identity:
  name: email
credentials_for_provider:
  email_account:
    label:
      zh_Hans: 邮件账号
    placeholder:
      zh_Hans: 输入你的邮箱账号
    required: true
    type: text-input
  email_password:
    label:
      zh_Hans: 邮件密码
    placeholder:
      zh_Hans: 邮件密码
    required: true
    type: secret-input
  encrypt_method:
    label:
      zh_Hans: 加密方式
    help:
      zh_Hans: 发信smtp服务器加密方式
    options:
      - label:
          zh_Hans: 无加密
        value: NONE
      - label:
          zh_Hans: SSL加密
        value: SSL
      - label:
          zh_Hans: START TLS加密
        value: TLS
    required: true
    type: select
  smtp_port:
    label:
      zh_Hans: 发信smtp服务器端口
    placeholder:
      zh_Hans: 发信smtp服务器端口
    required: true
    type: text-input
  smtp_server:
    label:
      zh_Hans: 发信smtp服务器地址
    placeholder:
      zh_Hans: 发信smtp服务器地址
    required: true
    type: text-input
  sender_address:
    label:
      zh_Hans: 发件人地址
    placeholder:
      zh_Hans: 发件人地址
    required: false
    type: text-input
tools:
  - tools/send_mail.yaml
`,
    'tools/send_mail.yaml': `
identity:
  name: send_mail
  label:
    zh_Hans: 发送邮件
description:
  human:
    zh_Hans: 用于发送邮件
parameters:
  - name: send_to
    type: string
    required: true
extra:
  python:
    source: tools/send_mail.py
`,
    'tools/send_mail.py': `
import smtplib

class SendMailTool(Tool):
    def _invoke(self, tool_parameters):
        return tool_parameters
`,
  }
}

function jsonProcessFixture(): Record<string, string> {
  return {
    'manifest.yaml': `
author: langgenius
name: json_process
type: plugin
version: 0.0.14
plugins:
  tools:
    - provider/json_process.yaml
`,
    'provider/json_process.yaml': `
identity:
  name: json_process
tools:
  - tools/parse.yaml
  - tools/delete.yaml
  - tools/replace.yaml
  - tools/insert.yaml
`,
    'tools/parse.yaml': jsonToolYaml({
      name: 'parse',
      label: 'JSON Parse',
      description: 'A tool for extracting JSON objects',
      source: 'tools/parse.py',
      parameters: `
- name: content
  type: string
  required: true
  human_description:
    en_US: JSON data
- name: json_filter
  type: string
  required: true
  human_description:
    en_US: JSON fields to be parsed
- name: ensure_ascii
  type: boolean
  required: false
  default: true
`,
    }),
    'tools/delete.yaml': jsonToolYaml({
      name: 'json_delete',
      label: 'JSON Delete',
      description: 'A tool for deleting JSON content',
      source: 'tools/delete.py',
      parameters: `
- name: content
  type: string
  required: true
- name: query
  type: string
  required: true
- name: ensure_ascii
  type: boolean
  required: false
  default: true
`,
    }),
    'tools/replace.yaml': jsonToolYaml({
      name: 'json_replace',
      label: 'JSON Replace',
      description: 'A tool for replacing JSON content',
      source: 'tools/replace.py',
      parameters: `
- name: content
  type: string
  required: true
- name: query
  type: string
  required: true
- name: replace_pattern
  type: string
  required: false
- name: replace_value
  type: string
  required: true
- name: value_decode
  type: boolean
  required: false
  default: false
- name: replace_model
  type: select
  required: true
  options:
    - value: key
    - value: value
    - value: pattern
- name: ensure_ascii
  type: boolean
  required: false
  default: true
`,
    }),
    'tools/insert.yaml': jsonToolYaml({
      name: 'json_insert',
      label: 'JSON Insert',
      description: 'A tool for inserting JSON content',
      source: 'tools/insert.py',
      parameters: `
- name: content
  type: string
  required: true
- name: query
  type: string
  required: true
- name: new_value
  type: string
  required: true
- name: value_decode
  type: boolean
  required: false
  default: false
- name: create_path
  type: select
  required: true
  default: 'False'
  options:
    - value: 'True'
    - value: 'False'
- name: ensure_ascii
  type: boolean
  required: false
  default: true
`,
    }),
    'tools/parse.py': `
import json
from jsonpath_ng import parse

class JSONParseTool(Tool):
    def _extract(self, content, json_filter, ensure_ascii):
        input_data = json.loads(content)
        expr = parse(json_filter)
        result = [match.value for match in expr.find(input_data)]
        return json.dumps(result, ensure_ascii=ensure_ascii)
`,
    'tools/delete.py': `
import json
from jsonpath_ng import parse

class JSONDeleteTool(Tool):
    def _delete(self, origin_json, query, ensure_ascii):
        input_data = json.loads(origin_json)
        expr = parse("$." + query.lstrip("$."))
        matches = expr.find(input_data)
        for match in matches:
            del match.context.value[match.path.fields[-1]]
        return json.dumps(input_data, ensure_ascii=ensure_ascii)
`,
    'tools/replace.py': `
import json
from jsonpath_ng import parse

class JSONReplaceTool(Tool):
    def _replace_pattern(self, content, query, replace_pattern, replace_value, ensure_ascii, value_decode):
        input_data = json.loads(content)
        expr = parse(query)
        for match in expr.find(input_data):
            new_value = match.value.replace(replace_pattern, replace_value)
            input_data = match.full_path.update(input_data, new_value)
        return json.dumps(input_data, ensure_ascii=ensure_ascii)

    def _replace_key(self, content, query, replace_value, ensure_ascii):
        input_data = json.loads(content)
        expr = parse(query)
        for match in expr.find(input_data):
            parent = match.context.value
            if isinstance(parent, dict):
                old_key = match.path.fields[0]
                parent[replace_value] = parent.pop(old_key)
        return json.dumps(input_data, ensure_ascii=ensure_ascii)

    def _replace_value(self, content, query, replace_value, ensure_ascii, value_decode):
        input_data = json.loads(content)
        expr = parse(query)
        for match in expr.find(input_data):
            input_data = match.full_path.update(input_data, replace_value)
        return json.dumps(input_data, ensure_ascii=ensure_ascii)
`,
    'tools/insert.py': `
import json
from jsonpath_ng import parse

class JSONParseTool(Tool):
    def _insert(self, origin_json, query, new_value, ensure_ascii, value_decode, index=None, create_path=False):
        input_data = json.loads(origin_json)
        expr = parse(query)
        matches = expr.find(input_data)
        for match in matches:
            if isinstance(match.value, dict):
                match.value.update(new_value)
            elif isinstance(match.value, list):
                match.value.append(new_value)
            else:
                input_data = match.full_path.update(input_data, new_value)
        return json.dumps(input_data, ensure_ascii=ensure_ascii)
`,
  }
}

function feishuDocumentFixture(): Record<string, string> {
  return {
    'manifest.yaml': `
author: langgenius
name: feishu_document
type: plugin
version: 1.0.0
plugins:
  tools:
    - provider/feishu_document.yaml
`,
    'provider/feishu_document.yaml': `
credentials_for_provider:
  auth_mode:
    required: false
    default: app
    label:
      zh_Hans: 模式
    type: select
  app_id:
    required: true
    label:
      zh_Hans: APP ID
    type: text-input
  app_secret:
    required: true
    label:
      zh_Hans: APP Secret
    type: secret-input
tools:
  - tools/search_documents.yaml
  - tools/get_document_content.yaml
  - tools/create_document.yaml
  - tools/export_document.yaml
  - tools/sign_out.yaml
`,
    'tools/search_documents.yaml': feishuToolYaml({
      name: 'search_documents',
      label: '搜索文档',
      source: 'tools/search_documents.py',
      parameters: `
- name: query
  type: string
  required: true
`,
    }),
    'tools/get_document_content.yaml': feishuToolYaml({
      name: 'get_document_content',
      label: '获取飞书云文档的内容',
      source: 'tools/get_document_content.py',
      parameters: `
- name: document_id
  type: string
  required: true
- name: mode
  type: select
  required: false
  default: markdown
  options:
    - value: text
    - value: markdown
`,
    }),
    'tools/export_document.yaml': feishuToolYaml({
      name: 'export_document',
      label: '导出文档',
      source: 'tools/export_document.py',
      parameters: `
- name: document_id
  type: string
  required: true
`,
    }),
    'tools/create_document.yaml': feishuToolYaml({
      name: 'create_document',
      label: '创建飞书文档',
      source: 'tools/create_document.py',
      parameters: `
- name: title
  type: string
  required: true
- name: content
  type: string
  required: false
- name: folder_token
  type: string
  required: false
`,
    }),
    'tools/sign_out.yaml': feishuToolYaml({
      name: 'sign_out',
      label: '退出登录',
      source: 'tools/sign_out.py',
      parameters: '',
    }),
    'tools/feishu_api_utils.py': `
class FeishuRequest:
    API_HOST = "https://open.feishu.cn"

    def search_documents(self, query, doc_types="", page_size=20, page_token=""):
        return self._data("/open-apis/search/v2/doc_wiki/search", payload={"query": query})
`,
    'tools/search_documents.py': `
from tools.feishu_api_utils import FeishuRequest

class SearchDocumentsTool(Tool):
    def _invoke(self, tool_parameters):
        client = FeishuRequest.for_tool(self)
        return client.search_documents(tool_parameters.get("query", ""))
`,
    'tools/get_document_content.py': `
from tools.feishu_api_utils import FeishuRequest

class GetDocumentContentTool(Tool):
    def _invoke(self, tool_parameters):
        client = FeishuRequest.for_tool(self)
        return client.get_document_content(
            tool_parameters.get("document_id"),
            tool_parameters.get("mode", "markdown"),
            tool_parameters.get("lang", "0"),
        )
`,
    'tools/export_document.py': `
from tools.feishu_api_utils import FeishuRequest

class ExportDocumentTool(Tool):
    def _invoke(self, tool_parameters):
        client = FeishuRequest.for_tool(self)
        return client.export_document(
            tool_parameters.get("document_id"),
            tool_parameters.get("file_extension", "docx"),
        )
`,
    'tools/create_document.py': `
from tools.feishu_api_utils import FeishuRequest

class CreateDocumentTool(Tool):
    def _invoke(self, tool_parameters):
        client = FeishuRequest.for_tool(self)
        return client.create_document(
            tool_parameters.get("title", ""),
            tool_parameters.get("content", ""),
            tool_parameters.get("folder_token", ""),
        )
`,
    'tools/sign_out.py': `
from tools.feishu_api_utils import UserSignIn

class SignOutTool(Tool):
    def _invoke(self, tool_parameters):
        return UserSignIn(
            self.runtime.credentials,
            self.runtime.user_id,
            self.session.storage,
        ).sign_out()
`,
  }
}

function feishuToolYaml(input: {
  name: string
  label: string
  source: string
  parameters: string
}) {
  return `
identity:
  name: ${input.name}
  label:
    zh_Hans: ${input.label}
parameters:${input.parameters}
extra:
  python:
    source: ${input.source}
`
}

function jsonToolYaml(input: {
  name: string
  label: string
  description: string
  source: string
  parameters: string
}) {
  return `
identity:
  name: ${input.name}
  label:
    en_US: ${input.label}
description:
  human:
    en_US: ${input.description}
parameters:${input.parameters}
extra:
  python:
    source: ${input.source}
`
}
