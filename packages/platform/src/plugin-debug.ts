import {
  AppError,
  NodeExecutionError,
} from '@ai-reflow/core'
import type { DatabaseClient } from './db/client'
import { McpRepository } from './db/repositories/mcp-repository'
import { PluginRepository } from './db/repositories/plugin-repository'
import { resolvePluginCredentialValue } from './db/repositories/credential-store'
import { executePluginMethod } from './plugin-executor'

export interface PluginMethodDebugResult {
  /** 实际使用的执行协议 */
  protocol: 'http' | 'mcp' | 'transform' | 'daemon'
  /** 从校验到返回的总耗时 */
  durationMs: number
  /** 归一化后的方法返回值 */
  result: unknown
}

/**
 * 直接调试一个已安装插件方法。
 *
 * 与工作流、Agent 共用 PluginRepository 的安装校验和同一套执行器，
 * 确保调试结果能代表真实调用；MCP 方法复用 McpRepository 的调用与审计。
 *
 * @param input 数据库、workspace、插件、方法和参数。
 * @returns 协议、耗时与结果。
 */
export async function debugPluginMethod(input: {
  sql: DatabaseClient
  userId: string
  entryId: string
  methodId: string
  arguments: Record<string, unknown>
}): Promise<PluginMethodDebugResult> {
  const startedAt = performance.now()
  const repository = new PluginRepository(input.sql, input.userId)
  const resolved = await repository.getExecutableMethod(
    input.entryId,
    input.methodId,
  )
  const execution = resolved.method.execution
  if (!execution) {
    throw new NodeExecutionError({
      code: 'PLUGIN_METHOD_EXECUTION_MISSING',
      message: `插件方法 ${input.methodId} 缺少执行适配器。`,
      nodeType: 'tool',
    })
  }
  if (execution.protocol === 'mcp') {
    const envelope = await new McpRepository(
      input.sql,
      input.userId,
    ).callTool(
      String(execution.serverId ?? input.entryId),
      String(execution.toolName ?? input.methodId),
      input.arguments,
    )
    return {
      protocol: 'mcp',
      durationMs: Math.round(performance.now() - startedAt),
      result: envelope.structuredContent ?? envelope.result,
    }
  }
  const credentials: Record<string, string> = {}
  for (const credential of resolved.credentials) {
    let stored: Awaited<ReturnType<typeof resolvePluginCredentialValue>>
    try {
      stored = await resolvePluginCredentialValue(
        input.sql,
        input.userId,
        {
          entryId: input.entryId,
          credentialKey: credential.key,
          credentialId: credential.credentialId,
        },
      )
    } catch (error) {
      throw new NodeExecutionError({
        code: error instanceof AppError
          ? error.code
          : 'PLUGIN_CREDENTIAL_RESOLVE_FAILED',
        message: error instanceof Error ? error.message : String(error),
        nodeType: 'tool',
        retryable: false,
      })
    }
    if (!stored) {
      throw new NodeExecutionError({
        code: 'PLUGIN_CREDENTIAL_MISSING',
        message: `插件凭据 ${credential.key} 没有可用的数据库密文或 secret:// 引用。`,
        nodeType: 'tool',
      })
    }
    credentials[credential.key] = stored.value
  }
  const result = await executePluginMethod({
    method: resolved.method,
    arguments: input.arguments,
    credentials,
    allowedHosts: resolved.permissions.network,
    timeoutMs: 20_000,
  })
  return {
    protocol: execution.protocol,
    durationMs: Math.round(performance.now() - startedAt),
    result,
  }
}
