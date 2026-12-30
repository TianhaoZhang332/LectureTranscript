import { api, ApiError, serverNow } from '@/lib/api'
import type { FinalSegment, Lecture } from '@/lib/types'
import { openMicrophone, type Microphone } from './microphone'
import { Outbox } from './outbox'
import type { BlockReason, LiveAction } from './state'
import { SttSession, sttUrl, type TimedText } from './stt-session'

const RETRY_DELAYS = [500, 2000, 5000, 10000, 15000]

/** 串起麦克风、识别连接和字幕保存。React 只负责显示它派发的状态。 */
export class LiveController {
  readonly outbox: Outbox
  private run = 0 // 每次开始、暂停都加一，让旧的异步步骤自行作废
  private mic?: Microphone
  private session?: SttSession
  private retry?: ReturnType<typeof setTimeout>
  private attempt = 0
  private everOpen = false
  private readonly lectureStart: number

  constructor(
    lecture: Lecture,
    username: string,
    private readonly keyterms: () => string[],
    private readonly dispatch: (action: LiveAction) => void,
  ) {
    this.lectureStart = Date.parse(lecture.startedAt)
    this.outbox = new Outbox(
      `lecturelive:unsaved:${username}:${lecture.id}`,
      (batch) => api.submitSegments(lecture.id, batch),
      {
        onSaved: (rows) => dispatch({ type: 'rows', rows }),
        onRejected: (clientId) => dispatch({ type: 'rejected', clientId }),
        onChange: (state) => dispatch({ type: 'outbox', ...state }),
      },
    )
  }

  /** 返回清理函数，供 useEffect 使用。 */
  attach() {
    const offline = () => this.session?.drop('offline')
    const online = () => {
      void this.outbox.flush()
      if (this.retry) this.connect(this.run)
    }
    window.addEventListener('offline', offline)
    window.addEventListener('online', online)
    void this.outbox.flush()
    return () => {
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', online)
      // 离开页面也等最后一句定稿并保存，发送完成后队列自然停下。
      void this.stop()
    }
  }

  async start() {
    if (this.mic || this.session) return
    const run = ++this.run
    this.attempt = 0
    this.everOpen = false
    this.dispatch({ type: 'status', status: 'connecting' })
    try {
      const mic = await openMicrophone(
        (chunk) => this.session?.send(chunk),
        () => this.block('mic-missing'),
      )
      if (run !== this.run) return mic.close()
      this.mic = mic
    } catch (error) {
      if (run === this.run) {
        this.block(error instanceof DOMException && error.name === 'NotAllowedError' ? 'mic-denied' : 'mic-missing')
      }
      return
    }
    this.connect(run)
  }

  async pause() {
    this.dispatch({ type: 'status', status: 'paused' })
    await this.stop()
  }

  private async stop() {
    this.run++
    clearTimeout(this.retry)
    this.retry = undefined
    this.mic?.close()
    this.mic = undefined
    const session = this.session
    this.session = undefined
    await session?.close()
  }

  private block(reason: BlockReason) {
    void this.stop()
    this.dispatch({ type: 'blocked', reason })
  }

  private async connect(run: number) {
    clearTimeout(this.retry)
    this.retry = undefined
    let token: string
    try {
      token = (await api.sttToken()).token
    } catch (error) {
      if (run !== this.run) return
      const { status, retryAfterMs } = error instanceof ApiError ? error : new ApiError(0, '')
      if (status === 401) return this.block('auth')
      if (status === 503) return this.block('stt')
      return this.reconnect(run, retryAfterMs)
    }
    if (run !== this.run || !this.mic) return

    let openedAt = 0
    this.session = new SttSession(sttUrl(token, this.mic.sampleRate, this.keyterms()), this.mic.sampleRate, {
      onOpen: () => {
        openedAt = Date.now()
        this.everOpen = true
        if (run === this.run) this.dispatch({ type: 'status', status: 'live' })
      },
      onPartial: (partial) => this.dispatch({ type: 'partial', partial }),
      onFinal: (sentences) => this.save(sentences),
      onDrop: ({ code, reason }) => {
        if (run !== this.run) return
        this.session = undefined
        // 1008 是令牌或账户问题，3006 是参数错误，重试没有用。并发数超限除外。
        if ((code === 1008 || code === 3006) && !/concurrent/i.test(reason)) {
          console.error('识别服务拒绝连接', code, reason)
          return this.block('stt')
        }
        if (openedAt && Date.now() - openedAt > 10000) this.attempt = 0
        this.reconnect(run)
      },
    }, serverNow)
  }

  private reconnect(run: number, atLeastMs = 0) {
    // 一次都没连上过就别让人一直等，说明情况并给重试按钮。
    if (!this.everOpen && this.attempt >= 3) return this.block('stt')
    const delay = Math.max(atLeastMs, RETRY_DELAYS[Math.min(this.attempt++, RETRY_DELAYS.length - 1)])
    this.dispatch({ type: 'status', status: this.everOpen ? 'reconnecting' : 'connecting' })
    this.retry = setTimeout(() => this.connect(run), delay)
  }

  private save(sentences: TimedText[]) {
    const items: FinalSegment[] = sentences.map((s) => ({
      clientId: crypto.randomUUID(),
      // 时钟误差可能让第一句略早于开课时间，后端会拒绝。
      startedAt: new Date(Math.max(this.lectureStart, Math.round(s.startedAt))).toISOString(),
      textEn: s.text,
      endedAt: s.endedAt === undefined ? undefined : new Date(Math.max(this.lectureStart, Math.round(s.endedAt))).toISOString(),
      boundary: s.boundary,
    }))
    this.dispatch({ type: 'finals', items })
    if (items.length) this.outbox.add(items)
  }
}
