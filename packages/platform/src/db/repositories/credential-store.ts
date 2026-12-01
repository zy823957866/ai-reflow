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
 * 将入站 MCP 访问令牌加密保存，并仅暴露摘要和掩码。
 *
 * @param transaction 当前数据库事务。
 * @param userId 当前 workspace 内部 ID。
 * @param input 暴露 ID、令牌、作用域和可选过期时间。
 * @returns 凭据内部 ID、掩码与不可逆摘要。
 */
export async function storeInboundMcpToken(
  transaction: Transaction,
  userId: string,
  input: {
    exposurePublicId: string
    token: string
    scopes: string[]
    expiresAt?: string | null
  },
) {
  const tokenHash = createHash('sha256').update(input.token).digest('hex')
  const name = `mcp-inbound-${input.exposurePublicId}-${randomBytes(4).toString('hex')}`
  const encrypted = encryptSecret(input.token)
  const maskedHint = `AI Reflow MCP · •••• ${input.token.slice(-4).toUpperCase()}`
  const [created] = await transaction<Array<{ id: string }>>`
    insert into credentials (
      user_id, name, kind, ciphertext, iv, auth_tag, key_version,
      masked_hint, metadata
    )
    values (
      ${userId}, ${name}, ${'bearer'}, ${encrypted.ciphertext},
      ${encrypted.iv}, ${encrypted.authTag}, ${1}, ${maskedHint},
      ${jsonb(transaction, {
        external: false,
        type: 'mcp-inbound',
        exposurePublicId: input.exposurePublicId,
        tokenHash,
        scopes: input.scopes,
        expiresAt: input.expiresAt ?? null,
        revokedAt: null,
      })}
    )
    returning id
  `
  return {
    credentialId: created.id,
    maskedHint,
    tokenHash,
    name,
  }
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
