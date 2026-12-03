import { z } from 'zod'

export interface LocalRunnerCapabilities {
  version: string
  os: string
  arch: string
  bins: string[]
}

export interface LocalRunnerSummary {
  runnerId: string
  name: string
  status: 'active' | 'revoked'
  online: boolean
  capabilities: LocalRunnerCapabilities
  lastSeenAt?: string
  createdAt: string
}

export interface LocalRunnerPairingCode {
  code: string
  expiresAt: string
}

export interface LocalRunnerPairResult {
  runnerId: string
  token: string
}

export interface LocalRunnerJobPayload {
  installId: string
  grantId: string
  bin: string
  args: string[]
  stdin?: string
  timeoutMs: number
  conversationId?: string
  invocationId?: string
}

export interface LocalRunnerJob {
  id: string
  kind: 'exec_bin' | 'install_runtime'
  payload: Record<string, unknown>
  timeoutMs: number
  expiresAt: string
}

export interface LocalRunnerJobResult {
  ok: boolean
  output?: string
  exitCode?: number
  error?: {
    code: string
    message: string
  }
}

export const localRunnerPairSchema = z.object({
  code: z.string().trim().min(6).max(32),
  name: z.string().trim().min(1).max(120),
  capabilities: z.object({
    version: z.string().trim().min(1).max(40),
    os: z.string().trim().min(1).max(40),
    arch: z.string().trim().min(1).max(40),
    bins: z.array(z.string().trim().min(1).max(120)).max(200).default([]),
  }),
})

export const localRunnerHeartbeatSchema = z.object({
  capabilities: localRunnerPairSchema.shape.capabilities,
})

export const localRunnerCompleteSchema = z.object({
  result: z.object({
    ok: z.boolean(),
    output: z.string().max(200_000).optional(),
    exitCode: z.number().int().optional(),
    error: z.object({
      code: z.string().trim().min(1).max(120),
      message: z.string().trim().min(1).max(4000),
    }).optional(),
  }),
})

export const skillRuntimeGrantSchema = z.object({
  bins: z.array(z.string().trim().min(1).max(120)).min(1).max(20),
})
