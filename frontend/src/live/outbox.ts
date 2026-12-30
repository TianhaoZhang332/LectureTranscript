import { ApiError } from '@/lib/api'
import type { FinalSegment, SegmentDto } from '@/lib/types'

export type OutboxProblem = 'network' | 'auth' | null
export interface OutboxEvents {
  onSaved(rows: SegmentDto[]): void
  onRejected(clientId: string): void
  onChange(state: { waiting: number; problem: OutboxProblem }): void
}

const BATCH = 100
const isPermanent = (error: unknown) => error instanceof ApiError && [400, 404, 409, 413].includes(error.status)

/**
 * 待保存的定稿句子。写入 localStorage 后才发送，收到成功响应后才移除，
 * 所以断网、刷新页面或重新登录都不会丢句子。重发由后端按 clientId 去重。
 */
export class Outbox {
  private items: FinalSegment[]
  private busy = false
  private failures = 0
  private singles = 0
  private timer?: ReturnType<typeof setTimeout>

  constructor(
    private readonly key: string,
    private readonly submit: (batch: FinalSegment[]) => Promise<SegmentDto[]>,
    private readonly events: OutboxEvents,
  ) {
    this.items = read(key)
  }

  get pending(): readonly FinalSegment[] {
    return this.items
  }

  add(items: FinalSegment[]) {
    this.items = [...this.items, ...items]
    this.updateStorage((stored) => [...stored, ...items])
    // 正在等待重试时不提前发送，避免服务器出问题时每来一句就打一次。
    if (!this.timer) void this.flush()
  }

  async flush() {
    clearTimeout(this.timer)
    this.timer = undefined
    if (this.busy) return
    this.busy = true
    while (this.items.length) {
      // 整批被拒时后端会全部回滚，改成逐句发送找出有问题的那句。
      const batch = this.items.slice(0, this.singles > 0 ? 1 : BATCH)
      try {
        const rows = await this.submit(batch)
        this.failures = 0
        this.remove(batch)
        this.events.onSaved(rows)
      } catch (error) {
        if (!isPermanent(error)) {
          this.retryLater(error)
          break
        }
        if (batch.length > 1) {
          this.singles = batch.length
          continue
        }
        this.remove(batch)
        this.events.onRejected(batch[0].clientId)
      }
      if (this.singles > 0) this.singles--
      this.events.onChange({ waiting: this.items.length, problem: null })
    }
    this.busy = false
  }

  private retryLater(error: unknown) {
    const status = error instanceof ApiError ? error.status : 0
    const retryAfter = error instanceof ApiError ? error.retryAfterMs : 0
    const delay = Math.max(retryAfter, Math.min(30000, 1000 * 2 ** this.failures++))
    this.events.onChange({ waiting: this.items.length, problem: status === 401 ? 'auth' : 'network' })
    this.timer = setTimeout(() => void this.flush(), delay)
  }

  private remove(batch: FinalSegment[]) {
    const ids = new Set(batch.map((item) => item.clientId))
    const keep = (item: FinalSegment) => !ids.has(item.clientId)
    this.items = this.items.filter(keep)
    this.updateStorage((stored) => stored.filter(keep))
  }

  // 离开又回到同一节课时会短暂有两个队列，所以改动基于已存内容，不整体覆盖。
  private updateStorage(change: (stored: FinalSegment[]) => FinalSegment[]) {
    try {
      const next = change(read(this.key))
      if (next.length) localStorage.setItem(this.key, JSON.stringify(next))
      else localStorage.removeItem(this.key)
    } catch {
      // 存储空间不足时仍保留在内存里继续重试。
    }
  }
}

function read(key: string): FinalSegment[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '[]')
  } catch {
    return []
  }
}
