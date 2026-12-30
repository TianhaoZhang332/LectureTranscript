import { describe, expect, it } from 'vitest'
import { splitTurn } from './sentences'

const words = (text: string) => text.split(' ').map((t, i) => ({ text: t, start: i * 100, end: i * 100 + 90 }))
const split = (text: string) => splitTurn(text, words(text), 0)

describe('splitTurn', () => {
  it('按句切开并保留每句的开始时间', () => {
    expect(split('Sort by finish time. Then take the first one.')).toEqual([
      { text: 'Sort by finish time.', startMs: 0 },
      { text: 'Then take the first one.', startMs: 400 },
    ])
  })
  it('不在缩写和小数处切开', () => {
    expect(split('As Dr. Smith said, the ratio is 1.5 here.')).toHaveLength(1)
  })
  it('没有逐词时间时退回给定时间', () => {
    expect(splitTurn('Hello there everyone.', [], 700)).toEqual([{ text: 'Hello there everyone.', startMs: 700 }])
  })
  it('空内容没有句子，超长句子不超过后端上限', () => {
    expect(split('  ')).toEqual([])
    const long = split(Array(2000).fill('word').join(' '))
    expect(long.length).toBeGreaterThan(1)
    expect(Math.max(...long.map((s) => s.text.length))).toBeLessThanOrEqual(4000)
  })
})
