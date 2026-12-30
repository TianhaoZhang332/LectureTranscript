import type { Boundary } from '@/lib/types'
import { OBSERVE_MS, PAUSE_MS, PauseWindow } from './pause'
import { sentenceEnding, splitTurn, type Sentence, type Word } from './sentences'

export interface TimedText { text: string; startedAt: number; endedAt?: number; boundary?: Boundary }
export interface SttEvents {
  onOpen(): void
  onPartial(partial: TimedText): void
  /** 可能是空数组，表示这一段最终没有内容。 */
  onFinal(sentences: TimedText[]): void
  /** 只在意外断开时触发，主动 close() 不会触发。 */
  onDrop(info: { code: number; reason: string }): void
}

const URL_BASE = import.meta.env.VITE_STT_WS_URL ?? 'wss://streaming.assemblyai.com/v3/ws'
const MODEL = 'assemblyai-stt-3-7-realtime'
const CONNECT_TIMEOUT = 8000
const FINAL_TIMEOUT = 3000
type ForceReason = 'pause' | 'punctuation' | 'limit'

export function sttUrl(token: string, sampleRate: number, keyterms: string[]) {
  const params = new URLSearchParams({
    token,
    speech_model: MODEL,
    mode: 'balanced',
    sample_rate: String(sampleRate),
    encoding: 'pcm_s16le',
    // 列表参数要写成 JSON 数组，重复传参会被拒绝（错误码 3006）。
    language_codes: '["en"]',
  })
  if (keyterms.length) params.set('keyterms_prompt', JSON.stringify(keyterms.slice(0, 100)))
  return `${URL_BASE}?${params}`
}

/** 一次识别连接。断线或暂停后不复用，重新申请令牌再建一个。 */
export class SttSession {
  private readonly ws: WebSocket
  private readonly timer: ReturnType<typeof setTimeout>
  private open = false
  private done = false
  private closing?: () => void
  private error = ''
  private sentMs = 0
  // 识别服务的时间从本次连接的第一段音频算起。锚点把它换算成真实时间，
  // 音频中途停顿（例如电脑睡眠）后会多一个锚点。
  private anchors: { audioMs: number; wallMs: number }[] = []
  private partial?: { turn: number; text: string; words: Word[] }
  private finished = new Set<number>()
  private forced = -1
  private forceReason?: ForceReason
  private readonly pauses = new PauseWindow()
  private tail?: Sentence
  private tailTimer?: ReturnType<typeof setTimeout>
  private closeTimer?: ReturnType<typeof setTimeout>

  constructor(
    url: string,
    private readonly sampleRate: number,
    private readonly events: SttEvents,
    private readonly now: () => number,
  ) {
    this.ws = new WebSocket(url)
    this.ws.binaryType = 'arraybuffer'
    this.ws.onmessage = (event) => this.receive(JSON.parse(event.data))
    this.ws.onclose = (event) => this.finish(event.code, event.reason)
    this.timer = setTimeout(() => this.drop('timeout'), CONNECT_TIMEOUT)
  }

  send(chunk: ArrayBuffer) {
    if (!this.open || this.closing || this.ws.readyState !== WebSocket.OPEN) return
    // 积压超过约 5 秒说明网络已断，浏览器可能很久之后才报告关闭。
    if (this.ws.bufferedAmount > this.sampleRate * 2 * 5) return this.drop('stalled')
    const chunkMs = (chunk.byteLength / 2 / this.sampleRate) * 1000
    const startedAt = this.now() - chunkMs
    const last = this.anchors.at(-1)
    if (!last || Math.abs(startedAt - (last.wallMs + this.sentMs - last.audioMs)) > 1000) {
      this.anchors.push({ audioMs: this.sentMs, wallMs: startedAt })
    }
    this.pauses.observe(chunk, this.sentMs, this.sentMs + chunkMs)
    this.sentMs += chunkMs
    this.resolveTail()
    this.ws.send(chunk)
    // Waiting for a provisional full stop can be too late when the next clause starts immediately.
    const current = this.partial
    if (current && current.words.length >= 3 && this.forced !== current.turn
        && this.pauses.canEndTurn(current.words[0].start)) {
      this.force(current.turn, 'pause')
    }
  }

  private force(turn: number, reason: ForceReason) {
    this.forced = turn
    this.forceReason = reason
    this.ws.send('{"type":"ForceEndpoint"}')
  }

  /** 正常结束，等识别服务交回最后一句再关闭。 */
  close(): Promise<void> {
    if (this.done) return Promise.resolve()
    return new Promise((resolve) => {
      this.closing = resolve
      if (this.open && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send('{"type":"Terminate"}')
        this.closeTimer = setTimeout(() => this.finish(1000, ''), FINAL_TIMEOUT)
      } else this.finish(1000, '')
    })
  }

  /** 按断线处理，不等服务端。 */
  drop(reason: string) {
    this.finish(4000, reason)
  }

  private receive(message: any) {
    if (this.done) return
    switch (message.type) {
      case 'Begin': {
        this.open = true
        clearTimeout(this.timer)
        const model = message.configuration?.model
        if (model && model !== MODEL) console.warn('识别服务使用了其他模型', model)
        this.events.onOpen()
        break
      }
      case 'SpeechStarted':
        this.resolveTail(true, message.timestamp)
        break
      case 'Turn':
        this.turn(message)
        break
      case 'Termination':
        this.finish(1000, '')
        break
      case 'Error':
        this.error = String(message.error ?? '')
        break
    }
  }

  private turn(message: { turn_order: number; end_of_turn: boolean; transcript: string; words?: Word[] }) {
    const { turn_order: turn, transcript: text, words = [] } = message
    if (this.finished.has(turn)) return
    this.resolveTail(true, words[0]?.start)
    if (message.end_of_turn) {
      this.finished.add(turn)
      this.partial = undefined
      this.emitFinal(text, words, this.forced === turn ? this.forceReason : undefined)
      return
    }
    if (!text.trim()) return
    this.partial = { turn, text, words }
    this.events.onPartial({ text, startedAt: this.wallTime(words[0]?.start ?? this.sentMs) })

    // Fallback for noisy rooms without detectable silence.
    const length = words.length ? words[words.length - 1].end - words[0].start : 0
    const naturalEnd = sentenceEnding(text)
    if (this.forced !== turn && !this.closing && (length > 25000 || (length > 15000 && naturalEnd))) {
      this.force(turn, naturalEnd ? 'punctuation' : 'limit')
    }
  }

  private timed(s: Sentence): TimedText {
    const row: TimedText = { text: s.text, startedAt: this.wallTime(s.startMs) }
    if (s.endMs !== undefined) row.endedAt = Math.max(row.startedAt, this.wallTime(s.endMs))
    if (s.boundary) row.boundary = s.boundary
    return row
  }

  private emitFinal(text: string, words: Word[], reason?: ForceReason | 'disconnect') {
    const parts = splitTurn(text, words, this.sentMs)
    const last = parts.at(-1)
    if (last && (reason === 'limit' || reason === 'disconnect')) {
      // A forced endpoint or an unsent partial at disconnect may include an artificial period.
      last.boundary = 'CONTINUE'
    } else if (last && last.endMs !== undefined && /[\p{L}\p{N}]$/u.test(last.text)) {
      const measured = reason === 'pause' ? 'PAUSE' : this.pauses.after(last.endMs)
      if (measured) last.boundary = measured
      else if (!this.closing) {
        // Only ambiguous endings get an observation window. Show the English immediately.
        this.tail = parts.pop()
        if (parts.length) this.events.onFinal(parts.map((s) => this.timed(s)))
        this.events.onPartial(this.timed(last))
        this.tailTimer = setTimeout(() => this.resolveTail(true), OBSERVE_MS)
        return
      }
    }
    this.events.onFinal(parts.map((s) => this.timed(s)))
  }

  private resolveTail(flush = false, nextStart?: number) {
    const tail = this.tail
    if (!tail || tail.endMs === undefined) return
    const gap = nextStart === undefined ? NaN : nextStart - tail.endMs
    const signal = Number.isFinite(gap) && gap >= 0
      ? gap >= PAUSE_MS ? 'PAUSE' : 'CONTINUE'
      : this.pauses.after(tail.endMs)
    if (!signal && !flush) return
    clearTimeout(this.tailTimer)
    this.tail = undefined
    this.events.onFinal([this.timed({ ...tail, boundary: signal ?? 'CONTINUE' })])
  }

  private wallTime(audioMs: number) {
    const anchor = this.anchors.findLast((a) => a.audioMs <= audioMs) ?? this.anchors[0]
    return anchor ? anchor.wallMs + audioMs - anchor.audioMs : this.now()
  }

  private finish(code: number, reason: string) {
    if (this.done) return
    this.done = true
    clearTimeout(this.timer)
    clearTimeout(this.closeTimer)
    this.resolveTail(true)
    // 还没定稿的半句也留下来，不让已经听到的内容消失。
    if (this.partial) this.emitFinal(this.partial.text, this.partial.words, 'disconnect')
    this.ws.close()
    if (this.closing) this.closing()
    else this.events.onDrop({ code, reason: this.error || reason })
  }
}
