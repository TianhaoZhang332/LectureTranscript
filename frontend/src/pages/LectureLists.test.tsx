import { QueryClientProvider } from '@tanstack/react-query'
import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api, ApiError } from '@/lib/api'
import { queryClient } from '@/lib/queries'
import type { Lecture } from '@/lib/types'
import { ArchivePage } from './ArchivePage'
import { HomePage } from './HomePage'

const startedAt = '2026-12-30T08:00:00Z'
const lecture: Lecture = { id: 1, courseId: 1, title: 'Lesson', startedAt, endedAt: null, archived: false }
const course = { id: 1, name: 'Algebra', code: 'MATH', semesterId: 5, meetings: [], archived: false }
const original = queryClient.getDefaultOptions()
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  queryClient.setDefaultOptions({ queries: { staleTime: Infinity, retry: false } })
  queryClient.setQueryData(['semesters'], [{ id: 5, name: 'Winter', startDate: '2026-12-01', active: true }])
  queryClient.setQueryData(['courses'], Array.from({ length: 100 }, (_, i) => ({ ...course, id: i + 1 })))
  vi.spyOn(api, 'lectures').mockRejectedValue(new Error('Unexpected per-course lookup'))
  document.body.innerHTML = '<div id="root"></div>'
  root = createRoot(document.getElementById('root')!)
})

afterEach(async () => {
  await act(() => root.unmount())
  queryClient.clear()
  queryClient.setDefaultOptions(original)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function render(element: ReactElement) {
  await act(() => root.render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>{element}</QueryClientProvider>
    </MemoryRouter>,
  ))
}

async function visible(text: string) {
  await vi.waitFor(async () => {
    await act(async () => { await new Promise((done) => setTimeout(done, 0)) })
    expect(document.body.textContent).toContain(text)
  })
}

async function click(label: string) {
  const button = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === label)
  await act(() => button!.click())
}

it('首页使用一次进行中摘要，失败可重试，多节时转到课程页', async () => {
  const summary = vi.spyOn(api, 'ongoing').mockRejectedValueOnce(new ApiError(503, ''))
    .mockResolvedValueOnce({ items: [lecture, { ...lecture, id: 2 }], hasMore: false })
  await render(<HomePage />)
  await visible('上课状态没有加载出来')
  expect(summary).toHaveBeenCalledOnce()
  expect(document.body.textContent).not.toContain('去上课')
  await click('重试')
  await visible('选择课次')
  expect(document.querySelector('a[href="/courses/1"]')?.textContent).toBe('选择课次')
  expect(api.lectures).not.toHaveBeenCalled()
})

it('归档加载失败不显示空列表，后续页失败保留旧页并用同一游标重试', async () => {
  const archived = { ...lecture, archived: true, endedAt: startedAt }
  const summary = vi.spyOn(api, 'archived')
    .mockRejectedValueOnce(new ApiError(503, ''))
    .mockResolvedValueOnce({ items: [{ ...archived, id: 3, title: 'Newer' }], hasMore: true })
    .mockRejectedValueOnce(new ApiError(503, ''))
    .mockResolvedValueOnce({ items: [archived], hasMore: false })
  await render(<ArchivePage />)
  await visible('重试')
  expect(document.body.textContent).not.toContain('没有归档的内容')
  await click('重试')
  await visible('加载更多')
  await click('加载更多')
  await visible('重试')
  expect(document.body.textContent).toContain('Newer')
  await click('重试')
  await visible('Lesson')
  expect(document.querySelectorAll('a[href^="/lectures/"]')).toHaveLength(2)
  expect(document.body.textContent).not.toContain('加载更多')
  expect(summary.mock.calls.map(([id]) => id)).toEqual([undefined, undefined, 3, 3])
  expect(api.lectures).not.toHaveBeenCalled()
})
