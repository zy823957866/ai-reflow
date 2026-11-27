/**
 * 使用任务所属用户选择对应的执行依赖。
 *
 * @param executionFor 按用户缓存或创建执行依赖。
 * @param task 已领取任务。
 * @returns 该用户的执行依赖。
 */
export function executionForTask<T>(
  executionFor: (userId: string) => T,
  task: { userId: string },
) {
  if (!task.userId) {
    throw new Error('TASK_USER_SCOPE_MISSING: 已领取任务缺少用户归属。')
  }
  return executionFor(task.userId)
}
