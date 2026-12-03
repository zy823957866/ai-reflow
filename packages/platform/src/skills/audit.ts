import type {
  SkillAuditFinding,
  SkillAuditSummary,
  SkillRiskLevel,
  SkillRuntimeRequirement,
  SkillScriptDeclaration,
} from '@ai-reflow/core'
import { SKILL_ALLOWED_DEPENDENCIES } from '@ai-reflow/core'

const DANGEROUS_PATTERNS: Array<{
  pattern: RegExp
  level: 'warn' | 'fail'
  code: string
  message: string
}> = [
  {
    pattern: /\beval\s*\(/,
    level: 'fail',
    code: 'SKILL_SCRIPT_EVAL',
    message: '脚本使用了 eval()，无法静态确认执行内容。',
  },
  {
    pattern: /\bexec\s*\(/,
    level: 'fail',
    code: 'SKILL_SCRIPT_EXEC',
    message: '脚本使用了 exec()，无法静态确认执行内容。',
  },
  {
    pattern: /\bsubprocess\b|\bos\.system\s*\(/,
    level: 'warn',
    code: 'SKILL_SCRIPT_PROCESS',
    message: '脚本可能启动外部进程，需要人工复核。',
  },
  {
    pattern: /\bsocket\b|\bctypes\b/,
    level: 'warn',
    code: 'SKILL_SCRIPT_NETWORK',
    message: '脚本直接使用 socket/ctypes，可能绕过域名白名单。',
  },
  {
    pattern: /\bpickle\.loads?\b/,
    level: 'warn',
    code: 'SKILL_SCRIPT_PICKLE',
    message: '脚本反序列化 pickle 数据，存在代码执行风险。',
  },
]

const INJECTION_PATTERN = /ignore (all )?(previous|prior) instructions|忽略(以上|之前|前面)的?(所有)?指令/i

export interface SkillAuditInput {
  files: Array<{
    path: string
    size: number
    text?: string
    binary?: boolean
  }>
  body: string
  scripts: SkillScriptDeclaration[]
  runtime?: SkillRuntimeRequirement
  license?: string
}

/**
 * 对技能包执行内部静态审计。
 *
 * @param input 文件清单、SKILL.md 正文与脚本声明。
 * @returns pass/warn/fail 结论和逐条发现。
 */
export function auditSkillPackage(input: SkillAuditInput): SkillAuditSummary {
  const findings: SkillAuditFinding[] = []

  if (Buffer.byteLength(input.body, 'utf8') > 20_000) {
    findings.push({
      code: 'SKILL_BODY_TOO_LONG',
      level: 'fail',
      message: 'SKILL.md 正文超过 20k 字符，无法作为系统指令注入。',
    })
  }
  if (!input.license?.trim()) {
    findings.push({
      code: 'SKILL_LICENSE_MISSING',
      level: 'warn',
      message: '技能包未声明许可证，分发前需要确认授权。',
    })
  }
  if (input.runtime?.bins.length) {
    findings.push({
      code: 'SKILL_LOCAL_RUNTIME_REQUIRED',
      level: 'warn',
      message: `技能需要在本机执行：${input.runtime.bins.join(', ')}。`,
    })
  }

  const allowedDependencies = new Set<string>(SKILL_ALLOWED_DEPENDENCIES)
  for (const script of input.scripts) {
    const unsupported = script.requires.filter(
      (dependency) => !allowedDependencies.has(dependency),
    )
    if (unsupported.length) {
      findings.push({
        code: 'SKILL_DEPENDENCY_NOT_ALLOWED',
        level: 'fail',
        message: `脚本 ${script.path} 声明了白名单外依赖：${unsupported.join(', ')}。`,
      })
    }
    if (script.networkDomains.length) {
      findings.push({
        code: 'SKILL_NETWORK_DECLARED',
        level: 'warn',
        message: `脚本 ${script.path} 需要访问：${script.networkDomains.join(', ')}。`,
      })
    }
  }

  for (const file of input.files) {
    if (file.binary) {
      findings.push({
        code: 'SKILL_BINARY_FILE',
        level: 'warn',
        message: `包含二进制文件 ${file.path}，无法进行文本审计。`,
      })
      continue
    }
    if (file.path.endsWith('.py') && file.text) {
      for (const rule of DANGEROUS_PATTERNS) {
        if (!rule.pattern.test(file.text)) continue
        findings.push({
          code: rule.code,
          level: rule.level,
          message: `${file.path}：${rule.message}`,
        })
      }
    }
  }

  if (INJECTION_PATTERN.test(input.body)) {
    findings.push({
      code: 'SKILL_PROMPT_INJECTION',
      level: 'warn',
      message: 'SKILL.md 包含试图覆盖既有指令的措辞，已标记为需复核。',
    })
  }

  const status = findings.some((item) => item.level === 'fail')
    ? 'fail'
    : findings.some((item) => item.level === 'warn')
      ? 'warn'
      : 'pass'
  const riskLevel: SkillRiskLevel =
    status === 'fail' ? 'high' : status === 'warn' ? 'medium' : 'none'
  return {
    status,
    riskLevel,
    summary:
      status === 'pass'
        ? '未发现需要阻断的风险。'
        : status === 'warn'
          ? `${findings.filter((item) => item.level === 'warn').length} 项需要复核。`
          : `${findings.filter((item) => item.level === 'fail').length} 项高风险问题需要确认。`,
    findings,
  }
}
