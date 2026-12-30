import type { Term } from '@/lib/types'

export interface TermMatcher { en: RegExp | null; zh: RegExp | null }

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// 长词优先，“optimal solution” 不会只标出 “optimal”。
const alternation = (words: string[]) => words.sort((a, b) => b.length - a.length).map(escape).join('|')

export function buildMatcher(terms: Term[]): TermMatcher {
  const en = terms.map((t) => t.textEn)
  const zh = terms.flatMap((t) => (t.textZh ? [t.textZh] : []))
  return {
    en: en.length ? new RegExp(`(?<![\\p{L}\\p{N}])(${alternation(en)})(?![\\p{L}\\p{N}])`, 'giu') : null,
    zh: zh.length ? new RegExp(`(${alternation(zh)})`, 'gu') : null,
  }
}

export function countTerms(texts: string[], matcher: TermMatcher): Map<string, number> {
  const counts = new Map<string, number>()
  if (!matcher.en) return counts
  for (const text of texts) {
    for (const [match] of text.matchAll(matcher.en)) {
      const key = match.toLowerCase()
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  return counts
}
