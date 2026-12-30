import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api'
import type { FinalSegment, SegmentDto } from '@/lib/types'
import { Outbox } from './outbox'

const item = (id: string): FinalSegment => ({ clientId: id, startedAt: '2026-09-16T15:00:00.000Z', textEn: id })
const row = (s: FinalSegment) => ({ clientId: s.clientId }) as SegmentDto
const stored = () => JSON.parse(localStorage.getItem('k') ?? '[]').map((s: FinalSegment) => s.clientId)

function setup(submit: (batch: FinalSegment[]) => Promise<SegmentDto[]>) {
  const events = { onSaved: vi.fn(), onRejected: vi.fn(), onChange: vi.fn() }
  return { events, box: new Outbox('k', submit, events) }
}

describe('Outbox', () => {
  beforeEach(() => { vi.useFakeTimers(); localStorage.clear() })
  afterEach(() => vi.useRealTimers())

  it('断网时留在本地并用同样的内容重发', async () => {
    const submit = vi.fn(async (batch: FinalSegment[]) => batch.map(row)).mockRejectedValueOnce(new ApiError(0, ''))
    const { box, events } = setup(submit)
    box.add([item('a')])
    await vi.advanceTimersByTimeAsync(0)
    expect(stored()).toEqual(['a'])
    expect(events.onChange).toHaveBeenLastCalledWith({ waiting: 1, problem: 'network' })
    await vi.advanceTimersByTimeAsync(1000)
    expect(submit.mock.calls[1]).toEqual(submit.mock.calls[0])
    expect(stored()).toEqual([])
    expect(events.onChange).toHaveBeenLastCalledWith({ waiting: 0, problem: null })
  })

  it('刷新页面后接着提交上次剩下的句子', async () => {
    localStorage.setItem('k', JSON.stringify([item('a')]))
    const submit = vi.fn(async (batch: FinalSegment[]) => batch.map(row))
    const { box } = setup(submit)
    expect(box.pending).toHaveLength(1)
    await box.flush()
    expect(submit).toHaveBeenCalledTimes(1)
    expect(stored()).toEqual([])
  })

  it('整批被拒时只丢有问题的那一句', async () => {
    const submit = vi.fn(async (batch: FinalSegment[]) => {
      if (batch.some((s) => s.clientId === 'bad')) throw new ApiError(409, '')
      return batch.map(row)
    })
    localStorage.setItem('k', JSON.stringify([item('a'), item('bad'), item('c')]))
    const { box, events } = setup(submit)
    await box.flush()
    expect(events.onRejected.mock.calls).toEqual([['bad']])
    expect(events.onSaved.mock.calls.flat(2).map((r) => r.clientId)).toEqual(['a', 'c'])
    expect(stored()).toEqual([])
  })

  it('遵守 Retry-After，登录失效时单独说明', async () => {
    const submit = vi.fn(async (batch: FinalSegment[]) => batch.map(row))
      .mockRejectedValueOnce(new ApiError(429, '', 20000))
      .mockRejectedValueOnce(new ApiError(401, ''))
    const { box, events } = setup(submit)
    box.add([item('a')])
    await vi.advanceTimersByTimeAsync(19000)
    expect(submit).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(submit).toHaveBeenCalledTimes(2)
    expect(events.onChange).toHaveBeenLastCalledWith({ waiting: 1, problem: 'auth' })
  })

  it('两个队列共用存储时互不覆盖', async () => {
    let release = () => {}
    const slow = setup((batch) => new Promise((resolve) => { release = () => resolve(batch.map(row)) }))
    slow.box.add([item('a')])
    const later = setup(() => new Promise(() => {}))
    later.box.add([item('b')])
    release()
    await vi.advanceTimersByTimeAsync(0)
    expect(stored()).toEqual(['b'])
  })
})
