import { ApiError } from '@/lib/api'
import type { FinalSegment, SegmentDto } from '@/lib/types'

export type OutboxProblem = 'network' | 'auth' | null
export interface OutboxEvents {
  onSaved(rows: SegmentDto[]): void
  onRejected(clientId: string): void
  onMissing?(): void
  onChange(state: { waiting: number; problem: OutboxProblem }): void
}

const BATCH = 100
const isPermanent = (error: unknown) => error instanceof ApiError && [400, 409, 413].includes(error.status)
export const outboxKey = (username: string, lectureId: number) => `lecturelive:unsaved:${username}:${lectureId}`
// 只暂存写不进浏览器存储的部分，让 404 页面卸载课堂后仍能下载。按账号和课次隔离。
const temporary = new Map<string, FinalSegment[]>()
export const hasTemporary = (username: string, lectureId: number) => temporary.has(outboxKey(username, lectureId))
export const pendingFor = (username: string, lectureId: number) => read(outboxKey(username, lectureId))

/**
 * 定稿先尝试写入 localStorage，重发由后端按 clientId 去重。
 * 本地写入失败时只能在当前标签页内保留，刷新或关闭前应提醒用户下载。
 */
export class Outbox {
  private items: FinalSegment[]
  private busy = false
  private stopped = false
  private failures = 0
  private problem: OutboxProblem = null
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

  /** 删除或切换账号后停止提交，保留原账号自己的待存内容供导出。 */
  stop() {
    this.stopped = true
    clearTimeout(this.timer)
    this.timer = undefined
  }

  add(items: FinalSegment[]) {
    this.items = [...this.items, ...items]
    this.updateStorage((stored) => [...stored, ...items])
    this.notify(this.problem)
    // 正在等待重试时不提前发送，避免服务器出问题时每来一句就打一次。
    if (!this.timer) void this.flush()
  }

  async flush() {
    clearTimeout(this.timer)
    this.timer = undefined
    if (this.busy) return
    this.busy = true
    while (!this.stopped && this.items.length) {
      // 整批被拒时后端会全部回滚，改成逐句发送找出有问题的那句。
      const batch = this.items.slice(0, this.singles > 0 ? 1 : BATCH)
      try {
        const rows = await this.submit(batch)
        this.failures = 0
        this.remove(batch)
        this.events.onSaved(rows)
      } catch (error) {
        if (this.stopped) break
        if (error instanceof ApiError && error.status === 404) {
          this.stop()
          this.events.onMissing?.()
          break
        }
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
      this.notify(null)
    }
    this.busy = false
  }

  private retryLater(error: unknown) {
    const status = error instanceof ApiError ? error.status : 0
    const retryAfter = error instanceof ApiError ? error.retryAfterMs : 0
    const delay = Math.max(retryAfter, Math.min(30000, 1000 * 2 ** this.failures++))
    this.notify(status === 401 ? 'auth' : 'network')
    this.timer = setTimeout(() => void this.flush(), delay)
  }

  private notify(problem: OutboxProblem) {
    this.problem = problem
    this.events.onChange({ waiting: this.items.length, problem })
  }

  private remove(batch: FinalSegment[]) {
    const ids = new Set(batch.map((item) => item.clientId))
    const keep = (item: FinalSegment) => !ids.has(item.clientId)
    this.items = this.items.filter(keep)
    this.updateStorage((stored) => stored.filter(keep))
  }

  // 离开又回到同一节课时会短暂有两个队列，所以改动基于已存内容，不整体覆盖。
  private updateStorage(change: (stored: FinalSegment[]) => FinalSegment[]) {
    const stored = readStored(this.key)
    const next = change(read(this.key, stored))
    try {
      if (next.length) localStorage.setItem(this.key, JSON.stringify(next))
      else localStorage.removeItem(this.key)
      temporary.delete(this.key)
    } catch {
      const saved = new Set(stored.map((s) => s.clientId))
      const missing = next.filter((s) => !saved.has(s.clientId))
      if (missing.length) temporary.set(this.key, missing)
      else temporary.delete(this.key)
    }
  }
}

function read(key: string, stored = readStored(key)): FinalSegment[] {
  const extra = temporary.get(key)
  if (!extra) return stored
  const ids = new Set(stored.map((s) => s.clientId))
  return [...stored, ...extra.filter((s) => !ids.has(s.clientId))]
}

function readStored(key: string): FinalSegment[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}
