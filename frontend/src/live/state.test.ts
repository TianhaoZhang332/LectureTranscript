import { describe, expect, it } from 'vitest'
import type { Lecture, SegmentDto, TranslationStatus } from '@/lib/types'
import { pickBoardLines } from './Board'
import { displaySentences, initialState, liveReducer, type LiveSegment } from './state'
import { buildMatcher, countTerms } from './terms'

const start = '2026-09-16T15:00:00.000Z'
const at = (s: number) => new Date(Date.parse(start) + s * 1000).toISOString()
const lecture: Lecture = { id: 1, courseId: 1, title: 'L', startedAt: start, endedAt: null, archived: false }
const row = (id: string, s: number, zh: string | null, status: TranslationStatus): SegmentDto =>
  ({ id: s, clientId: id, startedAt: at(s), offsetMs: s * 1000, textEn: id, textZh: zh, translationStatus: status,
    revision: zh ? 2 : 1, translationTargetId: null, endedAt: null, sentenceEn: null })

describe('liveReducer', () => {
  it('晚到的句子按时间插入，译文更新时其他句子保持原对象', () => {
    let state = initialState(lecture, [row('b', 20, null, 'PENDING')], [{ clientId: 'a', startedAt: at(10), textEn: 'a' }])
    expect(state.segments.map((s) => s.clientId)).toEqual(['a', 'b'])
    const [a] = state.segments
    state = liveReducer(state, { type: 'rows', rows: [row('b', 20, '乙', 'COMPLETED')] })
    expect(state.segments[1].textZh).toBe('乙')
    expect(state.segments[0]).toBe(a)
  })
  it('重复收到相同结果时不产生新列表', () => {
    const state = initialState(lecture, [row('a', 1, null, 'DISABLED')], [])
    expect(liveReducer(state, { type: 'rows', rows: [row('a', 1, null, 'DISABLED')] }).segments).toBe(state.segments)
  })
  it('推送先于保存响应和补拉到达时，不退回翻译中', () => {
    const done = row('a', 1, '译文', 'COMPLETED')
    const state = initialState(lecture, [done], [])
    const later = liveReducer(state, { type: 'rows', rows: [row('a', 1, null, 'PENDING')] })
    expect(later.segments).toBe(state.segments)
    expect(later.segments[0].textZh).toBe('译文')
  })
  it('合并后英文和中文各显示一次，保留第一段起点和所有原始 UUID', () => {
    const first = { ...row('a', 1, null, 'MERGED'), translationTargetId: 2 }
    const last = { ...row('b', 2, '返回零。', 'COMPLETED'), sentenceEn: 'Return zero.' }
    const state = initialState(lecture, [first, last], [])
    expect(displaySentences(state.segments)).toEqual([expect.objectContaining({
      offsetMs: 1000, textEn: 'Return zero.', textZh: '返回零。', clientId: 'b',
    })])
    expect(state.segments.map((s) => s.clientId)).toEqual(['a', 'b'])
    expect(displaySentences(state.segments.slice(0, 1))).toHaveLength(1)
  })
  it('定稿后清掉正在识别的内容', () => {
    let state = initialState(lecture, [], [])
    state = liveReducer(state, { type: 'partial', partial: { text: 'hel', startedAt: Date.parse(at(3)) } })
    expect(state.partial).toEqual({ text: 'hel', offsetMs: 3000 })
    expect(liveReducer(state, { type: 'finals', items: [] }).partial).toBeNull()
  })
})

describe('pickBoardLines', () => {
  const seg = (id: string, translation: LiveSegment['translation']): LiveSegment =>
    ({ clientId: id, offsetMs: 0, textEn: id, textZh: null, translation })
  it('开了翻译时放大最近翻好的一句，新句子排在下面', () => {
    const lines = pickBoardLines([seg('a', 'COMPLETED'), seg('b', 'COMPLETED'), seg('c', 'PENDING'), seg('d', null)])
    expect([lines.past, [lines.current], lines.next].map((l) => l.map((s) => s!.clientId))).toEqual([['a'], ['b'], ['c', 'd']])
  })
  it('没开翻译时直接放大最新英文', () => {
    expect(pickBoardLines([seg('a', 'DISABLED'), seg('b', null)]).current?.clientId).toBe('b')
  })
  it('还没有字幕时为空', () => {
    expect(pickBoardLines([])).toEqual({ past: [], current: undefined, next: [] })
  })
})

describe('术语', () => {
  it('长词优先，不匹配单词内部，特殊字符按原样处理', () => {
    const matcher = buildMatcher(['optimal', 'optimal solution', 'C++'].map((textEn) => ({ textEn, textZh: null })))
    const counts = countTerms(['The Optimal solution in C++ is optimal, not suboptimal.'], matcher)
    expect(Object.fromEntries(counts)).toEqual({ 'optimal solution': 1, 'c++': 1, optimal: 1 })
  })
})
