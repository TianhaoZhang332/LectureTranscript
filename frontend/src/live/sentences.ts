export interface Word { text: string; start: number; end: number }
export interface Sentence { text: string; startMs: number }

const MAX_LENGTH = 3900 // 后端上限是 4000 字符
const ABBREVIATION = /(?:^|\s)(?:Dr|Mr|Mrs|Ms|Prof|St|vs|etc|Fig|Eq|No|e\.g|i\.e|cf)\.$/i
const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' })

/** 把一段定稿（可能包含多句）拆成句子，并用逐词时间找到每句的开始位置。 */
export function splitTurn(transcript: string, words: Word[], fallbackMs: number): Sentence[] {
  const pieces: string[] = []
  for (const { segment } of segmenter.segment(transcript.trim())) {
    const last = pieces.at(-1)
    if (last !== undefined && (ABBREVIATION.test(last.trimEnd()) || last.length + segment.length < 12)) {
      pieces[pieces.length - 1] = last + segment
    } else pieces.push(segment)
  }

  const total = transcript.trim().split(/\s+/).length
  let index = 0
  const result: Sentence[] = []
  for (const piece of pieces.flatMap(limitLength)) {
    const text = piece.trim()
    if (!text) continue
    // 词数一般与逐词时间一一对应，对不上时按比例取最接近的词。
    const at = words.length === total ? index : Math.floor((index / total) * words.length)
    result.push({ text, startMs: words[at]?.start ?? words[0]?.start ?? fallbackMs })
    index += text.split(/\s+/).length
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
