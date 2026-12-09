import { AppError } from '@ai-reflow/core'
import {
  normalizeFilenameEncoding,
  type FileReference,
} from '@ai-reflow/platform'

export const IMAGE_UPLOAD_MAX_BYTES = 20 * 1024 * 1024

export interface MultipartImageFile {
  originalname: string
  mimetype: string
  buffer: Buffer
  size: number
}

export interface FileApiRepository {
  createFromBytes(input: {
    name: string
    mime: string
    bytes: Uint8Array
    source: 'upload' | 'generated'
    maxBytes?: number
  }): Promise<FileReference>
}

/**
 * 校验上传图片并写入当前用户的文件仓储。
 *
 * @param input multipart 文件与文件仓储。
 * @returns 可引用的受控文件地址。
 */
export async function uploadImageFile(input: {
  file?: MultipartImageFile
  repository: FileApiRepository
}) {
  const { file } = input
  if (!file) {
    throw new AppError({
      code: 'FILE_REQUIRED',
      message: '请选择要上传的图片。',
      status: 400,
    })
  }
  const size = Math.max(file.size, file.buffer.byteLength)
  if (size > IMAGE_UPLOAD_MAX_BYTES) {
    throw new AppError({
      code: 'IMAGE_FILE_TOO_LARGE',
      message: '上传图片不能超过 20 MB。',
      status: 413,
      details: { size, maxBytes: IMAGE_UPLOAD_MAX_BYTES },
    })
  }
  return input.repository.createFromBytes({
    name: normalizeFilenameEncoding(file.originalname),
    mime: file.mimetype,
    bytes: file.buffer,
    source: 'upload',
    maxBytes: IMAGE_UPLOAD_MAX_BYTES,
  })
}

/**
 * 构造受控图片读取响应头。
 *
 * @param file 文件名、MIME 与字节数。
 * @returns 可直接写入 HTTP 响应的头。
 */
export function fileResponseHeaders(file: {
  name: string
  mime: string
  size: number
}) {
  return {
    'Content-Type': file.mime || 'application/octet-stream',
    'Content-Length': String(file.size),
    'Content-Disposition': inlineContentDisposition(file.name),
    'Cache-Control': 'private, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy':
      "sandbox; default-src 'none'; img-src 'self' data: blob:; style-src 'unsafe-inline'",
  }
}

/**
 * 构造兼容中文文件名的 inline Content-Disposition。
 *
 * @param filename 原始文件名。
 * @returns HTTP 头值。
 */
export function inlineContentDisposition(filename: string) {
  const fallback = filename
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\]/g, '_')
  return `inline; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`
}
