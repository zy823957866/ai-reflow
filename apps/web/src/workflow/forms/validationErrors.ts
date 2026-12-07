export interface FieldValidationError {
  field?: string
  message: string
}

const REQUIRED_FIELD_MESSAGE = /^字段「.+」为必填项。$/

/**
 * 判断错误是否只是必填字段缺失提示。
 *
 * 必填状态由字段标题旁的红色星号表达，不再重复显示错误文案。
 *
 * @param message 校验错误文案。
 * @returns 是否为必填字段缺失提示。
 */
export function isRequiredFieldErrorMessage(message?: string) {
  return Boolean(message && REQUIRED_FIELD_MESSAGE.test(message))
}

/**
 * 返回字段可展示的校验错误。
 *
 * @param errors 节点校验错误。
 * @param field 字段键。
 * @param matchNested 是否同时匹配以 `.字段键` 结尾的嵌套字段。
 * @returns 可展示的错误文案。
 */
export function visibleFieldError(
  errors: readonly FieldValidationError[] | undefined,
  field: string,
  options: { matchNested?: boolean } = {},
) {
  const error = errors?.find((item) => {
    const matchesField = item.field === field
      || (options.matchNested && item.field?.endsWith(`.${field}`))
    return matchesField && !isRequiredFieldErrorMessage(item.message)
  })
  return error?.message
}

/**
 * 过滤必填缺失字段关联的校验错误。
 *
 * @param errors 节点校验错误。
 * @param missingRequiredFields 当前缺失的必填字段键。
 * @returns 可交给表单展示的错误。
 */
export function withoutMissingRequiredFieldErrors(
  errors: readonly FieldValidationError[],
  missingRequiredFields: ReadonlySet<string>,
) {
  return errors.filter((error) =>
    isRequiredFieldErrorMessage(error.message)
    || !error.field
    || !missingRequiredFields.has(error.field),
  )
}
