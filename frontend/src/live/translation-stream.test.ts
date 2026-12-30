import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from '@/lib/api'
import type { LectureDetail, SegmentDto } from '@/lib/types'
import { watchTranslations } from './translation-stream'

class Feed extends EventTarget {
  static instances: Feed[] = []
  closed = false
  onerror?: () => void
  constructor(readonly url: string) {
    super()
    Feed.instances.push(this)
  }
  close() { this.closed = true }
  send(type: string, value: unknown) {
    this.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(value) }))
  }
}
const row = { clientId: 'a', revision: 2, textZh: '已收到' } as SegmentDto
const detail = { segments: [row] } as LectureDetail

describe('watchTranslations', () => {
  beforeEach(() => {
    Feed.instances = []
    vi.useFakeTimers()
    vi.stubGlobal('EventSource', Feed)
    vi.spyOn(api, 'lecture').mockResolvedValue(detail)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('课次结束事件先于快照到达时不被旧状态覆盖，删除后关闭连接', async () => {
    const changed = vi.fn()
    const receive = vi.fn()
    const stop = watchTranslations(42, receive, vi.fn(), changed)
    const stream = Feed.instances[0]
    stream.send('ready', 42)
    const ended = { id: 42, endedAt: '2026-12-01T16:00:00Z' }
    stream.send('lecture', ended)
    await vi.advanceTimersByTimeAsync(0)
    expect(changed).toHaveBeenCalledExactlyOnceWith(ended)
    expect(receive).toHaveBeenCalledWith([row])
    stream.send('deleted', 42)
    stream.send('segments', [row])
    stream.onerror?.()
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(60000)
    expect(changed).toHaveBeenLastCalledWith(null)
    expect(stream.closed).toBe(true)
    expect(Feed.instances).toHaveLength(1)
    expect(receive).toHaveBeenCalledOnce()
    stop()
  })

  it('恢复网络后订阅直接失败，复核 404 后不再重连', async () => {
    const changed = vi.fn()
    vi.spyOn(api, 'lectureStatus').mockRejectedValue(new ApiError(404, ''))
    const stop = watchTranslations(42, vi.fn(), vi.fn(), changed)
    window.dispatchEvent(new Event('offline'))
    window.dispatchEvent(new Event('online'))
    Feed.instances[1].onerror?.()
    await vi.advanceTimersByTimeAsync(60000)
    expect(changed).toHaveBeenCalledExactlyOnceWith(null)
    expect(api.lectureStatus).toHaveBeenCalledOnce()
    expect(Feed.instances).toHaveLength(2)
    stop()
  })

  it('新快照同步课次状态，401 提醒重新登录且不把课次判为删除', async () => {
    const changed = vi.fn()
    const expired = vi.fn()
    const lecture = { id: 42, endedAt: '2026-12-01T16:00:00Z' }
    vi.mocked(api.lecture).mockRejectedValueOnce(new ApiError(401, '')).mockResolvedValueOnce({ ...detail, lecture } as LectureDetail)
    const stop = watchTranslations(42, vi.fn(), vi.fn(), changed, expired)
    Feed.instances[0].send('ready', 42)
    await vi.advanceTimersByTimeAsync(1000)
    expect(expired).toHaveBeenCalledOnce()
    expect(changed).not.toHaveBeenCalled()
    Feed.instances[1].send('ready', 42)
    await vi.advanceTimersByTimeAsync(0)
    expect(changed).toHaveBeenCalledExactlyOnceWith(lecture)
    stop()
  })

  it('只在订阅就绪后同步一次，之后直接推送，卸载时关闭', async () => {
    const receive = vi.fn()
    const stop = watchTranslations(42, receive, vi.fn())
    const stream = Feed.instances[0]
    expect(stream.url).toBe('/api/lectures/42/events')
    stream.send('ready', 42)
    await vi.advanceTimersByTimeAsync(60000)
    expect(api.lecture).toHaveBeenCalledTimes(1)
    stream.send('segments', [{ ...row, revision: 3 }])
    expect(receive).toHaveBeenCalledTimes(2)
    stop()
    expect(stream.closed).toBe(true)
    stream.send('segments', [row])
    window.dispatchEvent(new Event('online'))
    expect(receive).toHaveBeenCalledTimes(2)
    expect(Feed.instances).toHaveLength(1)
  })

  it('断线退避，同步缺失的字幕，忽略已关闭连接的请求结果', async () => {
    let resolve!: (value: LectureDetail) => void
    vi.mocked(api.lecture).mockImplementationOnce(() => new Promise((done) => { resolve = done }))
    const receive = vi.fn()
    const status = vi.fn()
    const stop = watchTranslations(42, receive, status)
    const first = Feed.instances[0]
    first.send('ready', 42)
    first.onerror?.()
    first.onerror?.()
    expect(first.closed).toBe(true)
    expect(status).toHaveBeenLastCalledWith(true)
    await vi.advanceTimersByTimeAsync(999)
    expect(Feed.instances).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    Feed.instances[1].send('ready', 42)
    resolve({ ...detail, segments: [] })
    await vi.advanceTimersByTimeAsync(5)
    expect(receive).toHaveBeenCalledExactlyOnceWith([row])
    expect(status).toHaveBeenLastCalledWith(false)
    stop()
  })

  it('浏览器恢复网络后直接连接并取消旧定时器', async () => {
    const stop = watchTranslations(42, vi.fn(), vi.fn())
    window.dispatchEvent(new Event('offline'))
    expect(Feed.instances[0].closed).toBe(true)
    await vi.advanceTimersByTimeAsync(120000)
    expect(Feed.instances).toHaveLength(1)
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(2000)
    expect(Feed.instances).toHaveLength(2)
    Feed.instances[1].onerror?.()
    stop()
    await vi.advanceTimersByTimeAsync(60000)
    expect(Feed.instances).toHaveLength(2)
  })

  it('离线打开页面及重试期间断网都等待网络恢复，避免循环请求', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const status = vi.fn()
    const stop = watchTranslations(42, vi.fn(), status)
    expect(status).toHaveBeenLastCalledWith(true)
    await vi.advanceTimersByTimeAsync(120000)
    expect(Feed.instances).toHaveLength(0)
    window.dispatchEvent(new Event('online'))
    Feed.instances[0].onerror?.()
    window.dispatchEvent(new Event('offline'))
    await vi.advanceTimersByTimeAsync(60000)
    expect(Feed.instances).toHaveLength(1)
    window.dispatchEvent(new Event('online'))
    Feed.instances[1].send('ready', 42)
    await vi.advanceTimersByTimeAsync(1000)
    expect(Feed.instances).toHaveLength(2)
    expect(api.lecture).toHaveBeenCalledOnce()
    expect(status).toHaveBeenLastCalledWith(false)
    stop()
  })
})
