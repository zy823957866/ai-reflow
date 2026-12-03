import {
  readManagedEnvSecret,
  type DatabaseClient,
} from '@ai-reflow/platform'

export interface SkillImportTokenOptions {
  environment?: NodeJS.ProcessEnv
  readEnvSecret?: (
    reader: DatabaseClient,
    userId: string,
    envKey: string,
  ) => Promise<string | null>
}

/**
 * Resolve the GitHub token used by skill import.
 *
 * Managed ENV secrets take precedence over process environment variables.
 */
export async function resolveSkillImportToken(
  sql: DatabaseClient,
  userId: string,
  options: SkillImportTokenOptions = {},
) {
  const readEnvSecret = options.readEnvSecret ?? readManagedEnvSecret
  for (const envKey of ['GITHUB_TOKEN', 'GH_TOKEN']) {
    const stored = await readEnvSecret(sql, userId, envKey)
    const token = stored?.trim()
    if (token) return token
  }
  const environment = options.environment ?? process.env
  return environment.GITHUB_TOKEN?.trim()
    || environment.GH_TOKEN?.trim()
    || undefined
}
