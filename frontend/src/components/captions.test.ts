import { expect, it } from 'vitest'
import { lastFrame, nextFrame, type Playhead } from './captions'

it('英文逐词出现，说完才出译文，再换下一行，最后停住', () => {
  const lines = [{ en: 'Hello there', zh: '你好' }, { en: 'Bye', zh: '再见' }]
  const seen: string[] = []
  let at: Playhead = { line: 0, words: 0, translated: false }
  for (let next = nextFrame(lines, at); next; next = nextFrame(lines, at)) {
    at = next.frame
    seen.push(`${at.line}:${at.words}${at.translated ? '译' : ''}`)
  }
  expect(seen).toEqual(['0:1', '0:2', '0:2译', '1:0', '1:1', '1:1译'])
  expect(at).toEqual(lastFrame(lines))
})
