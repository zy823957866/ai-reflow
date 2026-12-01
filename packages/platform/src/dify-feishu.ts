import { NodeExecutionError } from '@ai-reflow/core'
import {
  allowPrivateNetworkAccess,
  assertPublicNetworkHost,
  type HostLookup,
} from './network-safety'

type FetchImpl = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>

const FEISHU_API_ORIGIN = 'https://open.feishu.cn'
const TOKEN_PATH = '/open-apis/auth/v3/tenant_access_token/internal'
const tokenCache = new Map<string, { token: string; expiresAt: number }>()

interface FeishuExecutionContext {
  operation: string
  arguments: Record<string, unknown>
  credentials: Record<string, string>
  allowedHosts: string[]
  signal?: AbortSignal
  timeoutMs?: number
  fetchImpl?: FetchImpl
  lookupImpl?: HostLookup
}

/**
 * 执行经过审计的 Dify 飞书文档适配器。
 *
 * 只使用应用身份凭据换取 tenant_access_token，业务接口固定访问
 * open.feishu.cn；不执行插件包中的 Python，也不接受动态主机名。
 */
export async function executeDifyFeishuDocument(
  input: FeishuExecutionContext,
) {
  if (!input.allowedHosts.some((host) => host.trim().toLowerCase() === 'open.feishu.cn')) {
    throw new NodeExecutionError({
      code: 'PLUGIN_HOST_NOT_ALLOWED',
      message: '飞书插件未声明 open.feishu.cn 网络权限。',
      nodeType: 'tool',
    })
  }
  try {
    await assertPublicNetworkHost('open.feishu.cn', {
      lookupImpl: input.lookupImpl,
      allowPrivate: allowPrivateNetworkAccess(),
    })
  } catch (error) {
    throw new NodeExecutionError({
      code: 'PLUGIN_HOST_RESOLUTION_FAILED',
      message: error instanceof Error ? error.message : String(error),
      nodeType: 'tool',
      retryable: false,
    })
  }

  const client = new FeishuClient(input)
  switch (input.operation) {
    case 'search_documents':
      return client.searchDocuments(input.arguments)
    case 'list_folder':
      return client.listFolder(input.arguments)
    case 'get_document_info':
      return client.getDocumentInfo(input.arguments)
    case 'get_document_content':
      return client.getDocumentContent(input.arguments)
    case 'list_document_blocks':
      return client.listDocumentBlocks(input.arguments)
    case 'list_comments':
      return client.listComments(input.arguments)
    case 'add_comment':
      return client.addComment(input.arguments)
    case 'create_document':
      return client.createDocument(input.arguments)
    case 'write_document':
      return client.writeDocument(input.arguments)
    case 'share_document':
      return client.shareDocument(input.arguments)
    case 'replace_text':
      return client.replaceText(input.arguments)
    case 'insert_content':
      return client.insertContent(input.arguments)
    case 'delete_content':
      return client.deleteContent(input.arguments)
    case 'export_document':
      return client.exportDocument(input.arguments)
    default:
      throw new NodeExecutionError({
        code: 'PLUGIN_FEISHU_OPERATION_UNSUPPORTED',
        message: `飞书适配器不支持操作 ${input.operation}。`,
        nodeType: 'tool',
      })
  }
}

class FeishuClient {
  private readonly fetchImpl: FetchImpl
  private readonly signal: AbortSignal
  private readonly appId: string
  private readonly appSecret: string

  constructor(private readonly input: FeishuExecutionContext) {
    this.fetchImpl = input.fetchImpl ?? fetch
    this.appId = requiredCredential(input.credentials, 'app_id')
    this.appSecret = requiredCredential(input.credentials, 'app_secret')
    const timeout = AbortSignal.timeout(input.timeoutMs ?? 30_000)
    this.signal = input.signal
      ? AbortSignal.any([input.signal, timeout])
      : timeout
  }

  async searchDocuments(argumentsValue: Record<string, unknown>) {
    const types = String(argumentsValue.doc_types ?? '')
      .replaceAll('，', ',')
      .split(',')
      .map((item) => item.trim().toUpperCase())
      .filter(Boolean)
    const docFilter = types.length ? { doc_types: types } : {}
    const pageSize = clampNumber(argumentsValue.page_size, 20, 1, 20)
    const body: Record<string, unknown> = {
      query: String(argumentsValue.query ?? ''),
      doc_filter: docFilter,
      wiki_filter: { ...docFilter },
      page_size: pageSize,
    }
    const pageToken = String(argumentsValue.page_token ?? '')
    if (pageToken) body.page_token = pageToken
    const data = await this.data(
      '/open-apis/search/v2/doc_wiki/search',
      { method: 'POST', body },
    )
    const items = asArray(data.res_units).map((raw) => {
      const unit = asRecord(raw)
      const meta = asRecord(unit.result_meta)
      return {
        title: stripHighlight(unit.title_highlighted),
        summary: stripHighlight(unit.summary_highlighted),
        type: stringValue(meta.doc_types) || stringValue(unit.entity_type),
        token: stringValue(meta.token),
        url: stringValue(meta.url),
        owner: stringValue(meta.owner_name),
        update_time: meta.update_time,
      }
    })
    return {
      items,
      total: data.total,
      has_more: data.has_more === true,
      page_token: stringValue(data.page_token),
    }
  }

  async listFolder(argumentsValue: Record<string, unknown>) {
    const folder = await this.resolveToken(
      argumentsValue.folder_token,
      ['folder'],
    )
    return this.data('/open-apis/drive/v1/files', {
      method: 'GET',
      query: {
        folder_token: folder,
        page_size: clampNumber(argumentsValue.page_size, 50, 1, 200),
        page_token: String(argumentsValue.page_token ?? ''),
        order_by: 'EditedTime',
        direction: 'DESC',
      },
    })
  }

  async getDocumentInfo(argumentsValue: Record<string, unknown>) {
    const documentId = await this.resolveToken(
      argumentsValue.document_id,
      ['docx', 'docs'],
    )
    const data = await this.data(
      `/open-apis/docx/v1/documents/${encodeURIComponent(documentId)}`,
      { method: 'GET' },
    )
    const document = asRecord(data.document)
    const info: Record<string, unknown> = {
      document_id: documentId,
      title: stringValue(document.title),
      revision_id: document.revision_id,
    }
    try {
      const metas = await this.data('/open-apis/drive/v1/metas/batch_query', {
        method: 'POST',
        body: {
          request_docs: [{
            doc_token: documentId,
            doc_type: 'docx',
          }],
          with_url: true,
        },
      })
      const meta = asRecord(asArray(metas.metas)[0])
      if (Object.keys(meta).length) {
        info.url = stringValue(meta.url)
        info.owner_id = stringValue(meta.owner_id)
        info.create_time = meta.create_time
        info.latest_modify_time = meta.latest_modify_time
        info.latest_modify_user = stringValue(meta.latest_modify_user)
      }
    } catch {
      // Metadata is optional in the Dify tool; the document response remains usable.
    }
    return info
  }

  async getDocumentContent(argumentsValue: Record<string, unknown>) {
    const documentId = await this.resolveToken(
      argumentsValue.document_id,
      ['docx', 'docs'],
    )
    if (String(argumentsValue.mode ?? 'markdown') === 'text') {
      const data = await this.data(
        `/open-apis/docx/v1/documents/${encodeURIComponent(documentId)}/raw_content`,
        {
          method: 'GET',
          query: {
            lang: String(argumentsValue.lang ?? '0') || '0',
          },
        },
      )
      return stringValue(data.content)
    }
    return blocksToMarkdown(await this.allBlocks(documentId))
  }

  async listDocumentBlocks(argumentsValue: Record<string, unknown>) {
    const documentId = await this.resolveToken(
      argumentsValue.document_id,
      ['docx', 'docs'],
    )
    return this.listBlocksPage(documentId, {
      page_token: String(argumentsValue.page_token ?? ''),
      user_id_type: String(argumentsValue.user_id_type ?? 'open_id'),
      page_size: clampNumber(argumentsValue.page_size, 500, 1, 500),
    })
  }

  async listComments(argumentsValue: Record<string, unknown>) {
    const documentId = await this.resolveToken(
      argumentsValue.document_id,
      ['docx', 'docs'],
    )
    const status = String(argumentsValue.status ?? 'all')
    const data = await this.data(
      `/open-apis/drive/v1/files/${encodeURIComponent(documentId)}/comments`,
      {
        method: 'GET',
        query: {
          file_type: 'docx',
          page_size: clampNumber(argumentsValue.page_size, 50, 1, 100),
          page_token: String(argumentsValue.page_token ?? ''),
          user_id_type: 'open_id',
          ...(status === 'all'
            ? {}
            : { is_solved: status === 'solved' ? 'true' : 'false' }),
        },
      },
    )
    const comments = asArray(data.items).map((raw) => {
      const item = asRecord(raw)
      const replies = asArray(asRecord(item.reply_list).replies).map((value) => {
        const reply = asRecord(value)
        const elements = asArray(asRecord(reply.content).elements)
        return {
          user_id: reply.user_id,
          text: elements
            .map((element) =>
              stringValue(asRecord(asRecord(element).text_run).text))
            .join(''),
          create_time: reply.create_time,
        }
      })
      return {
        comment_id: item.comment_id,
        quote: stringValue(item.quote),
        is_solved: item.is_solved === true,
        create_time: item.create_time,
        replies,
      }
    })
    return {
      comments,
      has_more: data.has_more === true,
      page_token: stringValue(data.page_token),
    }
  }

  async addComment(argumentsValue: Record<string, unknown>) {
    const documentId = await this.resolveToken(
      argumentsValue.document_id,
      ['docx', 'docs'],
    )
    const content = String(argumentsValue.content ?? '').trim()
    if (!content) {
      throw new NodeExecutionError({
        code: 'PLUGIN_ARGUMENT_REQUIRED',
        message: '飞书评论内容不能为空。',
        nodeType: 'tool',
      })
    }
    return this.data(
      `/open-apis/drive/v1/files/${encodeURIComponent(documentId)}/comments`,
      {
        method: 'POST',
        query: { file_type: 'docx' },
        body: {
          reply_list: {
            replies: [{
              content: {
                elements: [{
                  type: 'text_run',
                  text_run: { text: content },
                }],
              },
            }],
          },
        },
      },
    )
  }

  async createDocument(argumentsValue: Record<string, unknown>) {
    const folder = await this.resolveToken(
      argumentsValue.folder_token,
      ['folder'],
    )
    const title = String(argumentsValue.title ?? '')
    const content = String(argumentsValue.content ?? '')
    const body: Record<string, unknown> = { title }
    if (folder) body.folder_token = folder
    const data = await this.data('/open-apis/docx/v1/documents', {
      method: 'POST',
      body,
    })
    const document = asRecord(data.document)
    const documentId = stringValue(document.document_id)
    if (content) {
      await this.writeDocumentMarkdown(documentId, content, 'end')
    }
    let url = ''
    try {
      const metas = await this.data('/open-apis/drive/v1/metas/batch_query', {
        method: 'POST',
        body: {
          request_docs: [{
            doc_token: documentId,
            doc_type: 'docx',
          }],
          with_url: true,
        },
      })
      url = stringValue(asRecord(asArray(metas.metas)[0]).url)
    } catch {
      // URL lookup is best effort, matching the Dify helper.
    }
    const shareWith = String(argumentsValue.share_with ?? '').trim()
    if (shareWith) {
      try {
        await this.grantMember(documentId, shareWith, 'full_access', true)
      } catch (error) {
        // 文档已创建成功，分享失败时把定位信息带回，避免重复创建。
        const nodeError = error instanceof NodeExecutionError ? error : undefined
        throw new NodeExecutionError({
          code: nodeError?.code ?? 'PLUGIN_FEISHU_SHARE_FAILED',
          message: `${nodeError?.message ?? (error instanceof Error ? error.message : String(error))} 文档已创建：${url || documentId}，可稍后手动分享或补齐权限后重试投放。`,
          nodeType: 'tool',
          retryable: nodeError?.retryable,
          details: {
            ...(nodeError?.details ?? {}),
            token: documentId,
            url,
          },
        })
      }
    }
    return {
      title: stringValue(document.title) || title,
      url,
      type: 'docx',
      token: documentId,
      ...(shareWith ? { shared_with: shareWith } : {}),
    }
  }

  async writeDocument(argumentsValue: Record<string, unknown>) {
    const documentId = await this.resolveToken(
      argumentsValue.document_id,
      ['docx', 'docs'],
    )
    return this.writeDocumentMarkdown(
      documentId,
      String(argumentsValue.content ?? ''),
      String(argumentsValue.position ?? 'end'),
    )
  }

  async shareDocument(argumentsValue: Record<string, unknown>) {
    const documentId = await this.resolveToken(
      argumentsValue.document_id,
      ['docx', 'docs'],
    )
    const member = String(argumentsValue.member ?? '').trim()
    const perm = String(argumentsValue.perm ?? 'view')
    if (!member) {
      throw new NodeExecutionError({
        code: 'PLUGIN_ARGUMENT_REQUIRED',
        message: '飞书文档分享对象不能为空。',
        nodeType: 'tool',
      })
    }
    return this.grantMember(
      documentId,
      member,
      perm,
      argumentsValue.need_notification !== false,
    )
  }

  private async grantMember(
    documentId: string,
    member: string,
    perm: string,
    needNotification: boolean,
  ) {
    if (!['view', 'edit', 'full_access'].includes(perm)) {
      throw new NodeExecutionError({
        code: 'PLUGIN_ARGUMENT_INVALID',
        message: '飞书文档权限只能是 view、edit 或 full_access。',
        nodeType: 'tool',
      })
    }
    const memberType = member.startsWith('oc_')
      ? 'openchat'
      : member.startsWith('ou_')
        ? 'openid'
        : member.includes('@')
          ? 'email'
          : ''
    if (!memberType) {
      throw new NodeExecutionError({
        code: 'PLUGIN_ARGUMENT_INVALID',
        message: '分享对象必须是邮箱、open_id 或群 ID。',
        nodeType: 'tool',
      })
    }
    return this.data(
      `/open-apis/drive/v1/permissions/${encodeURIComponent(documentId)}/members`,
      {
        method: 'POST',
        query: {
          type: 'docx',
          need_notification: needNotification ? 'true' : 'false',
        },
        body: {
          member_type: memberType,
          member_id: member,
          perm,
          type: memberType === 'openchat' ? 'chat' : 'user',
        },
      },
    )
  }

  async replaceText(argumentsValue: Record<string, unknown>) {
    const documentId = await this.resolveToken(
      argumentsValue.document_id,
      ['docx', 'docs'],
    )
    const find = String(argumentsValue.find ?? '')
    if (!find) {
      throw new NodeExecutionError({
        code: 'PLUGIN_ARGUMENT_REQUIRED',
        message: '飞书替换文本不能为空。',
        nodeType: 'tool',
      })
    }
    const replace = String(argumentsValue.replace ?? '')
    const matchCase = argumentsValue.match_case !== false
    const blocks = await this.allBlocks(documentId)
    const requests: Record<string, unknown>[] = []
    let replacements = 0
    for (const block of blocks) {
      const blockRecord = asRecord(block)
      const key = textKey(blockRecord.block_type)
      if (!key) continue
      const elements = asArray(asRecord(blockRecord[key]).elements)
      let changed = false
      for (const rawElement of elements) {
        const element = asRecord(rawElement)
        const run = asRecord(element.text_run)
        const content = stringValue(run.content)
        if (!content) continue
        const next = replaceLiteral(content, find, replace, matchCase)
        if (next.value === content) continue
        run.content = next.value
        replacements += next.count
        changed = true
      }
      if (changed) {
        requests.push({
          block_id: blockRecord.block_id,
          update_text_elements: { elements },
        })
      }
    }
    for (let index = 0; index < requests.length; index += 200) {
      await this.data(
        `/open-apis/docx/v1/documents/${encodeURIComponent(documentId)}/blocks/batch_update`,
        {
          method: 'PATCH',
          query: { document_revision_id: -1 },
          body: { requests: requests.slice(index, index + 200) },
        },
      )
    }
    return {
      document_id: documentId,
      replacements,
      blocks_changed: requests.length,
    }
  }

  async insertContent(argumentsValue: Record<string, unknown>) {
    const documentId = await this.resolveToken(
      argumentsValue.document_id,
      ['docx', 'docs'],
    )
    const heading = String(argumentsValue.heading ?? '')
    const blocks = await this.allBlocks(documentId)
    const range = headingRange(topLevelBlocks(blocks), heading)
    const index = String(argumentsValue.location ?? 'section_end') === 'after_heading'
      ? range.start + 1
      : range.end
    const converted = await this.convertMarkdown(
      String(argumentsValue.content ?? ''),
    )
    const first = asArray(converted.first_level_block_ids)
      .filter((value): value is string => typeof value === 'string')
    const descendants = asArray(converted.blocks)
    if (!first.length) {
      return { document_id: documentId, inserted_blocks: 0 }
    }
    await this.insertDescendants(documentId, first, descendants, index)
    return {
      document_id: documentId,
      inserted_blocks: descendants.length,
      index,
    }
  }

  async deleteContent(argumentsValue: Record<string, unknown>) {
    const documentId = await this.resolveToken(
      argumentsValue.document_id,
      ['docx', 'docs'],
    )
    const heading = String(argumentsValue.heading ?? '')
    if (heading) {
      const blocks = await this.allBlocks(documentId)
      const range = headingRange(topLevelBlocks(blocks), heading)
      await this.data(
        `/open-apis/docx/v1/documents/${encodeURIComponent(documentId)}/blocks/${encodeURIComponent(documentId)}/children/batch_delete`,
        {
          method: 'DELETE',
          query: { document_revision_id: -1 },
          body: { start_index: range.start, end_index: range.end },
        },
      )
      return {
        document_id: documentId,
        deleted_blocks: range.end - range.start,
      }
    }
    const blockIds = String(argumentsValue.block_ids ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
    if (!blockIds.length) {
      throw new NodeExecutionError({
        code: 'PLUGIN_ARGUMENT_REQUIRED',
        message: '删除飞书文档内容时必须提供标题或 block_ids。',
        nodeType: 'tool',
      })
    }
    const blocks = await this.allBlocks(documentId)
    const targets = blockDeleteTargets(blocks, blockIds)
    for (const target of targets) {
      await this.data(
        `/open-apis/docx/v1/documents/${encodeURIComponent(documentId)}/blocks/${encodeURIComponent(target.parentId)}/children/batch_delete`,
        {
          method: 'DELETE',
          query: { document_revision_id: -1 },
          body: { start_index: target.index, end_index: target.index + 1 },
        },
      )
    }
    return { document_id: documentId, deleted_blocks: targets.length }
  }

  async exportDocument(argumentsValue: Record<string, unknown>) {
    const documentId = await this.resolveToken(
      argumentsValue.document_id,
      ['docx', 'docs'],
    )
    const extension = String(argumentsValue.file_extension ?? 'docx')
    if (!['docx', 'pdf'].includes(extension)) {
      throw new NodeExecutionError({
        code: 'PLUGIN_ARGUMENT_INVALID',
        message: '飞书文档导出格式只能是 docx 或 pdf。',
        nodeType: 'tool',
      })
    }
    const created = await this.data('/open-apis/drive/v1/export_tasks', {
      method: 'POST',
      body: {
        file_extension: extension,
        token: documentId,
        type: 'docx',
      },
    })
    const ticket = stringValue(created.ticket)
    let result: Record<string, unknown> = {}
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const polled = await this.data(
        `/open-apis/drive/v1/export_tasks/${encodeURIComponent(ticket)}`,
        {
          method: 'GET',
          query: { token: documentId },
        },
      )
      result = asRecord(polled.result)
      const status = result.job_status
      if (status === 0) break
      if (status !== 1 && status !== 2 && status !== null && status !== undefined) {
        throw new NodeExecutionError({
          code: 'PLUGIN_FEISHU_EXPORT_FAILED',
          message: '飞书文档导出任务失败。',
          nodeType: 'tool',
        })
      }
      await delay(1500, this.signal)
    }
    if (result.job_status !== 0) {
      throw new NodeExecutionError({
        code: 'PLUGIN_TIMEOUT',
        message: '飞书文档导出一分钟内未完成。',
        nodeType: 'tool',
        retryable: true,
      })
    }
    const content = await this.binaryRequest(
      `/open-apis/drive/v1/export_tasks/file/${encodeURIComponent(stringValue(result.file_token))}/download`,
    )
    return {
      fileName: `${stringValue(result.file_name) || documentId}.${extension}`,
      mimeType: extension === 'pdf'
        ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      contentBase64: Buffer.from(content).toString('base64'),
    }
  }

  private async writeDocumentMarkdown(
    documentId: string,
    content: string,
    position: string,
  ) {
    const converted = await this.convertMarkdown(content)
    const first = asArray(converted.first_level_block_ids)
      .filter((value): value is string => typeof value === 'string')
    const descendants = asArray(converted.blocks)
    if (!first.length) {
      return {
        document_id: documentId,
        inserted_blocks: 0,
      }
    }
    const data = await this.insertDescendants(
      documentId,
      first,
      descendants,
      position === 'start' ? 0 : undefined,
    )
    return {
      document_id: documentId,
      inserted_blocks: descendants.length,
      document_revision_id: data.document_revision_id,
    }
  }

  private convertMarkdown(content: string) {
    return this.data('/open-apis/docx/v1/documents/blocks/convert', {
      method: 'POST',
      body: {
        content_type: 'markdown',
        content,
      },
    })
  }

  private insertDescendants(
    documentId: string,
    childrenId: string[],
    descendants: unknown[],
    index?: number,
  ) {
    return this.data(
      `/open-apis/docx/v1/documents/${encodeURIComponent(documentId)}/blocks/${encodeURIComponent(documentId)}/descendant`,
      {
        method: 'POST',
        query: { document_revision_id: -1 },
        body: {
          children_id: childrenId,
          descendants,
          ...(index === undefined ? {} : { index }),
        },
      },
    )
  }

  private listBlocksPage(
    documentId: string,
    options: {
      page_token?: string
      user_id_type?: string
      page_size?: number
    },
  ) {
    return this.data(
      `/open-apis/docx/v1/documents/${encodeURIComponent(documentId)}/blocks`,
      {
        method: 'GET',
        query: {
          page_size: options.page_size ?? 500,
          page_token: options.page_token ?? '',
          user_id_type: options.user_id_type ?? 'open_id',
          document_revision_id: -1,
        },
      },
    )
  }

  private async allBlocks(documentId: string) {
    const blocks: Record<string, unknown>[] = []
    let pageToken = ''
    for (let page = 0; page < 50; page += 1) {
      const data = await this.listBlocksPage(documentId, {
        page_token: pageToken,
        user_id_type: 'open_id',
        page_size: 500,
      })
      blocks.push(...asArray(data.items).map(asRecord))
      pageToken = stringValue(data.page_token)
      if (data.has_more !== true || !pageToken) return blocks
    }
    throw new NodeExecutionError({
      code: 'PLUGIN_FEISHU_DOCUMENT_TOO_LARGE',
      message: '飞书文档块数量超过自动读取上限。',
      nodeType: 'tool',
    })
  }

  private async resolveToken(
    value: unknown,
    kinds: string[],
  ) {
    const text = String(value ?? '').trim()
    if (!text || !/^https?:\/\//.test(text)) return text
    const url = new URL(text)
    const parts = url.pathname.split('/').filter(Boolean)
    for (let index = 0; index < parts.length - 1; index += 1) {
      const part = parts[index]!
      if (kinds.includes(part)) return parts[index + 1]!
      if (part === 'wiki' && parts[index + 1] !== 'settings') {
        const data = await this.data('/open-apis/wiki/v2/spaces/get_node', {
          method: 'GET',
          query: { token: parts[index + 1] },
        })
        const node = asRecord(data.node)
        if (node.obj_token) return stringValue(node.obj_token)
      }
    }
    throw new NodeExecutionError({
      code: 'PLUGIN_FEISHU_TOKEN_INVALID',
      message: '无法从飞书链接中识别文档或文件夹 token。',
      nodeType: 'tool',
    })
  }

  private async data(
    path: string,
    options: {
      method?: string
      query?: Record<string, unknown>
      body?: unknown
    } = {},
  ) {
    const token = await this.tenantAccessToken()
    const payload = await this.jsonRequest(path, {
      ...options,
      token,
    })
    if (payload.code !== 0) {
      throw new NodeExecutionError({
        code: 'PLUGIN_FEISHU_API_ERROR',
        message: `飞书接口返回错误${payload.code === undefined ? '' : `（${String(payload.code)}）`}。`,
        nodeType: 'tool',
        retryable: false,
      })
    }
    return asRecord(payload.data)
  }

  private async tenantAccessToken() {
    const cacheKey = `${this.appId}\n${this.appSecret}`
    const cached = tokenCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token
    const payload = await this.jsonRequest(TOKEN_PATH, {
      method: 'POST',
      body: {
        app_id: this.appId,
        app_secret: this.appSecret,
      },
      token: undefined,
    })
    const token = stringValue(payload.tenant_access_token)
    if (payload.code !== 0 || !token) {
      throw new NodeExecutionError({
        code: 'PLUGIN_FEISHU_AUTH_FAILED',
        message: '飞书应用凭据换取 tenant_access_token 失败。',
        nodeType: 'tool',
        retryable: false,
      })
    }
    const expiresIn = Number(payload.expire)
    tokenCache.set(cacheKey, {
      token,
      expiresAt: Date.now() + (Number.isFinite(expiresIn) ? expiresIn : 7200) * 1000,
    })
    return token
  }

  private async jsonRequest(
    path: string,
    options: {
      method?: string
      query?: Record<string, unknown>
      body?: unknown
      token: string | undefined
    },
  ) {
    const url = new URL(path, FEISHU_API_ORIGIN)
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value === undefined || value === null || value === '') continue
      url.searchParams.set(key, String(value))
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json; charset=utf-8',
      'User-Agent': 'ai-reflow',
    }
    if (options.token) headers.Authorization = `Bearer ${options.token}`
    let response: Response
    try {
      response = await this.fetchImpl(url, {
        method: options.method ?? 'GET',
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: this.signal,
        redirect: 'manual',
      })
    } catch (error) {
      if (this.input.signal?.aborted) throw error
      if (this.signal.aborted) {
        throw new NodeExecutionError({
          code: 'PLUGIN_TIMEOUT',
          message: '飞书接口请求超时。',
          nodeType: 'tool',
          retryable: true,
        })
      }
      throw new NodeExecutionError({
        code: 'PLUGIN_NETWORK_FAILED',
        message: '无法连接飞书接口。',
        nodeType: 'tool',
        retryable: true,
      })
    }
    const contentType = response.headers.get('content-type') ?? ''
    if (!response.ok) {
      const payload = contentType.includes('json')
        ? await response.json().catch(() => ({}))
        : {}
      const record = asRecord(payload)
      const upstreamCode = record.code
      const upstreamMessage = safeUpstreamMessage(
        stringValue(record.msg) || stringValue(record.message),
        this.appSecret,
      )
      if (response.status === 403 || upstreamCode === 99991672) {
        throw new NodeExecutionError({
          code: 'PLUGIN_FEISHU_PERMISSION_DENIED',
          message: upstreamMessage
            ? `飞书应用缺少所需权限：${upstreamMessage}`
            : '飞书应用缺少调用该接口所需权限。',
          nodeType: 'tool',
          retryable: false,
          details: {
            status: response.status,
            ...(upstreamCode === undefined ? {} : { feishuCode: upstreamCode }),
          },
        })
      }
      throw new NodeExecutionError({
        code: `PLUGIN_HTTP_${response.status}`,
        message: upstreamMessage
          ? `飞书接口请求失败（${response.status}）：${upstreamMessage}`
          : `飞书接口请求失败（${response.status}）。`,
        nodeType: 'tool',
        retryable: response.status === 429 || response.status >= 500,
        details: {
          status: response.status,
          ...(upstreamCode === undefined ? {} : { feishuCode: upstreamCode }),
        },
      })
    }
    if (!contentType.includes('json')) {
      throw new NodeExecutionError({
        code: 'PLUGIN_FEISHU_RESPONSE_INVALID',
        message: '飞书接口返回了非 JSON 响应。',
        nodeType: 'tool',
      })
    }
    return asRecord(await response.json())
  }

  private async binaryRequest(path: string) {
    const token = await this.tenantAccessToken()
    const response = await this.fetchImpl(new URL(path, FEISHU_API_ORIGIN), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        'User-Agent': 'ai-reflow',
      },
      signal: this.signal,
      redirect: 'manual',
    })
    if (!response.ok) {
      throw new NodeExecutionError({
        code: `PLUGIN_HTTP_${response.status}`,
        message: `飞书文件下载失败（${response.status}）。`,
        nodeType: 'tool',
        retryable: response.status === 429 || response.status >= 500,
      })
    }
    return new Uint8Array(await response.arrayBuffer())
  }
}

function requiredCredential(credentials: Record<string, string>, key: string) {
  const value = credentials[key]?.trim()
  if (!value) {
    throw new NodeExecutionError({
      code: 'PLUGIN_CREDENTIAL_MISSING',
      message: `飞书插件缺少凭据 ${key}。`,
      nodeType: 'tool',
    })
  }
  return value
}

function clampNumber(
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number,
) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.max(minimum, Math.min(maximum, Math.trunc(number)))
}

const HEADING_KEYS = new Map(
  Array.from({ length: 9 }, (_, index) => [3 + index, `heading${index + 1}`]),
)

const TEXT_KEYS = new Map<number, string>([
  [2, 'text'],
  [12, 'bullet'],
  [13, 'ordered'],
  [14, 'code'],
  [15, 'quote'],
  [17, 'todo'],
  ...HEADING_KEYS,
])

const CODE_LANGUAGES = new Map<number, string>([
  [1, ''],
  [7, 'bash'],
  [8, 'csharp'],
  [9, 'cpp'],
  [10, 'c'],
  [12, 'css'],
  [22, 'go'],
  [24, 'html'],
  [28, 'json'],
  [29, 'java'],
  [30, 'javascript'],
  [32, 'kotlin'],
  [39, 'markdown'],
  [43, 'php'],
  [49, 'python'],
  [52, 'ruby'],
  [53, 'rust'],
  [56, 'sql'],
  [60, 'shell'],
  [61, 'swift'],
  [63, 'typescript'],
  [66, 'xml'],
  [67, 'yaml'],
])

function blocksToMarkdown(blocks: Record<string, unknown>[]) {
  const byId = new Map(
    blocks.map((block) => [String(block.block_id ?? ''), block]),
  )
  const root = blocks.find((block) => block.block_type === 1)
  const lines: string[] = []

  function render(
    blockId: string,
    depth: number,
    orderedIndex: { value: number },
  ) {
    const block = byId.get(blockId)
    if (!block) return
    const kind = Number(block.block_type)
    const indent = '  '.repeat(depth)
    const key = TEXT_KEYS.get(kind)
    let childDepth = depth
    if (key) {
      const body = asRecord(block[key])
      const text = inlineMarkdown(asArray(body.elements))
      if (HEADING_KEYS.has(kind)) {
        lines.push(`${'#'.repeat(kind - 2)} ${text}`)
      } else if (kind === 12) {
        lines.push(`${indent}- ${text}`)
        childDepth = depth + 1
      } else if (kind === 13) {
        orderedIndex.value += 1
        lines.push(`${indent}${orderedIndex.value}. ${text}`)
        childDepth = depth + 1
      } else if (kind === 14) {
        const language = CODE_LANGUAGES.get(Number(asRecord(body.style).language)) ?? ''
        lines.push(`\`\`\`${language}\n${text}\n\`\`\``)
      } else if (kind === 15) {
        lines.push(`> ${text}`)
      } else if (kind === 17) {
        lines.push(`${indent}- [${asRecord(body.style).done === true ? 'x' : ' '}] ${text}`)
        childDepth = depth + 1
      } else {
        lines.push(depth ? `${indent}${text}` : text)
      }
    } else if (kind === 22) {
      lines.push('---')
    } else if (kind === 27) {
      lines.push(`![image](${stringValue(asRecord(block.image).token)})`)
    } else if (kind === 31) {
      const table = asRecord(block.table)
      const columns = Math.max(1, Number(asRecord(table.property).column_size) || 1)
      const cells = asArray(table.cells)
        .map((cellId) => cellText(byId, String(cellId)))
      for (let index = 0; index < cells.length; index += columns) {
        lines.push(`| ${cells.slice(index, index + columns).join(' | ')} |`)
        if (index === 0) lines.push(`|${' --- |'.repeat(columns)}`)
      }
      return
    }
    let counter = { value: 0 }
    for (const child of asArray(block.children)) {
      const childKind = Number(byId.get(String(child))?.block_type)
      if (childKind !== 13) counter = { value: 0 }
      render(String(child), childDepth, counter)
    }
  }

  if (root) {
    const title = inlineMarkdown(asArray(asRecord(root.page).elements))
    if (title) lines.push(`# ${title}`)
    let counter = { value: 0 }
    for (const child of asArray(root.children)) {
      const childKind = Number(byId.get(String(child))?.block_type)
      if (childKind !== 13) counter = { value: 0 }
      render(String(child), 0, counter)
    }
  }
  return `${lines.filter(Boolean).join('\n\n').trim()}\n`
}

function inlineMarkdown(elements: unknown[]) {
  let output = ''
  for (const raw of elements) {
    const element = asRecord(raw)
    const run = asRecord(element.text_run)
    if (Object.keys(run).length) {
      let text = String(run.content ?? '')
      const style = asRecord(run.text_element_style)
      if (style.inline_code === true) {
        text = `\`${text}\``
      } else {
        if (style.bold === true) text = `**${text}**`
        if (style.italic === true) text = `*${text}*`
        if (style.strikethrough === true) text = `~~${text}~~`
      }
      const link = stringValue(asRecord(style.link).url)
      if (link) text = `[${text}](${decodeURIComponent(link)})`
      output += text
      continue
    }
    const mentionDoc = asRecord(element.mention_doc)
    if (Object.keys(mentionDoc).length) {
      output += `[${stringValue(mentionDoc.title) || stringValue(mentionDoc.url)}](${stringValue(mentionDoc.url)})`
      continue
    }
    const mentionUser = asRecord(element.mention_user)
    if (Object.keys(mentionUser).length) {
      output += `@${stringValue(mentionUser.user_id)}`
      continue
    }
    const equation = asRecord(element.equation)
    if (Object.keys(equation).length) {
      output += `$${String(equation.content ?? '').trim()}$`
    }
  }
  return output
}

function cellText(
  byId: Map<string, Record<string, unknown>>,
  cellId: string,
) {
  const cell = byId.get(cellId)
  return asArray(cell?.children)
    .map((child) => {
      const block = asRecord(byId.get(String(child)))
      const key = TEXT_KEYS.get(Number(block.block_type))
      return key
        ? inlineMarkdown(asArray(asRecord(block[key]).elements))
        : ''
    })
    .filter(Boolean)
    .join(' ')
    .replaceAll('|', '\\|')
    .replaceAll('\n', ' ')
}

function textKey(value: unknown) {
  return TEXT_KEYS.get(Number(value))
}

function replaceLiteral(
  source: string,
  find: string,
  replacement: string,
  matchCase: boolean,
) {
  const flags = matchCase ? 'g' : 'gi'
  const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  let count = 0
  const value = source.replace(new RegExp(escaped, flags), () => {
    count += 1
    return replacement
  })
  return { value, count }
}

function topLevelBlocks(blocks: Record<string, unknown>[]) {
  const byId = new Map(
    blocks.map((block) => [String(block.block_id ?? ''), block]),
  )
  const root = blocks.find((block) => block.block_type === 1)
  return asArray(root?.children)
    .map((child) => byId.get(String(child)))
    .filter((block): block is Record<string, unknown> => Boolean(block))
}

function headingRange(
  children: Record<string, unknown>[],
  heading: string,
) {
  const wanted = heading.trim().replace(/^#+/, '').trim().toLowerCase()
  for (let index = 0; index < children.length; index += 1) {
    const block = children[index]!
    const kind = Number(block.block_type)
    const key = HEADING_KEYS.get(kind)
    if (!key) continue
    const title = inlineMarkdown(asArray(asRecord(block[key]).elements))
      .trim()
      .toLowerCase()
    if (title !== wanted) continue
    let end = index + 1
    while (end < children.length) {
      const nextKind = Number(children[end]!.block_type)
      if (HEADING_KEYS.has(nextKind) && nextKind <= kind) break
      end += 1
    }
    return { start: index, end }
  }
  const titles = children
    .map((block) => {
      const key = HEADING_KEYS.get(Number(block.block_type))
      return key
        ? inlineMarkdown(asArray(asRecord(block[key]).elements)).trim()
        : ''
    })
    .filter(Boolean)
  throw new NodeExecutionError({
    code: 'PLUGIN_FEISHU_HEADING_NOT_FOUND',
    message: `未找到飞书文档标题“${heading}”。可用标题：${titles.join('、') || '无'}。`,
    nodeType: 'tool',
  })
}

function blockDeleteTargets(
  blocks: Record<string, unknown>[],
  blockIds: string[],
) {
  const byId = new Map(
    blocks.map((block) => [String(block.block_id ?? ''), block]),
  )
  const targets = blockIds.map((blockId) => {
    const block = byId.get(blockId)
    if (!block) {
      throw new NodeExecutionError({
        code: 'PLUGIN_FEISHU_BLOCK_NOT_FOUND',
        message: `未找到飞书文档块 ${blockId}。`,
        nodeType: 'tool',
      })
    }
    const parentId = stringValue(block.parent_id)
    const siblings = asArray(byId.get(parentId)?.children).map(String)
    const index = siblings.indexOf(blockId)
    if (index < 0) {
      throw new NodeExecutionError({
        code: 'PLUGIN_FEISHU_BLOCK_NOT_FOUND',
        message: `飞书文档块 ${blockId} 不在父级子块列表中。`,
        nodeType: 'tool',
      })
    }
    return { parentId, index }
  })
  return targets.sort((left, right) =>
    left.parentId.localeCompare(right.parentId) || right.index - left.index)
}

function delay(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, milliseconds)
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(new NodeExecutionError({
        code: 'PLUGIN_TIMEOUT',
        message: '飞书操作已取消。',
        nodeType: 'tool',
      }))
    }, { once: true })
  })
}

function stripHighlight(value: unknown) {
  return stringValue(value).replace(/<\/?h[bl]?>|<\/?em>/g, '')
}

function safeUpstreamMessage(value: string, secret: string) {
  const withoutSecret = secret
    ? value.replaceAll(secret, '[redacted]')
    : value
  return withoutSecret.slice(0, 1200)
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function stringValue(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}
