import type { FinalSegment, Lecture, SegmentDto, TranslationStatus } from '@/lib/types'
import type { OutboxProblem } from './outbox'
import type { TimedText } from './stt-session'

export type BlockReason = 'mic-denied' | 'mic-missing' | 'stt' | 'auth'
export type Status = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'paused' | 'blocked'

export interface LiveSegment {
  clientId: string
  offsetMs: number
  textEn: string
  textZh: string | null
  /** null 表示还没收到后端的保存结果。 */
  translation: TranslationStatus | null
  rejected?: boolean
}

export interface LiveState {
  startedAt: number
  status: Status
  block?: BlockReason
  segments: LiveSegment[]
  partial: { text: string; offsetMs: number } | null
  waiting: number
  problem: OutboxProblem
}

export type LiveAction =
  | { type: 'status'; status: Exclude<Status, 'blocked'> }
  | { type: 'blocked'; reason: BlockReason }
  | { type: 'partial'; partial: TimedText }
  | { type: 'finals'; items: FinalSegment[] }
  | { type: 'rows'; rows: SegmentDto[] }
  | { type: 'rejected'; clientId: string }
  | { type: 'outbox'; waiting: number; problem: OutboxProblem }

export function initialState(lecture: Lecture, rows: SegmentDto[], unsaved: readonly FinalSegment[]): LiveState {
  const state: LiveState = {
    startedAt: Date.parse(lecture.startedAt),
    status: 'idle', segments: [], partial: null, waiting: unsaved.length, problem: null,
  }
  return liveReducer(liveReducer(state, { type: 'rows', rows }), { type: 'finals', items: [...unsaved] })
}

export function liveReducer(state: LiveState, action: LiveAction): LiveState {
  switch (action.type) {
    case 'status':
      return { ...state, status: action.status, block: undefined }
    case 'blocked':
      return { ...state, status: 'blocked', block: action.reason }
    case 'partial':
      return {
        ...state,
        partial: { text: action.partial.text, offsetMs: action.partial.startedAt - state.startedAt },
      }
    case 'finals':
      return {
        ...state,
        partial: null,
        segments: merge(state.segments, action.items.map((item) => ({
          clientId: item.clientId,
          offsetMs: Date.parse(item.startedAt) - state.startedAt,
          textEn: item.textEn, textZh: null, translation: null,
        })), false),
      }
    case 'rows':
      return {
        ...state,
        segments: merge(state.segments, action.rows.map((row) => ({
          clientId: row.clientId, offsetMs: row.offsetMs,
          textEn: row.textEn, textZh: row.textZh, translation: row.translationStatus,
        })), true),
      }
    case 'rejected':
      return {
        ...state,
        segments: state.segments.map((s) => (s.clientId === action.clientId ? { ...s, rejected: true } : s)),
      }
    case 'outbox':
      return { ...state, waiting: action.waiting, problem: action.problem }
  }
}

/** 按 clientId 合并，按时间排序。内容没变的句子保留原对象，避免整页重绘。 */
function merge(current: LiveSegment[], incoming: LiveSegment[], overwrite: boolean): LiveSegment[] {
  if (!incoming.length) return current
  const byId = new Map(incoming.map((s) => [s.clientId, s]))
  let changed = false
  const next = current.map((old) => {
    const fresh = byId.get(old.clientId)
    byId.delete(old.clientId)
    if (!fresh || !overwrite || (fresh.textZh === old.textZh && fresh.translation === old.translation)) return old
    changed = true
    return fresh
  })
  if (!changed && !byId.size) return current
  next.push(...byId.values())
  return next.sort((a, b) => a.offsetMs - b.offsetMs)
}
