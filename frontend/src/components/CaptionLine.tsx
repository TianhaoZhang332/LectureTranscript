import { cn } from 'cn'
import { wordsOf, type CaptionPair } from './captions'

/** 一句中英对照。没出现的字也占好位置，播放时版面不会跳。 */
export function CaptionLine({ line, words, translated, enClass, zhClass, cursorClass }: {
  line: CaptionPair
  words: number
  translated: boolean
  enClass: string
  zhClass: string
  cursorClass: string
}) {
  return (
    <>
      <span lang="en" aria-hidden className={cn('block', enClass)}>
        {wordsOf(line).map((word, i) => (
          <span key={i}>
            {i > 0 && ' '}
            <span className={cn('relative inline-block', i < words ? 'animate-caption-word' : 'opacity-0')}>
              {word}
              {i === words - 1 && !translated && (
                <span className={cn('absolute top-[0.22em] left-full ml-[0.28em] h-[1em] w-[0.38em]', cursorClass)} />
              )}
            </span>
          </span>
        ))}
      </span>
      <span lang="zh-Hans" className={cn('block', zhClass, translated ? 'animate-caption-zh' : 'opacity-0')}>{line.zh}</span>
    </>
  )
}
