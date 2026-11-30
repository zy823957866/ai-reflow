/**
 * 有界的最近最少使用缓存，避免 worker 长期运行时按用户无限增长。
 */
export class BoundedCache<K, V> {
  private readonly entries = new Map<K, V>()
  private readonly maxEntries: number

  /**
   * @param maxEntries 最多保留的条目数。
   */
  constructor(maxEntries: number) {
    this.maxEntries = Math.max(1, Math.floor(maxEntries))
  }

  /**
   * 读取条目并刷新其最近使用顺序。
   * @param key 缓存键。
   * @returns 缓存值或 undefined。
   */
  get(key: K): V | undefined {
    const value = this.entries.get(key)
    if (value === undefined) return undefined
    this.entries.delete(key)
    this.entries.set(key, value)
    return value
  }

  /**
   * 写入条目，必要时淘汰最久未使用的条目。
   * @param key 缓存键。
   * @param value 缓存值。
   */
  set(key: K, value: V): void {
    this.entries.delete(key)
    while (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) break
      this.entries.delete(oldest)
    }
    this.entries.set(key, value)
  }

  /**
   * 当前缓存条目数。
   */
  get size() {
    return this.entries.size
  }
}
