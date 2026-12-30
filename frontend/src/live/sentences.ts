import type { Boundary } from '@/lib/types'

export interface Word { text: string; start: number; end: number }
export interface Sentence { text: string; startMs: number; endMs?: number; boundary?: Boundary }

const MAX_LENGTH = 3900
const INTERNAL_PAUSE_MS = 800
const ABBREVIATION = /(?:^|\s)(?:Dr|Mr|Mrs|Ms|Prof|St|vs|etc|Fig|Eq|No|e\.g|i\.e|cf)\.$/i
const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' })

export const sentenceEnding = (text: string) =>
  /[.?!]["'”’)\]}]*$/.test(text.trimEnd()) && !ABBREVIATION.test(text.trimEnd()) && !/\.{2,}$/.test(text.trimEnd())

const token = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()

/** Only infer gaps when written words align. Formatted numbers and contractions can change the count. */
export function splitTurn(transcript: string, words: Word[], fallbackMs: number): Sentence[] {
  const pieces: string[] = []
  for (const { segment } of segmenter.segment(transcript.trim())) {
    const last = pieces.at(-1)
    if (last !== undefined && ABBREVIATION.test(last.trimEnd())) pieces[pieces.length - 1] = last + segment
    else pieces.push(segment)
  }

  const tokens = transcript.trim().split(/\s+/)
  const valid = words.length > 0 && words.every((w, i) => Number.isFinite(w.start) && Number.isFinite(w.end)
    && w.start >= 0 && w.end >= w.start && (!i || w.start >= words[i - 1].start))
  const aligned = valid && words.length === tokens.length && words.every((w, i) => token(w.text) === token(tokens[i]))
  let index = 0
  const result: Sentence[] = []
  for (const piece of pieces.flatMap(limitLength)) {
    const text = piece.trim()
    if (!text) continue
    const local = [...text.matchAll(/\S+/g)]
    const count = local.length
    const at = Math.min(words.length - 1, Math.floor(index / tokens.length * words.length))
    if (!aligned || index + count > words.length) {
      result.push({ text, startMs: valid ? words[at].start : fallbackMs })
    } else {
      let start = 0
      for (let i = 1; i <= count; i++) {
        const last = words[index + i - 1]
        const cut = i < count && i - start >= 3 && count - i >= 2
          && words[index + i].start - last.end >= INTERNAL_PAUSE_MS
          && !ABBREVIATION.test(local[i - 1][0])
        if (i !== count && !cut) continue
        const part: Sentence = {
          text: text.slice(local[start].index, local[i]?.index ?? text.length).trimEnd(),
          startMs: words[index + start].start, endMs: last.end,
        }
        // PAUSE only substitutes for a missing full stop. The server still checks the grammar.
        if (cut && !sentenceEnding(part.text)) part.boundary = 'PAUSE'
        result.push(part)
        start = i
      }
    }
    index += count
  }
  return result
}

function limitLength(text: string): string[] {
  const parts: string[] = []
  while (text.length > MAX_LENGTH) {
    const space = text.lastIndexOf(' ', MAX_LENGTH)
    const cut = space > 0 ? space : MAX_LENGTH
    parts.push(text.slice(0, cut))
    text = text.slice(cut)
  }
  return [...parts, text]
}
