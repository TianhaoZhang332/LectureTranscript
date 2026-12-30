import { describe, expect, it } from 'vitest'
import { splitTurn } from './sentences'

const words = (text: string) => text.split(' ').map((t, i) => ({ text: t, start: i * 100, end: i * 100 + 90 }))
const split = (text: string) => splitTurn(text, words(text), 0)

describe('splitTurn', () => {
  it('按句切开并保留每句的开始时间', () => {
    expect(split('Sort by finish time. Then take the first one.')).toEqual([
      { text: 'Sort by finish time.', startMs: 0, endMs: 390 },
      { text: 'Then take the first one.', startMs: 400, endMs: 890 },
    ])
  })
  it('不在缩写和小数处切开', () => {
    expect(split('As Dr. Smith said, the ratio is 1.5 here.')).toHaveLength(1)
  })
  it('没有逐词时间时退回给定时间', () => {
    expect(splitTurn('Hello there everyone.', [], 700)).toEqual([{ text: 'Hello there everyone.', startMs: 700 }])
  })
  it('没有标点时只在真实的长停顿处分段并保留时刻', () => {
    const text = 'We visited each vertex Now we start again.'
    const timed = words(text).map((w, i) => i < 4 ? w : { ...w, start: w.start + 900, end: w.end + 900 })
    expect(splitTurn(text, timed, 0)).toEqual([
      { text: 'We visited each vertex', startMs: 0, endMs: 390, boundary: 'PAUSE' },
      { text: 'Now we start again.', startMs: 1300, endMs: 1690 },
    ])
    expect(split(text)).toHaveLength(1)
  })
  it('词级时间与格式化数字不匹配时不猜停顿', () => {
    const raw = words('We have twenty three students in class')
    raw[4].start += 1300
    raw[4].end += 1300
    expect(splitTurn('We have 23 students in class', raw, 500)).toEqual([
      { text: 'We have 23 students in class', startMs: 500 },
    ])
  })
  it('短句可以独立成句，缩写不被当成句号', () => {
    expect(split('Yes. No.')).toHaveLength(2)
    expect(split('Ask Prof. Green about it.')).toHaveLength(1)
  })
  it('空内容没有句子，超长句子不超过后端上限', () => {
    expect(split('  ')).toEqual([])
    const long = split(Array(2000).fill('word').join(' '))
    expect(long.length).toBeGreaterThan(1)
    expect(Math.max(...long.map((s) => s.text.length))).toBeLessThanOrEqual(4000)
  })
})
