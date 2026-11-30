/** 允许上传的附件扩展名白名单 */
const supportedExtensions = new Set([
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'csv',
  'md',
  'markdown',
  'txt',
  'html',
])

/** 单文件大小上限（50 MB） */
const maxUploadBytes = 50 * 1024 * 1024

/**
 * 从文件名中提取小写扩展名（不含点）。
 *
 * @param name 文件名。
 * @returns 小写扩展名；无扩展名时返回空字符串。
 */
export function fileExtension(name: string) {
  return name.split('.').pop()?.toLowerCase() ?? ''
}

/**
 * 校验附件格式与单文件大小。
 *
 * @param file 文件名和字节数。
 * @returns 校验失败原因；通过时返回 undefined。
 */
export function getUploadValidationError(
  file: Pick<File, 'name' | 'size'>,
) {
  if (!supportedExtensions.has(fileExtension(file.name))) return '格式不支持'
  if (file.size > maxUploadBytes) return '超过 50 MB'
  return undefined
}

/**
 * 将字节数格式化为 KB/MB 展示文本。
 *
 * @param bytes 文件字节数。
 * @returns 大小展示文本。
 */
export function formatFileSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}
