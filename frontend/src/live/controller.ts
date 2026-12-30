import { api, ApiError, serverNow } from '@/lib/api'
import type { FinalSegment, Lecture } from '@/lib/types'
import { openMicrophone, type Microphone } from './microphone'
import { Outbox, outboxKey } from './outbox'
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
  private readonly lectureId: number
  private ended: boolean
  private deleted = false

  constructor(
    lecture: Lecture,
    username: string,
    private readonly keyterms: () => string[],
    private readonly dispatch: (action: LiveAction) => void,
    private readonly onLecture: (lecture: Lecture | null) => void,
  ) {
    this.lectureStart = Date.parse(lecture.startedAt)
    this.lectureId = lecture.id
    this.ended = !!lecture.endedAt
    this.outbox = new Outbox(
      outboxKey(username, lecture.id),
      (batch) => api.submitSegments(lecture.id, batch),
      {
        onSaved: (rows) => dispatch({ type: 'rows', rows }),
        onRejected: (clientId) => dispatch({ type: 'rejected', clientId }),
        onMissing: () => this.synchronize(null),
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

  /** An older snapshot cannot reopen a lecture or supersede a committed deletion. */
  synchronize(lecture: Lecture | null) {
    if (this.deleted || (lecture && (lecture.id !== this.lectureId || (this.ended && !lecture.endedAt)))) return
    if (!lecture) {
      this.deleted = true
      this.outbox.stop()
    }
    if (!lecture || lecture.endedAt) {
      this.ended = true
      void this.pause()
    }
    this.onLecture(lecture)
  }

  sessionExpired() {
    if (!this.ended) this.block('auth')
  }

  private async checkLecture(run: number) {
    try {
      const lecture = await api.lectureStatus(this.lectureId)
      if (run !== this.run) return false
      this.synchronize(lecture)
      return !this.ended
    } catch (error) {
      if (run !== this.run) return false
      if (error instanceof ApiError && error.status === 404) this.synchronize(null)
      else if (error instanceof ApiError && error.status === 401) this.sessionExpired()
      else if (this.mic) this.reconnect(run)
      else this.block('stt')
      return false
    }
  }

  async start() {
    if (this.ended || this.mic || this.session) return
    const run = ++this.run
    this.attempt = 0
    this.everOpen = false
    this.dispatch({ type: 'status', status: 'connecting' })
    if (!await this.checkLecture(run)) return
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
    void this.connect(run, true)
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
    if (this.deleted) session?.drop('deleted')
    else await session?.close()
  }

  private block(reason: BlockReason) {
    void this.stop()
    this.dispatch({ type: 'blocked', reason })
  }

  private async connect(run: number, checked = false) {
    clearTimeout(this.retry)
    this.retry = undefined
    if (this.ended || run !== this.run || (!checked && !await this.checkLecture(run))) return
    let token: string
    try {
      token = (await api.sttToken(this.lectureId)).token
    } catch (error) {
      if (run !== this.run) return
      const { status, retryAfterMs } = error instanceof ApiError ? error : new ApiError(0, '')
      if (status === 401) return this.block('auth')
      if (status === 404) return this.synchronize(null)
      if (status === 400) {
        if (await this.checkLecture(run)) this.block('stt')
        return
      }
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
