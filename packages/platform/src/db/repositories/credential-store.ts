import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto'
import { AppError } from '@ai-reflow/core'
import { loadEnvironment } from '../../config'
import { sanitizeEndpoint } from '../../mcp-market/normalize'
import { resolveSecretRef } from '../../secrets'
import type { DatabaseClient } from '../client'
import { jsonb, type Transaction } from './helpers'

/**
 * 将 secret:// 引用加密后保存为 workspace 凭据。
 *
 * 数据库只保存密文和掩码；同名引用可重复使用，不会覆盖已有密文。
 *
 * @param transaction 当前数据库事务。
 * @param userId 当前 workspace 内部 ID。
 * @param secretRef 外部密钥引用。
 * @param input 凭据类型和展示来源。
 * @returns 凭据内部 ID。
 */
export async function resolveSecretReference(
  transaction: Transaction,
  userId: string,
  secretRef: string,
  input: {
    kind?: 'api_key' | 'bearer' | 'basic' | 'oauth2' | 'hmac'
    source: string
  },
) {
  if (!secretRef.startsWith('secret://')) {
    throw new AppError({
      code: 'SECRET_REF_REQUIRED',
      message: '凭据只能通过 secret:// 引用保存。',
      status: 422,
    })
  }
  const name = secretRef.split('/').filter(Boolean).at(-1) ?? 'default'
  const [existing] = await transaction<Array<{ id: string }>>`
    select id
    from credentials
    where user_id = ${userId}
      and name = ${name}
    limit 1
  `
  if (existing) return existing.id
  const encrypted = encryptSecret(secretRef)
  const [created] = await transaction<Array<{ id: string }>>`
    insert into credentials (
      user_id, name, kind, ciphertext, iv, auth_tag, key_version,
      masked_hint, metadata
    )
    values (
      ${userId}, ${name}, ${input.kind ?? 'api_key'}, ${encrypted.ciphertext},
      ${encrypted.iv}, ${encrypted.authTag}, ${1},
      ${`${input.source} · •••• ${name.slice(-4).toUpperCase()}`},
      ${jsonb(transaction, { external: true, secretRefName: name })}
    )
    returning id
  `
  return created.id
}

/**
 * 加密保存模型连接的真实 API Key，只返回掩码。
 *
 * 与 secret:// 引用不同，这里保存的是可直接用于供应商调用的明文密钥；
 * 数据库只保留 AES-256-GCM 密文，前端只能读取掩码。
 *
 * @param transaction 当前数据库事务。
 * @param userId 当前 workspace 内部 ID。
 * @param apiKey 供应商 API Key。
 * @param provider 供应商标识，用于掩码展示。
 * @returns 凭据内部 ID 与掩码。
 */
export async function storeModelApiKey(
  transaction: Transaction,
  userId: string,
  apiKey: string,
  provider: string,
) {
  const name = `model-api-key-${randomBytes(6).toString('hex')}`
  const encrypted = encryptSecret(apiKey)
  const maskedHint = `${provider} · •••• ${maskTail(apiKey)}`
  const [created] = await transaction<Array<{ id: string }>>`
    insert into credentials (
      user_id, name, kind, ciphertext, iv, auth_tag, key_version,
      masked_hint, metadata
    )
    values (
      ${userId}, ${name}, ${'api_key'}, ${encrypted.ciphertext},
      ${encrypted.iv}, ${encrypted.authTag}, ${1}, ${maskedHint},
      ${jsonb(transaction, {
        external: false,
        type: 'model-api-key',
        provider,
      })}
    )
    returning id
  `
  return { credentialId: created.id, maskedHint }
}

/**
 * 加密保存 MCP endpoint 或认证材料。
 *
 * endpoint 的完整 URL 可能直接包含访问凭证，因此只允许写入 credentials，
 * 调用方不得把明文复制到连接表、操作计划、日志或事件。
 */
export async function storeMcpSecret(
  transaction: Transaction,
  userId: string,
  input: {
    type: 'mcp-endpoint' | 'mcp-auth'
    value: string
    label: string
    authType?: string
    entryId?: string
  },
) {
  const name = `mcp-secret-${randomBytes(6).toString('hex')}`
  const encrypted = encryptSecret(input.value)
  const endpoint = input.type === 'mcp-endpoint'
    ? sanitizeEndpoint(input.value)
    : undefined
  const maskedHint = input.type === 'mcp-endpoint'
    ? `MCP 地址 · ${endpoint!.endpointLabel}`
    : `MCP 凭据 · •••• ${maskTail(input.value)}`
  const [created] = await transaction<Array<{ id: string }>>`
    insert into credentials (
      user_id, name, kind, ciphertext, iv, auth_tag, key_version,
      masked_hint, metadata
    )
    values (
      ${userId}, ${name}, ${input.type === 'mcp-auth' ? 'bearer' : 'api_key'},
      ${encrypted.ciphertext}, ${encrypted.iv}, ${encrypted.authTag}, ${1},
      ${maskedHint},
      ${jsonb(transaction, {
        external: false,
        type: input.type,
        label: input.label,
        ...(endpoint
          ? {
              host: endpoint.host,
              endpointLabel: endpoint.endpointLabel,
            }
          : {}),
        ...(input.authType ? { authType: input.authType } : {}),
        ...(input.entryId ? { entryId: input.entryId } : {}),
      })}
    )
    returning id
  `
  return {
    credentialId: created.id,
    maskedHint,
    name,
    host: endpoint?.host,
    endpointLabel: endpoint?.endpointLabel,
  }
}

export type ManagedSecretCategory = 'mcp' | 'env'

export interface ManagedMcpKeyInput {
  name: string
  category?: ManagedSecretCategory
  authType?: 'bearer' | 'api-key' | 'custom-header'
  key?: string
  headerName?: string
  envKey?: string
  description?: string
}

/**
 * 查询系统设置中可供 MCP 连接复用的密钥。
 *
 * 只返回掩码、类型和使用数量，密文与明文都不会进入 DTO。
 *
 * @param sql 数据库连接。
 * @param userId 当前用户内部 ID。
 * @returns 密钥元数据列表。
 */
export async function listManagedMcpKeys(
  sql: DatabaseClient,
  userId: string,
) {
  const rows = await sql<Array<{
    id: string
    name: string
    masked_hint: string
    metadata: Record<string, unknown> | null
    created_at: Date
    updated_at: Date
    used_by: number
  }>>`
    select
      c.id, c.name, c.masked_hint, c.metadata, c.created_at, c.updated_at,
      (
        select count(*)::int
        from mcp_connections m
        where m.user_id = c.user_id
          and m.credential_id = c.id
      ) as used_by
    from credentials c
    where c.user_id = ${userId}
      and c.metadata->>'type' in ('mcp-auth', 'env-secret')
      and c.metadata->>'managed' = 'true'
    order by c.updated_at desc
  `
  return rows.map((row) => ({
    id: row.id,
    name: managedKeyLabel(row),
    category: managedKeyCategory(row.metadata),
    authType: managedKeyAuthType(row.metadata),
    headerName: stringMetadata(row.metadata, 'headerName'),
    envKey: stringMetadata(row.metadata, 'envKey'),
    description: stringMetadata(row.metadata, 'description'),
    maskedHint: row.masked_hint,
    usedBy: row.used_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }))
}

/**
 * 创建可复用的 MCP 密钥。
 *
 * custom-header 的值以 JSON 保存，与连接执行时的 header 解析格式保持一致。
 *
 * @param transaction 当前数据库事务。
 * @param userId 当前用户内部 ID。
 * @param input 展示名称、认证方式与一次性密钥值。
 * @returns 新建密钥元数据。
 */
export async function createManagedMcpKey(
  transaction: Transaction,
  userId: string,
  input: ManagedMcpKeyInput,
) {
  const category = input.category ?? 'mcp'
  if (!input.key) {
    throw new AppError({
      code: 'MCP_KEY_VALUE_REQUIRED',
      message: '请填写密钥值。',
      status: 422,
    })
  }
  if (category === 'env') {
    if (!input.envKey) {
      throw new AppError({
        code: 'ENV_SECRET_KEY_REQUIRED',
        message: 'ENV 密钥需要填写环境变量名。',
        status: 422,
      })
    }
    await assertManagedEnvKeyAvailable(transaction, userId, input.envKey)
    const encrypted = encryptSecret(input.key)
    const [created] = await transaction<Array<{
      id: string
      created_at: Date
      updated_at: Date
    }>>`
      insert into credentials (
        user_id, name, kind, ciphertext, iv, auth_tag, key_version,
        masked_hint, metadata
      )
      values (
        ${userId}, ${`env-secret-${randomBytes(6).toString('hex')}`},
        ${'api_key'}, ${encrypted.ciphertext}, ${encrypted.iv},
        ${encrypted.authTag}, ${1}, ${managedKeyMask(input.key, category)},
        ${jsonb(transaction, {
          external: false,
          type: 'env-secret',
          category,
          managed: true,
          label: input.name,
          envKey: input.envKey,
          ...(input.description ? { description: input.description } : {}),
        })}
      )
      returning id, created_at, updated_at
    `
    return {
      id: created.id,
      name: input.name,
      category,
      authType: 'bearer' as const,
      envKey: input.envKey,
      description: input.description ?? '',
      maskedHint: managedKeyMask(input.key, category),
      usedBy: 0,
      createdAt: created.created_at,
      updatedAt: created.updated_at,
    }
  }
  if (!input.authType) {
    throw new AppError({
      code: 'MCP_KEY_AUTH_REQUIRED',
      message: 'MCP 密钥需要选择认证方式。',
      status: 422,
    })
  }
  const storedValue = input.authType === 'custom-header'
    ? JSON.stringify({ [input.headerName!]: input.key })
    : input.key
  const encrypted = encryptSecret(storedValue)
  const name = `mcp-key-${randomBytes(6).toString('hex')}`
  const [created] = await transaction<Array<{
    id: string
    created_at: Date
    updated_at: Date
  }>>`
    insert into credentials (
      user_id, name, kind, ciphertext, iv, auth_tag, key_version,
      masked_hint, metadata
    )
    values (
      ${userId}, ${name}, ${input.authType === 'bearer' ? 'bearer' : 'api_key'},
      ${encrypted.ciphertext}, ${encrypted.iv}, ${encrypted.authTag}, ${1},
      ${managedKeyMask(input.key, category)},
      ${jsonb(transaction, {
        external: false,
        type: 'mcp-auth',
        category,
        managed: true,
        label: input.name,
        authType: input.authType,
        ...(input.headerName ? { headerName: input.headerName } : {}),
        ...(input.description ? { description: input.description } : {}),
      })}
    )
    returning id, created_at, updated_at
  `
  return {
    id: created.id,
    name: input.name,
    category,
    authType: input.authType,
    headerName: input.headerName,
    envKey: '',
    description: input.description ?? '',
    maskedHint: managedKeyMask(input.key, category),
    usedBy: 0,
    createdAt: created.created_at,
    updatedAt: created.updated_at,
  }
}

/**
 * 更新可复用的 MCP 密钥元数据；未提供 key 时保留原密文。
 *
 * @param transaction 当前数据库事务。
 * @param userId 当前用户内部 ID。
 * @param keyId 凭据内部 ID。
 * @param input 部分更新字段。
 * @returns 更新后的密钥元数据。
 */
export async function updateManagedMcpKey(
  transaction: Transaction,
  userId: string,
  keyId: string,
  input: Partial<ManagedMcpKeyInput>,
) {
  const existing = await requireManagedSecret(transaction, userId, keyId)
  const category = managedKeyCategory(existing.metadata)
  const label = input.name ?? managedKeyLabel(existing)
  const description = input.description
    ?? stringMetadata(existing.metadata, 'description')
  if (category === 'env') {
    const existingEnvKey = stringMetadata(existing.metadata, 'envKey')
    const envKey = input.envKey ?? existingEnvKey
    if (!envKey) {
      throw new AppError({
        code: 'ENV_SECRET_KEY_REQUIRED',
        message: 'ENV 密钥需要填写环境变量名。',
        status: 422,
      })
    }
    if (envKey !== existingEnvKey) {
      await assertManagedEnvKeyAvailable(
        transaction,
        userId,
        envKey,
        keyId,
      )
    }
    const encrypted = input.key ? encryptSecret(input.key) : null
    const metadata = {
      ...existing.metadata,
      external: false,
      type: 'env-secret',
      category,
      managed: true,
      label,
      envKey,
      description,
    }
    const [updated] = await transaction<Array<{
      id: string
      masked_hint: string
      metadata: Record<string, unknown>
      created_at: Date
      updated_at: Date
    }>>`
      update credentials
      set
        ciphertext = ${encrypted?.ciphertext ?? existing.ciphertext},
        iv = ${encrypted?.iv ?? existing.iv},
        auth_tag = ${encrypted?.authTag ?? existing.auth_tag},
        masked_hint = ${input.key
          ? managedKeyMask(input.key, category)
          : existing.masked_hint},
        metadata = ${jsonb(transaction, metadata)},
        updated_at = now()
      where user_id = ${userId}
        and id = ${keyId}
      returning id, masked_hint, metadata, created_at, updated_at
    `
    return {
      id: updated.id,
      name: managedKeyLabel(updated),
      category,
      authType: 'bearer' as const,
      envKey: stringMetadata(updated.metadata, 'envKey'),
      description: stringMetadata(updated.metadata, 'description'),
      maskedHint: updated.masked_hint,
      usedBy: 0,
      createdAt: updated.created_at,
      updatedAt: updated.updated_at,
    }
  }
  const existingAuthType = managedKeyAuthType(existing.metadata)
  const authType = input.authType ?? existingAuthType
  const existingHeaderName = stringMetadata(existing.metadata, 'headerName')
  if (authType === 'custom-header' && !input.headerName && !existingHeaderName) {
    throw new AppError({
      code: 'MCP_KEY_HEADER_REQUIRED',
      message: '自定义 Header 认证需要填写 Header 名称。',
      status: 422,
    })
  }
  const headerName = authType === 'custom-header'
    ? input.headerName ?? existingHeaderName
    : ''
  const authTypeChanged = authType !== existingAuthType
  const headerNameChanged = Boolean(
    input.headerName !== undefined
    && input.headerName !== existingHeaderName,
  )
  if (!input.key && (authTypeChanged || headerNameChanged)) {
    throw new AppError({
      code: 'MCP_KEY_VALUE_REQUIRED',
      message: '切换认证方式或 Header 名称时，请重新填写密钥值。',
      status: 422,
    })
  }
  const encrypted = input.key
    ? encryptSecret(
        authType === 'custom-header'
          ? JSON.stringify({ [headerName!]: input.key })
          : input.key,
      )
    : null
  const metadata = {
    ...existing.metadata,
    external: false,
    type: 'mcp-auth',
    category,
    managed: true,
    label,
    authType,
    ...(headerName ? { headerName } : {}),
    description,
  }
  if (!headerName) delete metadata.headerName
  const [updated] = await transaction<Array<{
    id: string
    masked_hint: string
    metadata: Record<string, unknown>
    created_at: Date
    updated_at: Date
  }>>`
    update credentials
    set
      kind = ${authType === 'bearer' ? 'bearer' : 'api_key'},
      ciphertext = ${encrypted?.ciphertext ?? existing.ciphertext},
      iv = ${encrypted?.iv ?? existing.iv},
      auth_tag = ${encrypted?.authTag ?? existing.auth_tag},
      masked_hint = ${input.key
        ? managedKeyMask(input.key, category)
        : existing.masked_hint},
      metadata = ${jsonb(transaction, metadata)},
      updated_at = now()
    where user_id = ${userId}
      and id = ${keyId}
    returning id, masked_hint, metadata, created_at, updated_at
  `
  if (authTypeChanged) {
    await transaction`
      update mcp_connections
      set auth_type = ${authType}, updated_at = now()
      where user_id = ${userId}
        and credential_id = ${keyId}
    `
  }
  const [{ used_by: usedBy }] = await transaction<Array<{ used_by: number }>>`
    select count(*)::int as used_by
    from mcp_connections
    where user_id = ${userId}
      and credential_id = ${keyId}
  `
  return {
    id: updated.id,
    name: managedKeyLabel(updated),
    category,
    authType: managedKeyAuthType(updated.metadata),
    headerName: stringMetadata(updated.metadata, 'headerName'),
    envKey: '',
    description: stringMetadata(updated.metadata, 'description'),
    maskedHint: updated.masked_hint,
    usedBy,
    createdAt: updated.created_at,
    updatedAt: updated.updated_at,
  }
}

/**
 * 删除未被 MCP 连接引用的可复用密钥。
 *
 * @param sql 数据库连接。
 * @param userId 当前用户内部 ID。
 * @param keyId 凭据内部 ID。
 * @returns 删除确认。
 */
export async function removeManagedMcpKey(
  sql: DatabaseClient,
  userId: string,
  keyId: string,
) {
  await requireManagedSecret(sql, userId, keyId)
  const [{ count }] = await sql<Array<{ count: number }>>`
    select count(*)::int as count
    from mcp_connections
    where user_id = ${userId}
      and credential_id = ${keyId}
  `
  if (count > 0) {
    throw new AppError({
      code: 'MCP_KEY_IN_USE',
      message: `该密钥正在被 ${count} 个 MCP 连接使用，请先解除绑定。`,
      status: 409,
      details: { usedBy: count },
    })
  }
  await sql`
    delete from credentials
    where user_id = ${userId}
      and id = ${keyId}
      and metadata->>'type' in ('mcp-auth', 'env-secret')
      and metadata->>'managed' = 'true'
  `
  return { deleted: true as const }
}

/**
 * 校验密钥归属和用途，供 MCP 连接绑定前调用。
 *
 * @param reader 数据库连接或事务。
 * @param userId 当前用户内部 ID。
 * @param keyId 凭据内部 ID。
 * @returns 密钥认证方式与可选 Header 名称。
 */
export async function resolveManagedMcpKey(
  reader: DatabaseClient | Transaction,
  userId: string,
  keyId: string,
) {
  const row = await requireManagedMcpKey(reader, userId, keyId)
  return {
    id: row.id,
    authType: managedKeyAuthType(row.metadata),
    headerName: stringMetadata(row.metadata, 'headerName'),
  }
}

/**
 * 读取 managed MCP 密钥明文，仅供编辑表单按需回显。
 *
 * custom-header 的密文保存为 JSON，这里只返回 metadata 指定 Header 的实际值。
 *
 * @param reader 数据库连接或事务。
 * @param userId 当前用户内部 ID。
 * @param keyId 凭据内部 ID。
 * @returns 可直接用于认证的密钥值。
 */
export async function revealManagedMcpKey(
  reader: DatabaseClient | Transaction,
  userId: string,
  keyId: string,
) {
  const row = await requireManagedSecret(reader, userId, keyId)
  const value = decryptSecretWithKey(row, loadEnvironment().ENCRYPTION_KEY)
  if (
    managedKeyCategory(row.metadata) !== 'mcp'
    || managedKeyAuthType(row.metadata) !== 'custom-header'
  ) {
    return value
  }

  const headerName = stringMetadata(row.metadata, 'headerName')
  try {
    const headers = JSON.parse(value) as Record<string, unknown>
    const headerValue = headers[headerName]
    if (typeof headerValue === 'string') return headerValue
  } catch {
    // 统一在下方转换为可诊断的服务端错误。
  }
  throw new AppError({
    code: 'MCP_KEY_SECRET_INVALID',
    message: '密钥内容格式异常，请重新填写密钥值。',
    status: 500,
  })
}

export async function readManagedEnvSecret(
  reader: DatabaseClient | Transaction,
  userId: string,
  envKey: string,
) {
  const [row] = await reader<Array<{
    ciphertext: string
    iv: string
    auth_tag: string
  }>>`
    select ciphertext, iv, auth_tag
    from credentials
    where user_id = ${userId}
      and metadata->>'type' = 'env-secret'
      and metadata->>'managed' = 'true'
      and metadata->>'envKey' = ${envKey}
    limit 1
  `
  if (!row) return null
  return decryptSecretWithKey(row, loadEnvironment().ENCRYPTION_KEY)
}

async function requireManagedSecret(
  reader: DatabaseClient | Transaction,
  userId: string,
  keyId: string,
) {
  const [row] = await reader<Array<{
    id: string
    ciphertext: string
    iv: string
    auth_tag: string
    masked_hint: string
    metadata: Record<string, unknown> | null
    created_at: Date
    updated_at: Date
  }>>`
    select
      id, ciphertext, iv, auth_tag, masked_hint, metadata, created_at, updated_at
    from credentials
    where user_id = ${userId}
      and id = ${keyId}
      and metadata->>'type' in ('mcp-auth', 'env-secret')
      and metadata->>'managed' = 'true'
    limit 1
  `
  if (!row) {
    throw new AppError({
      code: 'MCP_KEY_NOT_FOUND',
      message: '密钥不存在或已被删除。',
      status: 404,
    })
  }
  return row
}

async function requireManagedMcpKey(
  reader: DatabaseClient | Transaction,
  userId: string,
  keyId: string,
) {
  const row = await requireManagedSecret(reader, userId, keyId)
  if (managedKeyCategory(row.metadata) !== 'mcp') {
    throw new AppError({
      code: 'MCP_KEY_NOT_FOUND',
      message: '密钥不存在或已被删除。',
      status: 404,
    })
  }
  return row
}

async function assertManagedEnvKeyAvailable(
  reader: DatabaseClient | Transaction,
  userId: string,
  envKey: string,
  excludeKeyId?: string,
) {
  const rows = excludeKeyId
    ? await reader<Array<{ id: string }>>`
        select id
        from credentials
        where user_id = ${userId}
          and metadata->>'type' = 'env-secret'
          and metadata->>'managed' = 'true'
          and metadata->>'envKey' = ${envKey}
          and id <> ${excludeKeyId}
        limit 1
      `
    : await reader<Array<{ id: string }>>`
        select id
        from credentials
        where user_id = ${userId}
          and metadata->>'type' = 'env-secret'
          and metadata->>'managed' = 'true'
          and metadata->>'envKey' = ${envKey}
        limit 1
      `
  const [row] = rows
  if (!row) return
  throw new AppError({
    code: 'ENV_SECRET_KEY_EXISTS',
    message: `环境变量 ${envKey} 已存在，请直接编辑原密钥。`,
    status: 409,
    details: { envKey },
  })
}

function managedKeyLabel(row: {
  metadata: Record<string, unknown> | null
}) {
  return stringMetadata(row.metadata, 'label') || '未命名密钥'
}

function managedKeyCategory(
  metadata: Record<string, unknown> | null,
): ManagedSecretCategory {
  if (metadata?.category === 'env' || metadata?.type === 'env-secret') {
    return 'env'
  }
  return 'mcp'
}

function managedKeyAuthType(
  metadata: Record<string, unknown> | null,
): 'bearer' | 'api-key' | 'custom-header' {
  const value = metadata?.authType
  return value === 'bearer'
    || value === 'api-key'
    || value === 'custom-header'
    ? value
    : 'bearer' as const
}

function stringMetadata(
  metadata: Record<string, unknown> | null,
  key: string,
) {
  const value = metadata?.[key]
  return typeof value === 'string' ? value : ''
}

function managedKeyMask(
  value: string,
  category: ManagedSecretCategory,
) {
  return `${category === 'env' ? 'ENV' : 'MCP'} 密钥 · •••• ${maskTail(value)}`
}

/**
 * 读取指定类型的 MCP 加密材料。
 *
 * @param sql 数据库连接或事务。
 * @param userId 当前用户内部 ID。
 * @param credentialId 凭据内部 ID。
 * @param expectedType endpoint 或认证材料类型。
 * @returns 解密后的明文；类型、归属或记录不匹配时返回 null。
 */
export async function readMcpSecret(
  sql: DatabaseClient | Transaction,
  userId: string,
  credentialId: string,
  expectedType: 'mcp-endpoint' | 'mcp-auth',
) {
  const [row] = await sql<Array<{
    ciphertext: string
    iv: string
    auth_tag: string
    metadata: Record<string, unknown> | null
  }>>`
    select ciphertext, iv, auth_tag, metadata
    from credentials
    where user_id = ${userId}
      and id = ${credentialId}
    limit 1
  `
  if (
    !row
    || row.metadata?.external !== false
    || row.metadata.type !== expectedType
  ) {
    return null
  }
  return decryptSecretWithKey(row, loadEnvironment().ENCRYPTION_KEY)
}

/**
 * 加密保存插件供应商凭据。
 *
 * 数据库只保留密文和掩码，插件安装表通过 credential_id 引用该记录。
 * 凭据名使用随机值，避免不同插件共用 api_key 时发生唯一键冲突。
 *
 * @param transaction 当前数据库事务。
 * @param userId 当前用户内部 ID。
 * @param input 插件、凭据键、真实值和展示来源。
 * @returns 凭据内部 ID 与掩码。
 */
export async function storePluginCredential(
  transaction: Transaction,
  userId: string,
  input: {
    entryId: string
    credentialKey: string
    value: string
    authType: 'api-key' | 'oauth' | 'bearer'
    source: string
  },
) {
  const name = `plugin-credential-${randomBytes(6).toString('hex')}`
  const encrypted = encryptSecret(input.value)
  const maskedHint = pluginCredentialMask(input.source, input.value)
  const [created] = await transaction<Array<{ id: string }>>`
    insert into credentials (
      user_id, name, kind, ciphertext, iv, auth_tag, key_version,
      masked_hint, metadata
    )
    values (
      ${userId}, ${name}, ${credentialKindForAuth(input.authType)},
      ${encrypted.ciphertext}, ${encrypted.iv}, ${encrypted.authTag}, ${1},
      ${maskedHint},
      ${jsonb(transaction, {
        external: false,
        type: 'plugin-credential',
        entryId: input.entryId,
        credentialKey: input.credentialKey,
      })}
    )
    returning id
  `
  return { credentialId: created.id, maskedHint }
}

/**
 * 读取插件保存的真实凭据值。
 *
 * 只有 metadata 明确标记为同一插件、同一凭据键的内部凭据才会解密；
 * 模型 API Key、入站 MCP 令牌和旧 secret:// 引用都不会从这里返回。
 *
 * @param sql 数据库连接或事务。
 * @param userId 当前用户内部 ID。
 * @param credentialId 凭据内部 ID。
 * @param expected 插件条目与凭据键。
 * @returns 凭据明文；类型或归属不匹配时返回 null。
 */
export async function readPluginCredential(
  sql: DatabaseClient | Transaction,
  userId: string,
  credentialId: string,
  expected: {
    entryId: string
    credentialKey: string
  },
) {
  const [row] = await sql<Array<{
    ciphertext: string
    iv: string
    auth_tag: string
    metadata: Record<string, unknown> | null
  }>>`
    select ciphertext, iv, auth_tag, metadata
    from credentials
    where user_id = ${userId}
      and id = ${credentialId}
    limit 1
  `
  return decryptPluginCredential(
    row,
    loadEnvironment().ENCRYPTION_KEY,
    expected,
  )
}

/**
 * 校验并解密插件凭据。
 *
 * @param row 凭据密文和 metadata。
 * @param encryptionKey 当前部署的加密主密钥。
 * @param expected 插件条目与凭据键。
 * @returns 凭据明文；类型或归属不匹配时返回 null。
 */
export function decryptPluginCredential(
  row: {
    ciphertext: string
    iv: string
    auth_tag: string
    metadata: Record<string, unknown> | null
  } | undefined,
  encryptionKey: string,
  expected: {
    entryId: string
    credentialKey: string
  },
) {
  if (
    !row
    || row.metadata?.external !== false
    || row.metadata.type !== 'plugin-credential'
    || row.metadata.entryId !== expected.entryId
    || row.metadata.credentialKey !== expected.credentialKey
  ) {
    return null
  }
  return decryptSecretWithKey(row, encryptionKey)
}

/**
 * 解析插件运行所需凭据。
 *
 * 新插件凭据直接从数据库解密；尚未重填的旧插件仍可回退到
 * secret://env/NAME 引用，保证升级期间已有安装继续运行。
 *
 * @param sql 数据库连接或事务。
 * @param userId 当前用户内部 ID。
 * @param input 插件、凭据键与凭据内部 ID。
 * @returns 明文与来源；两种来源都不可用时返回 null。
 */
export async function resolvePluginCredentialValue(
  sql: DatabaseClient | Transaction,
  userId: string,
  input: {
    entryId: string
    credentialKey: string
    credentialId: string
  },
) {
  const stored = await readPluginCredential(
    sql,
    userId,
    input.credentialId,
    {
      entryId: input.entryId,
      credentialKey: input.credentialKey,
    },
  )
  if (stored !== null) {
    return { value: stored, source: 'database' as const }
  }
  const reference = await readExternalSecretReference(
    sql,
    userId,
    input.credentialId,
  )
  if (!reference) return null
  return {
    value: await resolveSecretRef(reference),
    source: 'environment' as const,
  }
}

/**
 * 读取模型连接保存的 API Key 明文。
 *
 * 只有 metadata.type 为 model-api-key 的凭据会被解密；secret:// 引用
 * 仍然依赖 worker 环境变量解析，避免把引用字符串误当成 API Key 使用。
 *
 * @param sql 数据库连接或事务。
 * @param userId 当前 workspace 内部 ID。
 * @param credentialId 凭据内部 ID。
 * @returns API Key 明文；不是模型 API Key 时返回 null。
 */
export async function readModelApiKey(
  sql: DatabaseClient | Transaction,
  userId: string,
  credentialId: string,
) {
  const [row] = await sql<Array<{
    ciphertext: string
    iv: string
    auth_tag: string
    metadata: { type?: string } | null
  }>>`
    select ciphertext, iv, auth_tag, metadata
    from credentials
    where user_id = ${userId}
      and id = ${credentialId}
    limit 1
  `
  if (!row || row.metadata?.type !== 'model-api-key') return null
  return decryptSecret(row)
}

/**
 * 读取外部 secret:// 凭据引用，仅供 worker 在内存中解析后调用插件。
 *
 * 仅 metadata.external=true 的凭据允许读取，模型 API Key、入站 MCP 令牌等
 * 内部凭据不会通过该入口暴露。
 *
 * @param sql 数据库连接或事务。
 * @param userId 当前 workspace 内部 ID。
 * @param credentialId 凭据内部 ID。
 * @returns secret:// 引用；非外部凭据或缺失时返回 null。
 */
export async function readExternalSecretReference(
  sql: DatabaseClient | Transaction,
  userId: string,
  credentialId: string,
) {
  const [row] = await sql<Array<{
    ciphertext: string
    iv: string
    auth_tag: string
    metadata: Record<string, unknown> | null
  }>>`
    select ciphertext, iv, auth_tag, metadata
    from credentials
    where user_id = ${userId}
      and id = ${credentialId}
    limit 1
  `
  return decryptExternalSecretReference(
    row,
    loadEnvironment().ENCRYPTION_KEY,
  )
}

/**
 * 校验并解密外部凭据引用。
 *
 * @param row 凭据密文和 metadata。
 * @param encryptionKey 当前部署的加密主密钥。
 * @returns secret:// 引用；不是外部凭据时返回 null。
 */
export function decryptExternalSecretReference(
  row: {
    ciphertext: string
    iv: string
    auth_tag: string
    metadata: Record<string, unknown> | null
  } | undefined,
  encryptionKey: string,
) {
  if (!row || row.metadata?.external !== true) return null
  const value = decryptSecretWithKey(row, encryptionKey)
  return value.startsWith('secret://') ? value : null
}

/**
 * 使用 AES-256-GCM 加密凭据值。
 *
 * @param value 需要落库的密钥或 secret:// 引用。
 * @returns 数据库 ciphertext、iv 和 auth tag。
 */
function encryptSecret(value: string) {
  const key = createHash('sha256')
    .update(loadEnvironment().ENCRYPTION_KEY)
    .digest()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([
    cipher.update(value, 'utf8'),
    cipher.final(),
  ]).toString('base64')
  return {
    ciphertext,
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
  }
}

/**
 * 解密加密凭据。
 *
 * @param row 数据库密文、iv 和 auth tag。
 * @returns 凭据明文。
 */
function decryptSecret(row: {
  ciphertext: string
  iv: string
  auth_tag: string
}) {
  return decryptSecretWithKey(row, loadEnvironment().ENCRYPTION_KEY)
}

function decryptSecretWithKey(
  row: {
    ciphertext: string
    iv: string
    auth_tag: string
  },
  encryptionKey: string,
) {
  const key = createHash('sha256')
    .update(encryptionKey)
    .digest()
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(row.iv, 'base64'),
  )
  decipher.setAuthTag(Buffer.from(row.auth_tag, 'base64'))
  return Buffer.concat([
    decipher.update(Buffer.from(row.ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8')
}

/**
 * 取密钥末四位用于掩码展示。
 *
 * @param value 密钥值。
 * @returns 大写末四位。
 */
function maskTail(value: string) {
  return value.slice(-4).toUpperCase()
}

/**
 * 生成不会暴露短密钥的插件凭据掩码。
 *
 * @param source 插件展示名称。
 * @param value 真实凭据值。
 * @returns 带来源和受限尾串的掩码。
 */
function pluginCredentialMask(source: string, value: string) {
  const tail = value.length >= 8 ? ` ${maskTail(value)}` : ''
  return `${source} · ••••${tail}`
}

/**
 * 把 API 认证方式映射为数据库凭据类型。
 *
 * @param authType 页面认证方式。
 * @returns 数据库 kind。
 */
function credentialKindForAuth(
  authType: 'api-key' | 'oauth' | 'bearer',
) {
  if (authType === 'oauth') return 'oauth2'
  if (authType === 'bearer') return 'bearer'
  return 'api_key'
}
