import { AppError } from '@ai-reflow/core'

export interface DifyImportCredential {
  key: string
  value: string
  authType?: 'api-key' | 'oauth' | 'bearer'
}

/**
 * 校验 Dify 导入时提交的凭据覆盖了所选工具实际引用的键。
 *
 * @param input 插件声明凭据、所选方法引用凭据和用户填写值。
 * @returns 可直接交给安装流程的凭据。
 */
export function validateDifyActivationCredentials(input: {
  declaredKeys: string[]
  allowedKeys?: string[]
  requiredKeys: string[]
  credentials: DifyImportCredential[]
}) {
  const declared = new Set(input.declaredKeys)
  const allowed = new Set(input.allowedKeys ?? input.requiredKeys)
  const required = new Set(input.requiredKeys)
  const seen = new Set<string>()
  for (const credential of input.credentials) {
    if (seen.has(credential.key)) {
      throw new AppError({
        code: 'DIFY_CREDENTIAL_DUPLICATE',
        message: `凭据 ${credential.key} 重复提交。`,
        status: 422,
        details: { key: credential.key },
      })
    }
    seen.add(credential.key)
    if (!declared.has(credential.key)) {
      throw new AppError({
        code: 'DIFY_CREDENTIAL_UNKNOWN',
        message: `Dify 插件未声明凭据 ${credential.key}。`,
        status: 422,
        details: { key: credential.key },
      })
    }
    if (!allowed.has(credential.key)) {
      throw new AppError({
        code: 'DIFY_CREDENTIAL_UNUSED',
        message: `凭据 ${credential.key} 未被所选工具使用，请勿提交。`,
        status: 422,
        details: { key: credential.key },
      })
    }
    if (!credential.value.trim()) {
      throw new AppError({
        code: 'DIFY_CREDENTIAL_VALUE_REQUIRED',
        message: `凭据 ${credential.key} 不能为空。`,
        status: 422,
        details: { key: credential.key },
      })
    }
  }
  const missing = [...required].filter((key) => !seen.has(key))
  if (missing.length) {
    throw new AppError({
      code: 'DIFY_CREDENTIAL_REQUIRED',
      message: `所选工具缺少必需凭据：${missing.join('、')}。`,
      status: 422,
      details: { missing },
    })
  }
  return input.credentials
}

/**
 * 导入后安装插件：新安装走一次性计划，已有安装只更新凭据并启用。
 *
 * @param input 导入结果、凭据和插件仓储方法。
 * @returns 安装 DTO 或安装阻断原因。
 */
export async function activateImportedDifyPlugin(input: {
  entryId: string
  version: string
  credentials: DifyImportCredential[]
  listInstalls: () => Promise<Array<{
    entryId: string
    installId: string
  }>>
  createInstallPlan: (input: {
    entryId: string
    action: 'install'
    version: string
  }) => Promise<{
    planId: string
    idempotencyKey: string
    canInstall: boolean
    blockers: string[]
  }>
  install: (input: {
    planId: string
    idempotencyKey: string
    highRiskConfirmed: boolean
    credentials: DifyImportCredential[]
  }) => Promise<unknown>
  updateInstall: (
    installId: string,
    input: {
      credentials: DifyImportCredential[]
      enabled: true
    },
  ) => Promise<unknown>
}) {
  const existing = (await input.listInstalls())
    .find((install) => install.entryId === input.entryId)
  if (existing) {
    const install = await input.updateInstall(existing.installId, {
      credentials: input.credentials,
      enabled: true,
    })
    return {
      install,
      activation: {
        status: 'enabled' as const,
        blockers: [] as string[],
      },
    }
  }
  const plan = await input.createInstallPlan({
    entryId: input.entryId,
    action: 'install',
    version: input.version,
  })
  if (!plan.canInstall) {
    return {
      activation: {
        status: 'blocked' as const,
        blockers: plan.blockers,
      },
    }
  }
  const install = await input.install({
    planId: plan.planId,
    idempotencyKey: plan.idempotencyKey,
    highRiskConfirmed: true,
    credentials: input.credentials,
  })
  return {
    install,
    activation: {
      status: 'enabled' as const,
      blockers: [] as string[],
    },
  }
}
