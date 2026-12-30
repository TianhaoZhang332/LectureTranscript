import { useMutation } from '@tanstack/react-query'
import { cn } from 'cn'
import { Pause, Play } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBlocker, useParams } from 'react-router'
import { actionError, ErrorNotice } from '@/components/ErrorNotice'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, ApiError, serverNow } from '@/lib/api'
import { saveFile } from '@/lib/download'
import { formatDate, formatOffset, formatTime } from '@/lib/format'
import { useLecture, useMe, useTerms } from '@/lib/queries'
import type { LectureDetail, Term } from '@/lib/types'
import { Board } from './Board'
import { hasTemporary, pendingFor } from './outbox'
import type { BlockReason, LiveState } from './state'
import { MatcherContext } from './TermText'
import { buildMatcher, countTerms } from './terms'
import { Transcript } from './Transcript'
import { useLiveLecture } from './useLiveLecture'

const STATUS: Record<LiveState['status'], string> = {
  idle: '没有在听', connecting: '正在连接', live: '正在识别', reconnecting: '正在重连', paused: '已暂停', blocked: '没有在听',
}

const BLOCKED: Record<BlockReason, { title: string; detail: string; action: string }> = {
  'mic-denied': {
    title: '浏览器没有麦克风权限',
    detail: '点地址栏旁边的图标，把麦克风改成“允许”，再回来重试。这节课和已有字幕都还在。',
    action: '重新检测麦克风',
  },
  'mic-missing': {
    title: '找不到可用的麦克风',
    detail: '检查麦克风有没有接好，或者是不是被其他程序占用，再重试。这节课和已有字幕都还在。',
    action: '重新检测麦克风',
  },
  stt: {
    title: '识别服务暂时连不上',
    detail: '先检查网络。网络正常的话是识别服务的问题，稍后重试会接着用同一节课。',
    action: '重试',
  },
  auth: {
    title: '登录已失效',
    detail: '在新标签页重新登录同一账号，再回到这里点继续。登录后会自动补存待存字幕。',
    action: '继续',
  },
}

const noTerms: Term[] = []

export function LecturePage() {
  const id = Number(useParams().lectureId)
  const me = useMe()
  const detail = useLecture(id)
  if (detail.data && me.data) return <LiveLecture key={id} detail={detail.data} username={me.data.username} />
  if (detail.isPending) return null
  if (detail.data === null) {
    return (
      <ErrorNotice title="找不到这节课" detail="课次可能已删除或属于另一个账号。已停止听课和自动补存。">
        {me.data && <PendingDownload username={me.data.username} id={id} />}
      </ErrorNotice>
    )
  }
  return <ErrorNotice title="这节课没有加载出来" onRetry={() => detail.refetch()} />
}

function PendingDownload({ username, id }: { username: string; id: number }) {
  const pending = pendingFor(username, id)
  const temporary = hasTemporary(username, id)
  useWarnBeforeUnload(temporary)
  if (!pending.length) return null
  return (
    <>
      {temporary && <p>浏览器无法保存全部待存字幕，请在刷新或关闭前下载。</p>}
      <Button variant="outline" onClick={() => saveFile(`lecture-${id}-unsaved.txt`,
        new Blob([pendingFor(username, id).map((s) => `[${s.startedAt}] ${s.textEn}`).join('\n')], { type: 'text/plain;charset=utf-8' }))}>
        下载本机待存的 {pending.length} 句
      </Button>
    </>
  )
}

function LiveLecture({ detail, username }: { detail: LectureDetail; username: string }) {
  const { lecture } = detail
  const terms = useTerms(lecture.courseId).data ?? noTerms
  const termsRef = useRef(terms)
  termsRef.current = terms
  const { state, controller, streamLost } = useLiveLecture(detail, username, () => termsRef.current.map((t) => t.textEn))
  const [board, setBoard] = useState(false)
  const [panel, setPanel] = useState(false)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [query, setQuery] = useState('')

  const ended = lecture.endedAt !== null
  const listening = state.status === 'live' || state.status === 'connecting' || state.status === 'reconnecting'
  const toggle = () => void (listening ? controller.pause() : controller.start())
  // 浏览器只允许在点击时进入全屏。iPhone 不支持网页全屏，那里只铺满窗口。
  const openBoard = () => {
    setBoard(true)
    void document.documentElement.requestFullscreen?.().catch(() => {})
  }
  const exitBoard = useCallback(() => {
    setBoard(false)
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  }, [])
  useEffect(() => {
    if (ended) {
      if (board) exitBoard()
      setConfirmEnd(false)
    }
  }, [ended, board, exitBoard])
  useEffect(() => () => {
    if (document.fullscreenElement === document.documentElement) void document.exitFullscreen().catch(() => {})
  }, [])
  useKeepAwake(listening)
  useWarnBeforeUnload(listening)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => listening && currentLocation.pathname !== nextLocation.pathname)

  const end = useMutation({
    mutationFn: async () => {
      await controller.pause()
      await controller.outbox.flush()
      return api.endLecture(lecture.id)
    },
    onSuccess: (updated) => controller.synchronize(updated),
    onError: (error) => {
      if (error instanceof ApiError && error.status === 404) controller.synchronize(null)
    },
  })

  const matcher = useMemo(() => buildMatcher(terms), [terms])
  const needle = query.trim().toLowerCase()
  const shown = useMemo(
    () => (needle ? state.segments.filter((s) => `${s.textEn}\n${s.textZh ?? ''}`.toLowerCase().includes(needle)) : state.segments),
    [state.segments, needle],
  )

  const blocked = !ended && state.block && BLOCKED[state.block]
  const temporary = hasTemporary(username, lecture.id)
  const status = <>{STATUS[state.status]} <Elapsed from={state.startedAt} running={!ended} /></>
  const notice = blocked ? blocked.title
    : state.status === 'reconnecting' ? '连接断开，正在重连。这段时间的声音不会转成字幕。'
    : streamLost ? '字幕推送正在重连，恢复后会补上译文。' : null
  const loginLink = <a href="/login" target="_blank" rel="noreferrer" className="font-medium underline underline-offset-4">打开登录页</a>

  return (
    <MatcherContext value={matcher}>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 bg-background px-4 py-3 max-md:order-last max-md:border-t md:border-b md:px-6">
            <div className="min-w-0">
              <h1 className="truncate text-[19px] font-semibold" title={lecture.title}>{lecture.title}</h1>
              <p className="text-[#5a6275] tabular-nums">
                {ended
                  ? <>{formatDate(lecture.startedAt)} {formatTime(lecture.startedAt)}–{formatTime(lecture.endedAt!)}</>
                  : status}
                ，共 {state.segments.length} 句
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 max-md:w-full max-md:*:flex-auto">
              {!ended && (
                <>
                  <Button onClick={toggle}>
                    {listening ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
                    {listening ? '暂停' : state.segments.length ? '继续' : '开始听'}
                  </Button>
                  <Button variant="outline" onClick={openBoard}>全屏听课</Button>
                </>
              )}
              <Button variant="outline" className="min-[1100px]:hidden" aria-expanded={panel} onClick={() => setPanel(!panel)}>查找和术语</Button>
              {!ended && <Button variant="outline" onClick={() => { end.reset(); setConfirmEnd(true) }}>结束课次</Button>}
            </div>
          </header>

          {blocked && state.segments.length === 0 ? (
            <div role="alert" className="flex flex-1 flex-col items-start justify-center gap-4 px-[max(20px,8%)] py-6">
              <h2 className="text-[30px] leading-tight font-semibold">{blocked.title}</h2>
              <p className="max-w-[34em] text-[17px] leading-relaxed text-muted-foreground">{blocked.detail} {state.block === 'auth' && loginLink}</p>
              <Button onClick={toggle}>{blocked.action}</Button>
            </div>
          ) : (
            <Transcript
              key={needle ? 'find' : ended ? 'ended' : 'live'}
              follow={!needle && !ended}
              segments={shown}
              partial={needle ? null : state.partial}
              empty={needle ? '这节课里没有找到这个词。' : ended ? '这节课没有字幕。' : listening ? '在听了，等老师开口。' : ''}
            >
              {blocked ? (
                <Notice>
                  <p><b className="font-semibold">{blocked.title}</b><br />{blocked.detail} {state.block === 'auth' && loginLink}</p>
                  <Button variant="outline" className="mt-2.5" onClick={toggle}>{blocked.action}</Button>
                </Notice>
              ) : notice && <Notice><b className="font-semibold">{notice}</b></Notice>}
              {temporary && <Notice><PendingDownload username={username} id={lecture.id} /></Notice>}
              {state.problem && state.block !== 'auth' && (
                <Notice>
                  {state.problem === 'auth'
                    ? <>登录已失效，有 {state.waiting} 句还没保存，重新登录同一账号后会自动补存。{loginLink}</>
                    : <>有 {state.waiting} 句还没保存，恢复后会自动补上。</>}
                </Notice>
              )}
              {state.status === 'paused' && !ended && !state.partial && (
                <p className="mt-2 bg-muted px-4 py-4 text-base md:px-6">已暂停</p>
              )}
            </Transcript>
          )}
        </div>

        <aside
          aria-label="查找和术语"
          className={cn('w-[min(312px,100%)] shrink-0 flex-col gap-6 overflow-y-auto border-l bg-muted p-5 min-[1100px]:static min-[1100px]:flex',
            panel ? 'absolute inset-y-0 right-0 z-10 flex' : 'hidden')}
        >
          <Button variant="outline" className="self-start min-[1100px]:hidden" onClick={() => setPanel(false)}>关闭</Button>
          <div>
            <Label htmlFor="find" className="pb-1.5 font-semibold">在这节课里查找</Label>
            <Input id="find" type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
          <TermList terms={terms} segments={state.segments} matcher={matcher} />
        </aside>
      </div>

      {board && !ended && (
        <Board title={lecture.title} state={state} status={status} listening={listening}
          notice={temporary ? '浏览器无法保存全部待存字幕，请退出全屏下载。' : notice} onToggle={toggle} onExit={exitBoard} />
      )}

      <Dialog open={confirmEnd} onOpenChange={(open) => !end.isPending && setConfirmEnd(open)}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>结束这节课？</DialogTitle>
            <DialogDescription>结束后不能再继续识别，字幕会留着供回看。只是课间休息的话，用暂停就好。</DialogDescription>
          </DialogHeader>
          {end.isError && <p role="alert" className="text-base text-destructive">{actionError(end.error, '没有结束成功，检查网络后再试。')}识别已经暂停。</p>}
          <DialogFooter>
            <Button variant="outline" disabled={end.isPending} onClick={() => setConfirmEnd(false)}>{end.isError ? '先不结束' : '接着上课'}</Button>
            <Button disabled={end.isPending} onClick={() => end.mutate()}>{end.isPending ? '正在结束' : '结束课次'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={blocker.state === 'blocked'} onOpenChange={(open) => !open && blocker.reset?.()}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>离开会停止识别</DialogTitle>
            <DialogDescription>这节课不会结束，回来后点“继续”可以接着听。离开期间的内容不会有字幕。</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => blocker.proceed?.()}>停止并离开</Button>
            <Button onClick={() => blocker.reset?.()}>留在这里</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MatcherContext>
  )
}

function Notice({ children }: { children: React.ReactNode }) {
  return <div role="status" className="mt-2 bg-warning px-4 py-3.5 text-base text-warning-foreground md:px-6">{children}</div>
}

function TermList({ terms, segments, matcher }: { terms: Term[]; segments: LiveState['segments']; matcher: ReturnType<typeof buildMatcher> }) {
  const counts = useMemo(() => countTerms(segments.map((s) => s.textEn), matcher), [segments, matcher])
  if (terms.length === 0) return null
  return (
    <section>
      <h2 className="pb-2 font-semibold">课程术语</h2>
      <ul>
        {terms.map((term) => (
          <li key={term.textEn} className="flex justify-between gap-3 border-t border-[#d3d9e6] py-2">
            <div className="min-w-0">
              <p lang="en" className="font-medium break-words">{term.textEn}</p>
              {term.textZh && <p className="text-muted-foreground">{term.textZh}</p>}
            </div>
            <span className="shrink-0 text-muted-foreground tabular-nums">{counts.get(term.textEn.toLowerCase()) ?? 0} 次</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Elapsed({ from, running }: { from: number; running: boolean }) {
  const [, tick] = useState(0)
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [running])
  return <>{formatOffset(serverNow() - from)}</>
}

/** 听课时不让屏幕熄灭，切回标签页后重新申请。 */
function useKeepAwake(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | undefined
    let released = false
    const acquire = async () => {
      if (document.visibilityState !== 'visible') return
      const next = await navigator.wakeLock.request('screen').catch(() => undefined)
      if (released) void next?.release()
      else lock = next
    }
    void acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      released = true
      document.removeEventListener('visibilitychange', acquire)
      void lock?.release()
    }
  }, [active])
}

function useWarnBeforeUnload(active: boolean) {
  useEffect(() => {
    if (!active) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [active])
}
