import { AppError } from '@ai-reflow/core'
import { unzipSync, zipSync } from 'fflate'

export const SKILL_PACKAGE_LIMITS = {
  maxFiles: 2000,
  maxArchiveBytes: 20 * 1024 * 1024,
  maxExtractedBytes: 40 * 1024 * 1024,
  maxFileBytes: 2 * 1024 * 1024,
}

/**
 * 安全解压 GitHub zipball 或技能包。
 *
 * @param bytes 压缩包字节。
 * @param limits 可选覆盖限制。
 * @returns 相对路径到内容的映射。
 */
export function unzipSkillArchive(
  bytes: Uint8Array,
  limits: Partial<typeof SKILL_PACKAGE_LIMITS> = {},
) {
  const merged = { ...SKILL_PACKAGE_LIMITS, ...limits }
  if (bytes.byteLength > merged.maxArchiveBytes) {
    throw invalidPackage('SKILL_PACKAGE_TOO_LARGE', '技能压缩包超过 20 MB 限制。')
  }
  let fileCount = 0
  let totalBytes = 0
  try {
    return unzipSync(bytes, {
      filter(file) {
        if (file.name.endsWith('/')) return false
        fileCount += 1
        totalBytes += file.originalSize
        if (fileCount > merged.maxFiles) {
          throw invalidPackage(
            'SKILL_PACKAGE_TOO_MANY_FILES',
            `技能包文件数超过 ${merged.maxFiles} 个限制。`,
          )
        }
        if (totalBytes > merged.maxExtractedBytes) {
          throw invalidPackage(
            'SKILL_PACKAGE_EXTRACTED_TOO_LARGE',
            '技能包解压后超过 40 MB 限制。',
          )
        }
        if (file.originalSize > merged.maxFileBytes) {
          throw invalidPackage(
            'SKILL_PACKAGE_FILE_TOO_LARGE',
            `文件 ${file.name} 超过 2 MB 限制。`,
          )
        }
        assertSafeEntryPath(file.name)
        return true
      },
    })
  } catch (error) {
    if (error instanceof AppError) throw error
    throw invalidPackage('SKILL_PACKAGE_INVALID', '技能包无法解压。')
  }
}

/**
 * 去掉 GitHub zipball 的根目录前缀。
 *
 * @param files 解压结果。
 * @returns 仓库相对路径映射。
 */
export function stripArchiveRoot(files: Record<string, Uint8Array>) {
  const entries = Object.entries(files)
  if (!entries.length) return files
  const roots = new Set(entries.map(([path]) => path.split('/')[0]))
  if (roots.size !== 1) return files
  const [root] = roots
  if (!entries.every(([path]) => path.startsWith(`${root}/`))) return files
  return Object.fromEntries(
    entries.map(([path, content]) => [path.slice(root.length + 1), content]),
  )
}

/**
 * 将文件重新打包为技能 zip。
 *
 * @param files 相对技能目录的文件。
 * @returns zip 字节。
 */
export function zipSkillFiles(files: Record<string, Uint8Array>) {
  return zipSync(files, { level: 6 })
}

/**
 * 校验条目路径不会逃逸技能目录。
 *
 * @param path zip 内路径。
 */
export function assertSafeEntryPath(path: string) {
  const normalized = path.replaceAll('\\', '/')
  if (
    normalized.startsWith('/') ||
    /^[A-Za-z]:/.test(normalized) ||
    normalized.split('/').some((segment) => segment === '..' || segment === '')
  ) {
    throw invalidPackage('SKILL_PACKAGE_UNSAFE_PATH', `技能包包含非法路径：${path}`)
  }
}

function invalidPackage(code: string, message: string) {
  return new AppError({ code, message, status: 413 })
}
