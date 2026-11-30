import {
  ingestErrorStageLabel,
  ingestProgress,
  ingestStageLabel,
} from './status'
import type { KnowledgeDocument, UploadItem } from '../types'

/**
 * 判断一批上传是否都已进入终态。
 *
 * @param items 当前上传批次。
 * @returns 没有处理中项时返回 true。
 */
export function isUploadBatchSettled(items: UploadItem[]) {
  return items.every((item) => item.status !== 'processing')
}

/**
 * 将文档列表中的最新 ingest 状态同步到弹框上传批次。
 *
 * @param items 当前上传批次。
 * @param documents 当前知识库文档。
 * @returns 保留全部附件并更新状态后的批次。
 */
export function syncUploadBatchFromDocuments(
  items: UploadItem[],
  documents: KnowledgeDocument[],
) {
  // 文档按 ID 索引，便于快速匹配
  const byId = new Map(documents.map((document) => [document.id, document]))
  return items.map((item) => {
    const document = byId.get(item.documentId ?? '')
    if (!document) return item
    applyIngestDocument(item, document)
    return item
  })
}

/**
 * 将文档状态投影到上传队列项。
 *
 * @param item 上传队列项。
 * @param document 最新文档 DTO。
 * @returns 更新后的队列项。
 */
export function applyIngestDocument(
  item: UploadItem,
  document: KnowledgeDocument,
) {
  item.status =
    document.status === 'ready'
      ? 'ready'
      : document.status === 'failed'
        ? 'failed'
        : 'processing'
  item.stage =
    document.status === 'failed' && document.errorStage
      ? ingestErrorStageLabel(document.errorStage)
      : ingestStageLabel(document.status)
  item.progress = ingestProgress(document.status, document.progress)
  item.error =
    document.status === 'failed'
      ? [
          document.errorCode,
          document.error ?? '索引失败，请重试或重建索引。',
          document.errorRetryable === false ? '不可自动重试' : '',
        ]
          .filter(Boolean)
          .join('：')
      : undefined
  return item
}
