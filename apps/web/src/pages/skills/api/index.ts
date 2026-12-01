import { listSkills } from '@/services/reflowApi'

export type { SkillDto } from '@/services/reflowApi'

export { listSkills }

/**
 * 读取技能市场目录。
 *
 * @returns 当前可用的技能条目。
 */
export function loadSkillMarket() {
  return listSkills()
}
