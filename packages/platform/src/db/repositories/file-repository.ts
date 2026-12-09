import { AppError } from '@ai-reflow/core'
import type { DatabaseClient } from '../client'
import {
  createObjectStorage,
  type ObjectStorage,
} from '../../storage/object-storage'
import {
  assertImageBytes,
  type ImageMime,
} from '../../storage/image-file'
import { publicId } from './helpers'

const DEFAULT_MAX_BYTES = 50 * 1024 * 1024

interface FileRow {
  public_id: string
  user_id: string
  name: string
  mime: ImageMime
  size: number
  storage_key: string
  source: 'upload' | 'generated'
}

export interface FileReference {
  id: string
  name: string
  mime: ImageMime
  size: number
  url: string
}

export interface FileRecord extends FileReference {
  source: 'upload' | 'generated'
}

/**
 * 用户隔离的图片文件元数据与对象存储仓储。
 */
export class FileRepository {
  private readonly storage: ObjectStorage

  constructor(
    private readonly sql: DatabaseClient,
    private readonly userId: string,
    storage?: ObjectStorage,
  ) {
    this.storage = storage ?? createObjectStorage()
  }

  /**
   * 校验并保存图片字节，再写入当前用户的文件元数据。
   */
  async createFromBytes(input: {
    name: string
    mime: string
    bytes: Uint8Array
    source: 'upload' | 'generated'
    maxBytes?: number
  }): Promise<FileReference> {
    const checked = assertImageBytes({
      bytes: input.bytes,
      mime: input.mime,
      maxBytes: input.maxBytes ?? DEFAULT_MAX_BYTES,
    })
    const fileId = publicId('file')
    const storageKey = `files/${this.userId}/${fileId}`
    const name = input.name.trim() || `image-${fileId}.${extensionOf(checked.mime)}`

    await this.storage.put({
      key: storageKey,
      bytes: input.bytes,
      contentType: checked.mime,
    })
    try {
      const [row] = await this.sql<FileRow[]>`
        insert into files (
          public_id, user_id, name, mime, size, storage_key, source
        )
        values (
          ${fileId}, ${this.userId}, ${name}, ${checked.mime},
          ${checked.size}, ${storageKey}, ${input.source}
        )
        returning public_id, user_id, name, mime, size, storage_key, source
      `
      if (!row) {
        throw new Error('文件元数据写入失败。')
      }
      return toReference(row)
    } catch (error) {
      await this.storage.delete(storageKey).catch(() => undefined)
      throw error
    }
  }

  /**
   * 读取当前用户拥有的图片与字节。
   */
  async getOwned(id: string) {
    const row = await this.requireOwned(id)
    const bytes = await this.storage.get(row.storage_key).catch(() => null)
    if (!bytes) {
      throw new AppError({
        code: 'FILE_NOT_FOUND',
        message: '文件不存在。',
        status: 404,
      })
    }
    return {
      ...toReference(row),
      source: row.source,
      bytes,
    }
  }

  /**
   * 批量读取当前用户拥有的文件元数据。
   */
  async getByIds(ids: string[]): Promise<FileRecord[]> {
    const uniqueIds = [...new Set(ids.filter(Boolean))]
    if (!uniqueIds.length) return []
    const rows = await this.sql<FileRow[]>`
      select public_id, user_id, name, mime, size, storage_key, source
      from files
      where user_id = ${this.userId}
        and public_id = any(${uniqueIds})
    `
    return rows.map((row) => toRecord(row))
  }

  /**
   * 删除当前用户的文件；不存在的文件统一返回 404。
   */
  async removeOwned(id: string) {
    const row = await this.requireOwned(id)
    try {
      await this.storage.delete(row.storage_key)
    } finally {
      await this.sql`
        delete from files
        where user_id = ${this.userId}
          and public_id = ${id}
      `
    }
  }

  private async requireOwned(id: string) {
    const [row] = await this.sql<FileRow[]>`
      select public_id, user_id, name, mime, size, storage_key, source
      from files
      where user_id = ${this.userId}
        and public_id = ${id}
      limit 1
    `
    if (!row) {
      throw new AppError({
        code: 'FILE_NOT_FOUND',
        message: '文件不存在。',
        status: 404,
      })
    }
    return row
  }
}

function toRecord(row: FileRow): FileRecord {
  return {
    ...toReference(row),
    source: row.source,
  }
}

function toReference(row: FileRow): FileReference {
  return {
    id: row.public_id,
    name: row.name,
    mime: row.mime,
    size: Number(row.size),
    url: `/api/files/${row.public_id}`,
  }
}

function extensionOf(mime: ImageMime) {
  if (mime === 'image/jpeg') return 'jpg'
  if (mime === 'image/webp') return 'webp'
  if (mime === 'image/gif') return 'gif'
  return 'png'
}
