import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from '@/lib/api'
import type { Lecture } from '@/lib/types'
import { LiveController } from './controller'
import * as microphone from './microphone'

const live: Lecture = { id: 42, courseId: 7, title: 'Test', startedAt: '2026-12-30T08:00:00Z', endedAt: null, archived: false }
const ended = { ...live, endedAt: '2026-12-30T09:00:00Z' }

function setup() {
  const mic = { sampleRate: 16000, close: vi.fn() }
  const open = vi.spyOn(microphone, 'openMicrophone').mockResolvedValue(mic)
  const dispatch = vi.fn()
  const changed = vi.fn()
  const controller = new LiveController(live, 'student', () => [], dispatch, changed)
  return { mic, open, controller, dispatch, changed }
}

describe('LiveController checks the lecture before acquiring audio and tokens', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    vi.spyOn(api, 'sttToken').mockRejectedValue(new ApiError(502, ''))
    vi.spyOn(api, 'lectureStatus').mockResolvedValue(live)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('已结束的课次不打开麦克风，旧快照无法使它重新开始', async () => {
    const { open, controller, changed } = setup()
    vi.mocked(api.lectureStatus).mockResolvedValueOnce(ended)
    await controller.start()
    controller.synchronize(live)
    await controller.start()
    expect(changed).toHaveBeenCalledExactlyOnceWith(ended)
    expect(open).not.toHaveBeenCalled()
    expect(api.sttToken).not.toHaveBeenCalled()
  })

  it('在等待授权期间删除，迟到的麦克风流立即关闭', async () => {
    const { mic, open, controller, changed } = setup()
    let permit!: (stream: microphone.Microphone) => void
    open.mockReturnValueOnce(new Promise((resolve) => { permit = resolve }))
    const starting = controller.start()
    await vi.advanceTimersByTimeAsync(1)
    controller.synchronize(null)
    permit(mic)
    await starting
    expect(changed).toHaveBeenLastCalledWith(null)
    expect(mic.close).toHaveBeenCalledOnce()
    expect(api.sttToken).not.toHaveBeenCalled()
  })

  it('退避后重新核对，已删除的课次不再申请令牌', async () => {
    const { mic, controller, changed } = setup()
    await controller.start()
    await vi.advanceTimersByTimeAsync(1)
    expect(api.sttToken).toHaveBeenCalledWith(42)
    vi.mocked(api.lectureStatus).mockRejectedValueOnce(new ApiError(404, ''))
    await vi.advanceTimersByTimeAsync(120000)
    expect(changed).toHaveBeenLastCalledWith(null)
    expect(api.sttToken).toHaveBeenCalledOnce()
    expect(mic.close).toHaveBeenCalledOnce()
  })

  it('登录失效不会误判为删除，也不打开麦克风', async () => {
    const { open, controller, dispatch, changed } = setup()
    vi.mocked(api.lectureStatus).mockRejectedValueOnce(new ApiError(401, ''))
    await controller.start()
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'blocked', reason: 'auth' })
    expect(changed).not.toHaveBeenCalled()
    expect(open).not.toHaveBeenCalled()
    expect(api.sttToken).not.toHaveBeenCalled()
  })
})
