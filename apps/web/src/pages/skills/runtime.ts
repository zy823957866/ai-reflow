import type {
  SkillRuntimeRequirementDto,
  SkillRuntimeStatusDto,
} from '@/services/reflowApi'

export type SkillRuntimeViewStatus =
  | SkillRuntimeStatusDto['status']
  | 'unknown'

export interface SkillRuntimeAvailability {
  status: SkillRuntimeViewStatus
  label: string
  available: boolean
  reason: string
  missingBins: string[]
}

const statusLabels: Record<SkillRuntimeViewStatus, string> = {
  prompt_only: '无需本机执行',
  ready: '本机可执行',
  runner_offline: 'Runner 未连接',
  missing_bin: '缺少本机依赖',
  grant_required: '等待授权',
  unsupported: '依赖不受支持',
  unknown: '运行时状态未知',
}

/**
 * 把运行时状态转换为稳定中文标签。
 *
 * @param status 运行时状态。
 * @returns 中文标签。
 */
export function skillRuntimeStatusLabel(status: SkillRuntimeViewStatus) {
  return statusLabels[status]
}

/**
 * 判断已安装技能当前能否安全挂载到 Agent。
 *
 * @param skill 安装记录中的运行时字段。
 * @returns 可选中性与不可用原因。
 */
export function skillRuntimeAvailability(skill: {
  runtime?: SkillRuntimeRequirementDto
  runtimeStatus?: SkillRuntimeStatusDto
}): SkillRuntimeAvailability {
  if (!skill.runtime?.bins.length) {
    return {
      status: 'prompt_only',
      label: statusLabels.prompt_only,
      available: true,
      reason: '',
      missingBins: [],
    }
  }
  if (!skill.runtimeStatus) {
    return {
      status: 'unknown',
      label: statusLabels.unknown,
      available: false,
      reason: '尚未获取本机运行时状态，请刷新技能列表后重试。',
      missingBins: skill.runtime.bins,
    }
  }
  const status = skill.runtimeStatus.status
  const missingBins = skill.runtimeStatus.missingBins
  return {
    status,
    label: statusLabels[status],
    available: status === 'ready',
    reason: runtimeReason(status, missingBins),
    missingBins,
  }
}

/**
 * 返回状态色对应的 Tailwind 类。
 *
 * @param status 运行时状态。
 * @returns 文本和背景色类。
 */
export function skillRuntimeTone(status: SkillRuntimeViewStatus) {
  if (status === 'ready' || status === 'prompt_only') {
    return 'text-success bg-success-soft'
  }
  if (status === 'grant_required' || status === 'runner_offline') {
    return 'text-warning bg-warning-soft'
  }
  if (status === 'missing_bin' || status === 'unsupported') {
    return 'text-danger bg-danger-soft'
  }
  return 'text-subtle bg-[var(--surface-3)]'
}

function runtimeReason(
  status: SkillRuntimeStatusDto['status'],
  missingBins: string[],
) {
  if (status === 'ready') return ''
  if (status === 'prompt_only') return ''
  if (status === 'runner_offline') {
    return '启动并连接本机 Runner 后才能执行该技能。'
  }
  if (status === 'missing_bin') {
    const bins = missingBins.length ? missingBins.join('、') : '所需二进制'
    return `本机缺少 ${bins}，请先安装技能依赖。`
  }
  if (status === 'grant_required') {
    return '该技能会执行本机二进制，请先显式完成授权。'
  }
  return '当前 Runner 不支持该技能的依赖安装方式，请手动准备运行环境。'
}
