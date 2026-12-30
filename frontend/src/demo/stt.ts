import type { Word } from '@/live/sentences'
import { SCRIPT } from './script'

let next = 0 // 暂停后接着往下念，不从头开始

/** 顶替识别服务的 WebSocket，照着台词逐词“听写”。 */
export class DemoSttSocket {
  binaryType = 'arraybuffer'
  bufferedAmount = 0
  readyState: number = WebSocket.CONNECTING
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: ((event: { code: number; reason: string }) => void) | null = null
  private readonly openedAt = Date.now()
  private timer: ReturnType<typeof setTimeout>
  private turn = 0
  private words: Word[] = []

  constructor() {
    this.timer = setTimeout(() => {
      this.readyState = WebSocket.OPEN
      this.emit({ type: 'Begin' })
      this.timer = setTimeout(() => this.speak(), 700)
    }, 500)
  }

  private emit(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) })
  }

  private speak() {
    const words = SCRIPT[next % SCRIPT.length][0].split(' ')
    const text = words[this.words.length]
    const end = Date.now() - this.openedAt
    this.words.push({ text, start: Math.max(0, end - 200), end })
    const ended = this.words.length === words.length
    this.report(ended)
    if (ended) next++
    this.timer = setTimeout(() => this.speak(), ended ? 1100 : 130 + text.length * 18)
  }

  private report(ended: boolean) {
    this.emit({ type: 'Turn', turn_order: this.turn, end_of_turn: ended, transcript: this.words.map((w) => w.text).join(' '), words: this.words })
    if (!ended) return
    this.turn++
    this.words = []
  }

  send(data: unknown) {
    // 只响应结束指令。音频和提前断句的请求都不用处理。
    if (typeof data !== 'string' || !data.includes('Terminate')) return
    clearTimeout(this.timer)
    if (this.words.length) this.report(true)
    this.emit({ type: 'Termination' })
  }

  close() {
    clearTimeout(this.timer)
    this.readyState = WebSocket.CLOSED
  }
}
