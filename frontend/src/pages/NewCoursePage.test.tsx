import { QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api, ApiError } from '@/lib/api'
import { queryClient, semestersQuery } from '@/lib/queries'
import type { Semester } from '@/lib/types'
import { NewCoursePage } from './NewCoursePage'

const first: Semester = { id: 1, name: 'Winter', startDate: '2026-12-01', active: true }
const second: Semester = { ...first, id: 2, name: 'Spring', active: false }
let root: Root
const original = queryClient.getDefaultOptions()

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  queryClient.setDefaultOptions({ queries: { staleTime: Infinity, retry: false } })
  queryClient.setQueryData(['courses'], [])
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

async function mount(semesters: Semester[]) {
  queryClient.setQueryData(['semesters'], semesters)
  await act(() => root.render(
    <MemoryRouter initialEntries={['/courses/new']}>
      <QueryClientProvider client={queryClient}><NewCoursePage /></QueryClientProvider>
    </MemoryRouter>,
  ))
}

const field = (id: string) => document.querySelector<HTMLInputElement>('#' + id)!
async function fill(id: string, value: string) {
  const input = field(id)
  await act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function submit() {
  await act(() => document.querySelector<HTMLButtonElement>('button[type="submit"]')!.click())
}
async function settle() {
  // React Query notifies observers on the next task.
  await act(async () => { await new Promise((done) => setTimeout(done, 0)) })
}
async function draft() {
  await fill('code', 'CS 410')
  await submit()
  await fill('name', 'Data Structures')
  await submit()
}

it.each(['sidebar', 'another tab'])('学期被删除后重新选择，保留草稿 · %s', async (source) => {
  vi.spyOn(semestersQuery, 'queryFn').mockResolvedValue([second])
  const create = vi.spyOn(api, 'createCourse').mockRejectedValue(new ApiError(404, ''))
  await mount([first, second])
  await draft()
  if (source === 'sidebar') {
    await act(() => { queryClient.setQueryData(['semesters'], [second]) })
    expect(create).not.toHaveBeenCalled()
  } else {
    await submit()
    expect(create).toHaveBeenCalledOnce()
  }
  await settle()
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('原来的学期已不存在')
  expect(document.body.textContent).not.toContain(first.name)
  const pick = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === second.name)!
  await act(() => pick.click())
  await submit()
  expect(field('code').value).toBe('CS 410')
  await submit()
  expect(field('name').value).toBe('Data Structures')
})

it('先创建学期再建课失败，重试复用已建学期', async () => {
  const semester = vi.spyOn(api, 'createSemester').mockResolvedValue(first)
  const create = vi.spyOn(api, 'createCourse').mockRejectedValue(new ApiError(503, ''))
  await mount([])
  await fill('startDate', first.startDate)
  await fill('semesterName', first.name)
  await submit()
  await draft()
  await submit()
  await settle()
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('没有建成')
  expect(document.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false)
  await submit()
  await settle()
  expect(semester).toHaveBeenCalledOnce()
  expect(create).toHaveBeenCalledTimes(2)
  expect(create.mock.calls.map(([course]) => course.semesterId)).toEqual([first.id, first.id])
})

it('建课返回 404 后列表刷新也失败，重试仍保留草稿并排除已删除的学期', async () => {
  const refresh = vi.spyOn(semestersQuery, 'queryFn').mockRejectedValueOnce(new ApiError(503, '')).mockResolvedValue([second])
  vi.spyOn(api, 'createCourse').mockRejectedValue(new ApiError(404, ''))
  await mount([first, second])
  await draft()
  await submit()
  await settle()
  expect(refresh).toHaveBeenCalledOnce()
  expect(document.body.textContent).toContain('原来的学期已不存在')
  expect(document.body.textContent).not.toContain(first.name)
  const button = (text: string) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent === text)!
  await act(() => button('重试').click())
  await settle()
  expect(refresh).toHaveBeenCalledTimes(2)
  await act(() => button(second.name).click())
  await submit()
  expect(field('code').value).toBe('CS 410')
  await submit()
  expect(field('name').value).toBe('Data Structures')
})
