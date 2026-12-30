import { cn } from 'cn'
import { createContext, memo, useContext } from 'react'
import type { TermMatcher } from './terms'

export const MatcherContext = createContext<TermMatcher>({ en: null, zh: null })

/** 显示一句话并标出课程术语。 */
export const TermText = memo(function TermText({ text, lang, board }: { text: string; lang: 'en' | 'zh'; board?: boolean }) {
  const pattern = useContext(MatcherContext)[lang]
  if (!pattern) return <>{text}</>
  // split 带捕获组时，奇数位是匹配到的词。
  return text.split(pattern).map((part, i) =>
    i % 2 ? <mark key={i} className={cn('bg-transparent text-inherit', board ? 'text-chalk-yellow' : 'bg-[#cbd7fd]')}>{part}</mark> : part,
  )
})
