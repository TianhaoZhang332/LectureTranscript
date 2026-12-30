import { ArrowDown } from 'lucide-react'
import { memo, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { formatOffset } from '@/lib/format'
import type { LiveSegment, LiveState } from './state'
import { TermText } from './TermText'

const row = 'flex gap-5 px-4 md:px-6'
const time = 'w-13 shrink-0 text-sm tabular-nums'

/** 字幕流。停在底部时跟随最新一句，往上翻时保持位置不动。 */
export function Transcript({ follow, segments, partial, empty, children }: {
  /** 听课时跟随最新一句。回看和查找从头开始看。 */
  follow: boolean
  segments: LiveSegment[]
  partial: LiveState['partial']
  empty: string
  children?: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const [following, setFollowing] = useState(follow)

  useLayoutEffect(() => {
    if (following && box.current) box.current.scrollTop = box.current.scrollHeight
  })

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={box}
        tabIndex={0}
        role="region"
        aria-label="字幕"
        className="h-full overflow-y-auto focus-visible:-outline-offset-3"
        onScroll={({ currentTarget: el }) => follow && setFollowing(el.scrollHeight - el.scrollTop - el.clientHeight < 40)}
      >
        <div className={`flex min-h-full flex-col pt-2 ${follow ? 'justify-end' : ''}`}>
          {empty && segments.length === 0 && !partial && <p className="px-4 py-6 text-base text-muted-foreground md:px-6">{empty}</p>}
          <Rows segments={segments} />
          {children}
          {partial && (
            <div className={`${row} mt-2 min-h-15 bg-secondary py-4 text-secondary-foreground`}>
              <span className={`${time} leading-7`}>{formatOffset(partial.offsetMs)}</span>
              <p lang="en" className="min-w-0 text-lg leading-7 font-medium">
                {partial.text}
                <span aria-hidden className="ml-1.5 inline-block h-[18px] w-2 -translate-y-px bg-primary align-middle" />
              </p>
            </div>
          )}
        </div>
      </div>
      {follow && !following && (
        <Button aria-label="回到最新字幕" title="回到最新字幕" onClick={() => setFollowing(true)}
          className="absolute right-5 bottom-4 size-11 animate-pop-in rounded-full p-0 shadow-lg">
          <ArrowDown className="size-5" />
        </Button>
      )}
    </div>
  )
}

const Rows = memo(function Rows({ segments }: { segments: LiveSegment[] }) {
  return segments.map((segment) => <Row key={segment.clientId} segment={segment} />)
})

const Row = memo(function Row({ segment: s }: { segment: LiveSegment }) {
  const note = s.rejected ? '这句没能保存'
    : s.translation === 'INCOMPLETE' ? '句子未完'
    : s.translation === 'FAILED' ? '翻译失败'
    : s.translation === 'PENDING' || s.translation === 'PROCESSING' ? '翻译中…' : null
  return (
    <div data-caption-id={s.clientId} className={`${row} py-[7px]`}>
      <span className={`${time} leading-[26px] text-[#5a6275]`}>{formatOffset(s.offsetMs)}</span>
      <div className="min-w-0">
        <p lang="en" className="text-[17px] leading-[26px]"><TermText text={s.textEn} lang="en" /></p>
        {s.textZh && <p lang="zh-Hans" className="text-base leading-[25px] text-muted-foreground"><TermText text={s.textZh} lang="zh" /></p>}
        {note && (
          <p className={`text-base leading-[25px] ${s.rejected || s.translation === 'FAILED' ? 'text-destructive' : 'text-[#5a6275]'}`}>{note}</p>
        )}
      </div>
    </div>
  )
})
