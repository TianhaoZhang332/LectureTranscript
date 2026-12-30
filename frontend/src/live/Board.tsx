import { Pause, Play } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { LiveSegment, LiveState } from './state'
import { TermText } from './TermText'

const SCALES = [0.7, 0.85, 1, 1.2, 1.4]
const pill = 'inline-flex min-h-12 items-center justify-center gap-2.5 rounded-full border border-[#7f9d91] px-5 whitespace-nowrap hover:bg-white/10 disabled:opacity-40'

const isSettled = (s: LiveSegment) => s.translation === 'COMPLETED' || s.translation === 'FAILED' || s.translation === 'DISABLED'
const usesTranslation = (s: LiveSegment) => s.translation !== null && s.translation !== 'DISABLED'

/** 大字显示最近一句已经翻好的话，更新的英文排在下方。没有开翻译时直接放大英文。 */
export function pickBoardLines(segments: LiveSegment[]) {
  const settled = segments.some(usesTranslation) ? segments.findLastIndex(isSettled) : segments.length - 1
  const at = settled < 0 ? segments.length - 1 : settled
  return { past: segments.slice(Math.max(0, at - 3), Math.max(0, at)), current: segments[at], next: segments.slice(at + 1).slice(-2) }
}

/** 长句自动缩小，避免一句话占满整块黑板。汉字按两个字母宽计算。 */
function fitSize(text: string) {
  const width = [...text].reduce((sum, ch) => sum + (ch > '\u2e80' ? 2 : 1), 0)
  return width > 130 ? 0.6 : width > 70 ? 0.78 : 1
}

export function Board({ title, state, status, listening, notice, onToggle, onExit }: {
  title: string
  state: LiveState
  status: ReactNode
  listening: boolean
  notice: string | null
  onToggle: () => void
  onExit: () => void
}) {
  const [scale, setScale] = useState(() => {
    try { return Number(localStorage.getItem('lecturelive:board-size') ?? 2) }
    catch { return 2 }
  })
  useEffect(() => {
    try { localStorage.setItem('lecturelive:board-size', String(scale)) }
    catch { /* 没有可用的本地存储时，字号仍可在当前黑板上调整。 */ }
  }, [scale])

  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement) onExit() }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onExit() }
    document.addEventListener('fullscreenchange', onChange)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      window.removeEventListener('keydown', onKey)
    }
  }, [onExit])

  const { past, current, next } = pickBoardLines(state.segments)
  const big = current?.textZh ?? current?.textEn ?? ''
  const size = SCALES[scale] ?? 1
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-board font-board text-chalk">
      <main className="flex min-h-0 flex-1 flex-col justify-end gap-9 overflow-hidden px-[max(6%,20px)] pt-8 pb-10">
        <div className="flex flex-none flex-col gap-5 text-chalk-dim max-md:[&>:not(:last-child)]:hidden">
          {past.map((s) => (
            <div key={s.clientId}>
              <p className="text-2xl leading-[1.45]"><TermText board text={s.textZh ?? s.textEn} lang={s.textZh ? 'zh' : 'en'} /></p>
              {s.textZh && <p lang="en" className="text-[17px] leading-[1.45]"><TermText board text={s.textEn} lang="en" /></p>}
            </div>
          ))}
        </div>
        {current && (
          <div className="flex flex-none flex-col gap-4">
            <p lang={current.textZh ? undefined : 'en'} className="leading-[1.3] font-bold text-balance"
              style={{ fontSize: `calc(clamp(34px, 4.6vw, 72px) * ${size * fitSize(big)})` }}>
              <TermText board text={big} lang={current.textZh ? 'zh' : 'en'} />
            </p>
            {current.textZh && (
              <p lang="en" className="text-xl leading-[1.4] text-[#e3ebe4] md:text-[27px]"><TermText board text={current.textEn} lang="en" /></p>
            )}
          </div>
        )}
        <div className="min-h-29 flex-none border-t-2 border-[#5f8275] pt-6 text-xl leading-normal text-chalk-dim md:text-[27px]">
          {next.map((s) => <p key={s.clientId} lang="en"><TermText board text={s.textEn} lang="en" /></p>)}
          {state.partial && (
            <p lang="en">
              {state.partial.text}
              <span aria-hidden className="ml-2 inline-block h-[5px] w-3.5 rounded-full bg-chalk" />
            </p>
          )}
          {notice && <p role="status" className="text-[#ffc79a]">{notice}</p>}
          {!notice && !listening && !state.partial && <p>已暂停，没有在听</p>}
        </div>
      </main>
      <footer className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3.5 border-t-[6px] border-board-ledge bg-board-dark px-[max(6%,20px)] py-4">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold">{title}</h1>
          <p className="text-base text-chalk-dim tabular-nums">{status}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button type="button" aria-label="缩小字号" disabled={scale === 0} onClick={() => setScale(scale - 1)} className={`${pill} text-[15px]`}>小字</button>
          <button type="button" aria-label="放大字号" disabled={scale === SCALES.length - 1} onClick={() => setScale(scale + 1)} className={`${pill} text-[19px]`}>大字</button>
          <button type="button" onClick={onToggle} className={`${pill} bg-chalk font-semibold text-board-dark hover:bg-white`}>
            {listening ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
            {listening ? '暂停' : '继续'}
          </button>
          <button type="button" onClick={onExit} className={pill}>退出全屏</button>
        </div>
      </footer>
    </div>
  )
}
