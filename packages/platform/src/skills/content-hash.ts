import { createHash } from 'node:crypto'

const EXCLUDED_FILES = new Set(['metadata.json'])
const EXCLUDED_DIRS = new Set(['.git', '__pycache__', '__pypackages__'])

export interface SkillHashFile {
  path: string
  content: string | Uint8Array
}

/**
 * 按 skills.sh `computedHash` 规范计算技能目录内容哈希。
 *
 * 文件按 UTF-8 路径字节排序；文本文件 CRLF 统一为 LF；每个文件按
 * `path NUL length NUL content` 写入同一个 SHA-256。
 *
 * @param files 相对技能目录的文件。
 * @returns 小写十六进制 SHA-256。
 */
export function computedSkillHash(files: SkillHashFile[]) {
  const entries = files
    .filter((file) => !isExcludedPath(file.path))
    .map((file) => {
      const path = Buffer.from(file.path.split('\\').join('/'), 'utf8')
      const content =
        typeof file.content === 'string'
          ? normalizeLineEndings(Buffer.from(file.content, 'utf8'))
          : normalizeLineEndings(Buffer.from(file.content))
      return { path, content }
    })
    .sort((left, right) => Buffer.compare(left.path, right.path))

  const hash = createHash('sha256')
  for (const entry of entries) {
    hash.update(entry.path)
    hash.update('\0')
    hash.update(String(entry.content.length))
    hash.update('\0')
    hash.update(entry.content)
  }
  return hash.digest('hex')
}

/**
 * 判断文件是否属于 skills.sh 哈希排除范围。
 *
 * @param path 相对路径。
 * @returns 是否排除。
 */
export function isExcludedPath(path: string) {
  const parts = path.split(/[\\/]/).filter(Boolean)
  return parts.some((part, index) => {
    if (parts.length > 1 && EXCLUDED_DIRS.has(part)) return true
    return index === parts.length - 1 && EXCLUDED_FILES.has(part)
  })
}

/**
 * 文本文件（不含 NUL）统一 LF；二进制保持原样。
 *
 * @param content 文件内容。
 * @returns 规范化后的内容。
 */
function normalizeLineEndings(content: Buffer) {
  if (content.includes(0)) return content
  return Buffer.from(
    content.toString('utf8').replaceAll('\r\n', '\n'),
    'utf8',
  )
}
