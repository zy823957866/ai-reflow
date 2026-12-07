export type ScheduleMode = 'daily' | 'weekly' | 'monthly' | 'interval'
export type ScheduleUnit = 'minute' | 'hour' | 'day'

export interface ScheduleTriggerConfig {
  enabled: boolean
  mode: ScheduleMode
  time: string
  weekdays: number[]
  monthDay: number
  interval: number
  unit: ScheduleUnit
  timezone: string
}

export const DEFAULT_SCHEDULE_TRIGGER: ScheduleTriggerConfig = {
  enabled: false,
  mode: 'daily',
  time: '09:00',
  weekdays: [1],
  monthDay: 1,
  interval: 1,
  unit: 'day',
  timezone: 'Asia/Shanghai',
}

const scheduleModes = new Set<ScheduleMode>([
  'daily',
  'weekly',
  'monthly',
  'interval',
])
const weekdayLabels = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/**
 * 将任意已保存配置归一化为可编辑的调度设置。
 *
 * @param value 开始节点中的触发器配置。
 * @returns 完整调度设置。
 */
export function normalizeScheduleTrigger(
  value: unknown,
): ScheduleTriggerConfig {
  const record = isRecord(value) ? value : {}
  const mode = scheduleModes.has(record.mode as ScheduleMode)
    ? record.mode as ScheduleMode
    : DEFAULT_SCHEDULE_TRIGGER.mode
  const unit = DEFAULT_SCHEDULE_TRIGGER.unit
  return {
    enabled: record.enabled === true,
    mode,
    time: normalizeTime(record.time),
    weekdays: normalizeWeekdays(record.weekdays),
    monthDay: clampInteger(record.monthDay, 1, 31, 1),
    interval: clampInteger(record.interval, 1, maxScheduleInterval(unit), 1),
    unit,
    timezone:
      typeof record.timezone === 'string' && record.timezone.trim()
        ? record.timezone
        : DEFAULT_SCHEDULE_TRIGGER.timezone,
  }
}

/**
 * 返回指定间隔单位可生成合法五段 cron 的最大值。
 *
 * @param unit 间隔单位。
 * @returns 最大间隔。
 */
export function maxScheduleInterval(unit: ScheduleUnit) {
  if (unit === 'minute') return 59
  if (unit === 'hour') return 23
  return 31
}

/**
 * 把可视化调度设置转换为标准的五段 cron 表达式。
 *
 * @param trigger 调度设置。
 * @returns cron 表达式。
 */
export function buildScheduleCron(
  trigger: ScheduleTriggerConfig,
): string {
  const [hour, minute] = trigger.time.split(':').map(Number)
  if (trigger.mode === 'interval') {
    return `${minute} ${hour} */${trigger.interval} * *`
  }

  if (trigger.mode === 'weekly') {
    return `${minute} ${hour} * * ${trigger.weekdays.join(',')}`
  }
  if (trigger.mode === 'monthly') {
    return `${minute} ${hour} ${trigger.monthDay} * *`
  }
  return `${minute} ${hour} * * *`
}

/**
 * 生成用户可读的触发频率摘要。
 *
 * @param trigger 调度设置。
 * @returns 频率摘要。
 */
export function describeScheduleTrigger(
  trigger: ScheduleTriggerConfig,
): string {
  if (trigger.mode === 'interval') {
    return `每 ${trigger.interval} 天 ${trigger.time}`
  }
  if (trigger.mode === 'weekly') {
    return `每${trigger.weekdays.map((day) => weekdayLabels[day]).join('、')} ${trigger.time}`
  }
  if (trigger.mode === 'monthly') {
    return `每月 ${trigger.monthDay} 日 ${trigger.time}`
  }
  return `每日 ${trigger.time}`
}

function normalizeTime(value: unknown) {
  if (typeof value !== 'string') return DEFAULT_SCHEDULE_TRIGGER.time
  const match = /^(\d{2}):(\d{2})$/.exec(value)
  if (!match) return DEFAULT_SCHEDULE_TRIGGER.time
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return DEFAULT_SCHEDULE_TRIGGER.time
  return value
}

function normalizeWeekdays(value: unknown) {
  if (!Array.isArray(value)) return [...DEFAULT_SCHEDULE_TRIGGER.weekdays]
  const days = [...new Set(
    value
      .map((item) => Number(item))
      .filter((item) => Number.isInteger(item) && item >= 0 && item <= 6),
  )].sort((left, right) => left - right)
  return days.length ? days : [...DEFAULT_SCHEDULE_TRIGGER.weekdays]
}

function clampInteger(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
) {
  const parsed = Number(value)
  if (!Number.isInteger(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}
