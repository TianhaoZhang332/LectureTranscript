import type { Account, Course, CourseInput, ExportFormat, FinalSegment, Lecture, LectureDetail, LecturePage, SegmentDto, Semester, SemesterInput, Term } from './types'

/** status 为 0 表示请求没有到达服务器。 */
export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly retryAfterMs = 0) {
    super(message)
  }
}

export const isUnauthorized = (error: unknown) => error instanceof ApiError && error.status === 401

// 后端拒绝早于开课或比服务器快 60 秒以上的字幕时间，所以电脑时钟不准时按服务器时间校正。
let clockOffset = 0
export const serverNow = () => Date.now() + clockOffset

function syncClock(response: Response, sentAt: number) {
  const date = Date.parse(response.headers.get('Date') ?? '')
  if (Number.isNaN(date)) return
  // Date 只精确到秒，取中点。两秒以内的差异当作误差忽略。
  const offset = date + 500 - (sentAt + Date.now()) / 2
  clockOffset = Math.abs(offset) > 2000 ? offset : 0
}

const csrfToken = () => document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/)?.[1]
const refreshCsrf = () => fetch('/api/auth/csrf')

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = {}
  let payload: BodyInit | undefined
  if (body instanceof URLSearchParams) payload = body
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  if (method !== 'GET') {
    if (!csrfToken()) await refreshCsrf()
    headers['X-XSRF-TOKEN'] = decodeURIComponent(csrfToken() ?? '')
  }
  return fetch('/api' + path, { method, headers, body: payload })
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  const sentAt = Date.now()
  try {
    response = await send(method, path, body)
    if (response.status === 403 && method !== 'GET') {
      // CSRF Cookie 可能已随登录状态更换，刷新后重试一次。
      await refreshCsrf()
      response = await send(method, path, body)
    }
  } catch {
    throw new ApiError(0, '连不上服务器')
  }
  syncClock(response, sentAt)
  const text = await response.text()
  if (!response.ok) {
    let detail = ''
    try {
      detail = JSON.parse(text).detail ?? ''
    } catch {
      // 401、429 等响应没有正文。
    }
    throw new ApiError(response.status, detail, Number(response.headers.get('Retry-After') ?? 0) * 1000)
  }
  return (text ? JSON.parse(text) : undefined) as T
}

async function download(path: string) {
  const response = await fetch('/api' + path).catch(() => { throw new ApiError(0, '连不上服务器') })
  if (!response.ok) throw new ApiError(response.status, '')
  return response.blob()
}

export const api = {
  me: () => request<Account>('GET', '/auth/me'),
  login: (username: string, password: string) =>
    request<void>('POST', '/auth/login', new URLSearchParams({ username, password })),
  logout: () => request<void>('POST', '/auth/logout'),

  semesters: () => request<Semester[]>('GET', '/semesters'),
  createSemester: (input: SemesterInput) => request<Semester>('POST', '/semesters', input),
  updateSemester: (id: number, change: Partial<SemesterInput & { active: true }>) => request<Semester>('PATCH', `/semesters/${id}`, change),
  /** 学期里的课程、课次和字幕一起删除。 */
  deleteSemester: (id: number) => request<void>('DELETE', `/semesters/${id}`),

  courses: () => request<Course[]>('GET', '/courses'),
  createCourse: (input: CourseInput) => request<Course>('POST', '/courses', input),
  updateCourse: (id: number, change: Partial<CourseInput & { archived: boolean }>) => request<Course>('PATCH', `/courses/${id}`, change),
  deleteCourse: (id: number) => request<void>('DELETE', `/courses/${id}`),
  lectures: (courseId: number) => request<Lecture[]>('GET', `/courses/${courseId}/lectures`),
  ongoing: () => request<LecturePage>('GET', '/lectures?status=ongoing'),
  archived: (beforeId?: number) => request<LecturePage>('GET', '/lectures?status=archived' + (beforeId ? '&beforeId=' + beforeId : '')),
  terms: (courseId: number) => request<Term[]>('GET', `/courses/${courseId}/terms`),

  startLecture: (courseId: number, title: string, requestId: string) =>
    request<Lecture>('POST', `/courses/${courseId}/lectures`, { title, requestId }),
  lecture: (id: number) => request<LectureDetail>('GET', `/lectures/${id}`),
  lectureStatus: (id: number) => request<Lecture>('GET', `/lectures/${id}/status`),
  updateLecture: (id: number, change: { title?: string; archived?: boolean }) => request<Lecture>('PATCH', `/lectures/${id}`, change),
  deleteLecture: (id: number) => request<void>('DELETE', `/lectures/${id}`),
  endLecture: (id: number) => request<Lecture>('POST', `/lectures/${id}/end`),
  exportLecture: (id: number, format: ExportFormat) => download(`/lectures/${id}/export?format=${format}`),
  exportCourse: (id: number) => download(`/courses/${id}/export?format=txt`),

  submitSegments: (lectureId: number, segments: FinalSegment[]) =>
    request<SegmentDto[]>('POST', `/lectures/${lectureId}/segments`, { segments }),
  sttToken: (lectureId: number) => request<{ token: string }>('POST', `/stt/token?lectureId=${lectureId}`),
}
