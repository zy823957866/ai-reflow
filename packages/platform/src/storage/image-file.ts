import { AppError } from '@ai-reflow/core'

export type ImageMime =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/gif'

/**
 * 根据图片魔数识别受支持的图片格式。
 *
 * @param bytes 原始文件字节。
 * @returns 规范化 MIME；无法识别时返回 null。
 */
export function detectImageMime(bytes: Uint8Array): ImageMime | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'image/png'
  }
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (ascii(bytes, 0, 6) === 'GIF87a' || ascii(bytes, 0, 6) === 'GIF89a') {
    return 'image/gif'
  }
  if (
    ascii(bytes, 0, 4) === 'RIFF'
    && ascii(bytes, 8, 4) === 'WEBP'
  ) {
    return 'image/webp'
  }
  return null
}

/**
 * 校验图片类型、声明 MIME 和字节上限。
 *
 * 图片类型始终以魔数为准，避免伪造扩展名或 Content-Type。
 *
 * @param input 图片字节、可选声明 MIME 与最大字节数。
 * @returns 规范化 MIME 与实际字节数。
 */
export function assertImageBytes(input: {
  bytes: Uint8Array
  mime?: string
  maxBytes: number
}) {
  const detected = detectImageMime(input.bytes)
  if (!detected) {
    throw new AppError({
      code: 'IMAGE_FILE_TYPE_UNSUPPORTED',
      message: '仅支持 PNG、JPEG、WebP 或 GIF 图片。',
      status: 415,
    })
  }
  const declared = normalizeImageMime(input.mime)
  if (declared && declared !== detected) {
    throw new AppError({
      code: 'IMAGE_FILE_TYPE_UNSUPPORTED',
      message: `图片声明类型为 ${declared}，实际类型为 ${detected}。`,
      status: 415,
      details: { declared, detected },
    })
  }
  if (input.bytes.byteLength > input.maxBytes) {
    throw new AppError({
      code: 'IMAGE_FILE_TOO_LARGE',
      message: `图片大小超过 ${formatBytes(input.maxBytes)} 限制。`,
      status: 413,
      details: {
        size: input.bytes.byteLength,
        maxBytes: input.maxBytes,
      },
    })
  }
  return {
    mime: detected,
    size: input.bytes.byteLength,
  }
}

function normalizeImageMime(value?: string) {
  const mime = value?.split(';', 1)[0]?.trim().toLowerCase()
  if (!mime) return null
  return mime === 'image/jpg' ? 'image/jpeg' : mime
}

function startsWith(bytes: Uint8Array, prefix: number[]) {
  if (bytes.byteLength < prefix.length) return false
  return prefix.every((value, index) => bytes[index] === value)
}

function ascii(bytes: Uint8Array, offset: number, length: number) {
  if (bytes.byteLength < offset + length) return ''
  return String.fromCharCode(...bytes.subarray(offset, offset + length))
}

function formatBytes(value: number) {
  if (value >= 1024 * 1024) return `${Math.round(value / 1024 / 1024)} MB`
  return `${value} B`
}
