import { useEffect, useState } from 'react'

export interface CaptionPair { en: string; zh: string }

/** 演到第几行、这行英文出了几个词、译文出来没有。 */
export interface Playhead { line: number; words: number; translated: boolean }

export const wordsOf = (line: CaptionPair) => line.en.split(' ')

export const lastFrame = (lines: CaptionPair[]): Playhead =>
  ({ line: lines.length - 1, words: wordsOf(lines[lines.length - 1]).length, translated: true })

/** 下一帧和到达它要等的毫秒数，演完返回 null。 */
export function nextFrame(lines: CaptionPair[], at: Playhead): { frame: Playhead; delay: number } | null {
  const words = wordsOf(lines[at.line])
  if (at.words < words.length) {
    // 长词说得久一点。每行开头留一口气。
    const delay = at.words === 0 ? 450 : 80 + words[at.words - 1].length * 16
    return { frame: { ...at, words: at.words + 1 }, delay }
  }
  if (!at.translated) return { frame: { ...at, translated: true }, delay: 220 }
  if (at.line < lines.length - 1) return { frame: { line: at.line + 1, words: 0, translated: false }, delay: 700 }
  return null
}

/** 从零开始演一遍，停在最后一句。系统设置了减少动态效果时直接给出最后的画面。lines 要用固定的引用。 */
export function useCaptions(lines: CaptionPair[]) {
  const [at, setAt] = useState<Playhead>(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? lastFrame(lines) : { line: 0, words: 0, translated: false })
  const next = nextFrame(lines, at)
  useEffect(() => {
    if (!next) return
    const timer = setTimeout(() => setAt(next.frame), next.delay)
    return () => clearTimeout(timer)
  }, [lines, at])
  return at
}
