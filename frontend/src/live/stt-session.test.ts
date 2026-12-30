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
    expect(events.onFinal).toHaveBeenCalledWith([{ text: 'Hello everyone today.', startedAt: T0 + 500 + 300, endedAt: T0 + 1500 }])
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
    expect(events.onFinal.mock.calls[1][0][0].boundary).toBe('CONTINUE')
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

  it('没有标点时等到收够静音帧，断句提示不跳过服务器判断', () => {
    const { socket, events, speak } = setup()
    socket.emit({ type: 'Begin' })
    speak(300)
    socket.emit({ type: 'Turn', turn_order: 1, end_of_turn: true, transcript: 'We stop here',
      words: [word('We', 0), word('stop', 100), word('here', 200)] })
    expect(events.onPartial).toHaveBeenCalledOnce()
    speak(400)
    expect(events.onFinal).not.toHaveBeenCalled()
    speak(100)
    expect(events.onFinal).toHaveBeenCalledWith([
      { text: 'We stop here', startedAt: T0, endedAt: T0 + 300, boundary: 'PAUSE' },
    ])
    vi.advanceTimersByTime(600)
    expect(events.onFinal).toHaveBeenCalledOnce()
  })

  it('下一段很快开口时先提交未说完标记，再显示新半句', () => {
    const { socket, events, speak } = setup()
    socket.emit({ type: 'Begin' })
    speak(200)
    socket.emit({ type: 'Turn', turn_order: 0, end_of_turn: true, transcript: 'We need',
      words: [word('We', 0), word('need', 100)] })
    socket.emit({ type: 'Turn', turn_order: 1, end_of_turn: false, transcript: 'to', words: [word('to', 400)] })
    expect(events.onFinal.mock.calls[0][0][0].boundary).toBe('CONTINUE')
    expect(events.onPartial.mock.calls.at(-1)![0].text).toBe('to')
    vi.advanceTimersByTime(600)
    expect(events.onFinal).toHaveBeenCalledOnce()
  })

  it('音频停止或断线时不把时间流逝当成静音', () => {
    const { socket, events, speak } = setup()
    socket.emit({ type: 'Begin' })
    speak(200)
    socket.emit({ type: 'Turn', turn_order: 0, end_of_turn: true, transcript: 'We can',
      words: [word('We', 0), word('can', 100)] })
    vi.advanceTimersByTime(550)
    expect(events.onFinal.mock.calls[0][0][0].boundary).toBe('CONTINUE')
    socket.onclose?.({ code: 1006, reason: '' })
    expect(events.onFinal).toHaveBeenCalledOnce()
  })

  it('有声音的音频帧不会误判成停顿', () => {
    const { socket, session, events, speak } = setup()
    socket.emit({ type: 'Begin' })
    speak(200)
    socket.emit({ type: 'Turn', turn_order: 0, end_of_turn: true, transcript: 'We need',
      words: [word('We', 0), word('need', 100)] })
    const audio = new Int16Array(RATE / 10).fill(4000)
    now += 100
    session.send(audio.buffer)
    expect(events.onFinal.mock.calls[0][0][0].boundary).toBe('CONTINUE')
  })

  it('超过 25 秒未说完时即使服务追加句号也继续听', () => {
    const { socket, events } = setup()
    socket.emit({ type: 'Begin' })
    const turn = { type: 'Turn', turn_order: 2, words: [word('We', 0), word('use', 26000)] }
    socket.emit({ ...turn, end_of_turn: false, transcript: 'We use' })
    socket.emit({ ...turn, end_of_turn: true, transcript: 'We use.' })
    expect(events.onFinal.mock.calls[0][0][0].boundary).toBe('CONTINUE')
  })

  it('在短暂停顿处主动请求定稿，不直接提交还在变化的文字', () => {
    const { socket, session, events, speak } = setup()
    socket.emit({ type: 'Begin' })
    for (let i = 0; i < 12; i++) {
      now += 100
      session.send(new Int16Array(RATE / 10).fill(4500).buffer)
    }
    const turn = { type: 'Turn', turn_order: 3, words: [word('We', 0), word('visit', 200), word('it', 1050)] }
    socket.emit({ ...turn, end_of_turn: false, transcript: 'We visit it' })
    const requests = () => socket.sent.filter((x) => typeof x === 'string')
    speak(200)
    expect(requests()).toEqual([])
    speak(500)
    expect(requests()).toEqual(['{"type":"ForceEndpoint"}'])
    expect(events.onFinal).not.toHaveBeenCalled()
    socket.emit({ ...turn, end_of_turn: true, transcript: 'We visit it.' })
    expect(events.onFinal.mock.calls[0][0][0].text).toBe('We visit it.')
    expect(events.onFinal.mock.calls[0][0][0].boundary).toBeUndefined()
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
