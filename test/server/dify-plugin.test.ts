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
  assert.deepEqual(reader?.inputSchema.required, ['url'])
  const properties = reader?.inputSchema.properties as Record<string, Record<string, unknown>>
  assert.equal(properties.url?.type, 'string')
  assert.equal(properties.url?.description, '网页链接')
  assert.equal(properties.limit?.type, 'number')
  assert.equal(properties.limit?.default, 3)
  assert.deepEqual(properties.format?.enum, ['markdown', 'text'])

  const tokenizer = preview.tools.find((tool) => tool.id === 'tokenizer')
  assert.equal(tokenizer?.status, 'needs_manual')
  assert.match(tokenizer?.reason ?? '', /源码/)

  assert.deepEqual(preview.credentials, [{
    key: 'api_key',
    envName: 'DIFY_LANGGENIUS_JINA_TOOL_API_KEY',
    required: false,
    label: 'API 密钥',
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
