import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SttSession, sttUrl } from './stt-session'

class FakeSocket {
  static OPEN = 1
  static last: FakeSocket
  readyState = 1
  bufferedAmount = 0
  sent: unknown[] = []
  onmessage?: (event: { data: string }) => void
  onclose?: (event: { code: number; reason: string }) => void
  constructor() { FakeSocket.last = this }
  send(data: unknown) { this.sent.push(data) }
  close() { this.readyState = 3 }
  emit(message: object) { this.onmessage?.({ data: JSON.stringify(message) }) }
}

const RATE = 16000
const T0 = 1_000_000
let now = T0
const chunk = () => new ArrayBuffer(RATE / 10 * 2) // 100 毫秒
const word = (text: string, start: number, end = start + 100) => ({ text, start, end })

function setup() {
  const events = { onOpen: vi.fn(), onPartial: vi.fn(), onFinal: vi.fn(), onDrop: vi.fn() }
  const session = new SttSession('ws://x', RATE, events, () => now)
  const socket = FakeSocket.last
  const speak = (ms: number) => { for (let i = 0; i < ms / 100; i++) { now += 100; session.send(chunk()) } }
  return { events, session, socket, speak }
}

describe('SttSession', () => {
  beforeEach(() => { now = T0; vi.useFakeTimers(); vi.stubGlobal('WebSocket', FakeSocket) })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('连接建立前不发送音频，时间从第一段音频算起', () => {
    const { events, socket, speak } = setup()
    speak(500)
    expect(socket.sent).toHaveLength(0)
    socket.emit({ type: 'Begin' })
    speak(2000)
    socket.emit({ type: 'Turn', turn_order: 0, end_of_turn: true, transcript: 'Hello everyone today.', words: [word('Hello', 300), word('everyone', 500), word('today.', 900)] })
    expect(events.onFinal).toHaveBeenCalledWith([{ text: 'Hello everyone today.', startedAt: T0 + 500 + 300 }])
  })

  it('音频中断后按新的时间换算', () => {
    const { events, socket, speak } = setup()
    socket.emit({ type: 'Begin' })
    speak(1000)
    now += 60000
    speak(1000)
    socket.emit({ type: 'Turn', turn_order: 0, end_of_turn: true, transcript: 'Welcome back again.', words: [word('Welcome', 1200), word('back', 1400), word('again.', 1600)] })
    expect(events.onFinal.mock.calls[0][0][0].startedAt).toBe(T0 + 1000 + 60000 + 200)
  })

  it('意外断开时保留半句，同一段不重复定稿', () => {
    const { events, socket } = setup()
    socket.emit({ type: 'Begin' })
    const final = { type: 'Turn', turn_order: 0, end_of_turn: true, transcript: 'First sentence is done.', words: [] }
    socket.emit(final)
    socket.emit(final)
    socket.emit({ type: 'Turn', turn_order: 1, end_of_turn: false, transcript: 'and then we', words: [] })
    socket.onclose?.({ code: 1006, reason: '' })
    expect(events.onFinal.mock.calls.map((c) => c[0][0].text)).toEqual(['First sentence is done.', 'and then we'])
    expect(events.onDrop).toHaveBeenCalledTimes(1)
  })

  it('正常关闭时等最后一句，不算断线', async () => {
    const { events, session, socket } = setup()
    socket.emit({ type: 'Begin' })
    socket.emit({ type: 'Turn', turn_order: 0, end_of_turn: false, transcript: 'last words', words: [] })
    const closed = session.close()
    expect(socket.sent).toEqual(['{"type":"Terminate"}'])
    socket.emit({ type: 'Turn', turn_order: 0, end_of_turn: true, transcript: 'Last words here.', words: [] })
    socket.emit({ type: 'Termination' })
    await closed
    expect(events.onFinal.mock.calls.map((c) => c[0][0].text)).toEqual(['Last words here.'])
    expect(events.onDrop).not.toHaveBeenCalled()
  })

  it('一段讲太久时只切一次', () => {
    const { socket } = setup()
    socket.emit({ type: 'Begin' })
    const long = (end: number, transcript: string) => socket.emit({ type: 'Turn', turn_order: 0, end_of_turn: false, transcript, words: [word('a', 0), word('b', end)] })
    long(16000, 'still going')
    expect(socket.sent).toHaveLength(0)
    long(17000, 'still going.')
    long(26000, 'still going on')
    expect(socket.sent).toEqual(['{"type":"ForceEndpoint"}'])
  })

  it('网络积压或长时间连不上都按断线处理', () => {
    const stalled = setup()
    stalled.socket.emit({ type: 'Begin' })
    stalled.socket.bufferedAmount = RATE * 2 * 6
    stalled.speak(100)
    expect(stalled.events.onDrop).toHaveBeenCalledTimes(1)
    const silent = setup()
    vi.advanceTimersByTime(8000)
    expect(silent.events.onDrop).toHaveBeenCalledTimes(1)
  })

  it('术语写成 JSON 数组，最多 100 项', () => {
    const params = new URL(sttUrl('t', RATE, Array.from({ length: 120 }, (_, i) => `term ${i}`))).searchParams
    expect(JSON.parse(params.get('keyterms_prompt')!)).toHaveLength(100)
    expect(new URL(sttUrl('t', RATE, [])).searchParams.has('keyterms_prompt')).toBe(false)
    expect(params.get('sample_rate')).toBe('16000')
  })
})
