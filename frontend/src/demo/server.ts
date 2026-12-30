import { formatOffset } from '@/lib/format'
import { defaultTitle, semesterName } from '@/lib/schedule'
import type { Course, FinalSegment, Lecture, SegmentDto, Semester, Term } from '@/lib/types'
import { SCRIPT, TRANSLATIONS } from './script'

/** 演示用的后端，数据按用户名存在 localStorage。demo 自带示例数据，其他用户名从空白开始。 */

interface Db {
  nextId: number
  semesters: Semester[]
  courses: Course[]
  lectures: Lecture[]
  starts?: Record<string, number>
  segments: Record<number, SegmentDto[]>
}

const SESSION = 'lecturelive-demo:session'
const keyOf = (user: string) => `lecturelive-demo:db:${user}`
const TERMS: Term[] = [
  { textEn: 'greedy', textZh: '贪心' },
  { textEn: 'exchange argument', textZh: '交换论证' },
  { textEn: 'optimal solution', textZh: '最优解' },
]

const load = (user: string): Db => keepOneActive(JSON.parse(localStorage.getItem(keyOf(user)) ?? 'null') ?? (user === 'demo' ? seed() : empty()))
const save = (user: string, db: Db) => localStorage.setItem(keyOf(user), JSON.stringify(db))
const empty = (): Db => ({ nextId: 1, semesters: [], courses: [], lectures: [], segments: {} })

/** 只留一个当前学期。没有时取开学最晚的。 */
function keepOneActive(db: Db, chosen = db.semesters.find((s) => s.active) ?? [...db.semesters].sort((a, b) => b.startDate.localeCompare(a.startDate))[0]) {
  for (const s of db.semesters) s.active = s === chosen
  return db
}

const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

/** 学期从两周前的周一开始，之前的每节课都有几句字幕，上学期有两门课，其中一门已归档。 */
function seed(): Db {
  const db = empty()
  const today = new Date()
  const start = addDays(today, -((today.getDay() || 7) - 1) - 14)
  const lastStart = addDays(start, -140)
  const add = <T,>(list: (T & { id: number })[], item: T) => {
    const row = { ...item, id: db.nextId++ }
    list.push(row)
    return row
  }
  const last = add<Omit<Semester, 'id'>>(db.semesters, { name: semesterName(isoDate(lastStart)), startDate: isoDate(lastStart), active: false })
  const now = add<Omit<Semester, 'id'>>(db.semesters, { name: semesterName(isoDate(start)), startDate: isoDate(start), active: true })
  if (now.name === last.name) last.name += '（上）'
  const at = (days: number[], from: string, to: string) => days.map((day) => ({ day, start: from, end: to }))
  const courses: Omit<Course, 'id'>[] = [
    { semesterId: last.id, code: 'COMP SCI 400', name: 'Programming III', meetings: at([2, 4], '11:00', '12:15'), archived: true },
    { semesterId: last.id, code: 'MATH 234', name: 'Calculus III', meetings: at([1, 3], '14:25', '15:40'), archived: false },
    { semesterId: now.id, code: 'MATH 340', name: 'Linear Algebra', meetings: at([2, 4], '13:00', '14:15'), archived: false },
    { semesterId: now.id, code: 'COMP SCI 577', name: 'Introduction to Algorithms', meetings: at([1, 3, 5], '09:30', '10:20'), archived: false },
  ]
  for (const input of courses) {
    const course = add<Omit<Course, 'id'>>(db.courses, input)
    const semester = db.semesters.find((s) => s.id === course.semesterId)!
    const [y, m, d] = semester.startDate.split('-').map(Number)
    for (let i = 0; i < 14; i++) {
      const date = addDays(new Date(y, m - 1, d), i)
      const meeting = course.meetings.find((x) => x.day === (date.getDay() || 7))
      if (!meeting) continue
      const clock = (time: string) => {
        const [h, min] = time.split(':').map(Number)
        return new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, min)
      }
      const from = clock(meeting.start)
      const lecture = add<Omit<Lecture, 'id'>>(db.lectures, {
        courseId: course.id, title: defaultTitle(semester.startDate, course.meetings, from, []),
        startedAt: from.toISOString(), endedAt: clock(meeting.end).toISOString(), archived: false,
      })
      db.segments[lecture.id] = SCRIPT.slice(0, 8).map(([en, zh], n) => segment(db, lecture, {
        clientId: crypto.randomUUID(), startedAt: new Date(from.getTime() + n * 7000 + 3000).toISOString(), textEn: en,
      }, zh))
    }
  }
  return db
}

function segment(db: Db, lecture: Lecture, item: FinalSegment, zh: string | null = null): SegmentDto {
  return {
    id: db.nextId++, clientId: item.clientId, startedAt: item.startedAt,
    offsetMs: Date.parse(item.startedAt) - Date.parse(lecture.startedAt),
    textEn: item.textEn, textZh: zh, translationStatus: zh ? 'COMPLETED' : TRANSLATIONS.has(item.textEn) ? 'PENDING' : 'INCOMPLETE',
    revision: zh ? 2 : 1, translationTargetId: null, endedAt: item.endedAt ?? null, sentenceEn: null,
  }
}

const streams = new Set<DemoEventSource>()

/** 顶替 EventSource，译文出来时推送给对应课次。 */
export class DemoEventSource extends EventTarget {
  onerror: (() => void) | null = null
  readonly lectureId: number
  private readonly user = localStorage.getItem(SESSION)
  private readonly changed = (event: StorageEvent) => {
    if (!this.user || event.key !== keyOf(this.user) || !event.newValue) return
    const db: Db = JSON.parse(event.newValue)
    const lecture = db.lectures.find((l) => l.id === this.lectureId)
    this.dispatchEvent(new MessageEvent(lecture ? 'lecture' : 'deleted', { data: JSON.stringify(lecture ?? this.lectureId) }))
  }
  constructor(url: string) {
    super()
    this.lectureId = Number(url.match(/lectures\/(\d+)/)?.[1])
    streams.add(this)
    window.addEventListener('storage', this.changed)
    setTimeout(() => streams.has(this) && this.dispatchEvent(new MessageEvent('ready')))
  }
  close() {
    window.removeEventListener('storage', this.changed)
    streams.delete(this)
  }
}

function translateLater(user: string, lectureId: number, clientIds: string[]) {
  setTimeout(() => {
    const db = load(user)
    const rows = (db.segments[lectureId] ?? []).filter((s) => clientIds.includes(s.clientId) && s.translationStatus === 'PENDING')
    for (const row of rows) Object.assign(row, { textZh: TRANSLATIONS.get(row.textEn)!, translationStatus: 'COMPLETED', revision: row.revision + 1 })
    if (!rows.length) return
    save(user, db)
    for (const stream of streams) {
      if (stream.lectureId === lectureId) stream.dispatchEvent(new MessageEvent('segments', { data: JSON.stringify(rows) }))
    }
  }, 450)
}

function exportText(lecture: Lecture, rows: SegmentDto[], format: string) {
  if (format === 'json') return JSON.stringify({ lecture, segments: rows }, null, 2)
  if (format === 'srt') {
    const stamp = (ms: number) => new Date(ms).toISOString().slice(11, 23).replace('.', ',')
    return rows.map((s, i) => {
      const end = Math.min(s.offsetMs + 5000, rows[i + 1]?.offsetMs ?? Infinity)
      return `${i + 1}\n${stamp(s.offsetMs)} --> ${stamp(end)}\n${s.textEn}${s.textZh ? '\n' + s.textZh : ''}\n`
    }).join('\n')
  }
  return `${lecture.title}\n\n` + rows.map((s) => `[${formatOffset(s.offsetMs)}] ${s.textEn}${s.textZh ? '\n' + s.textZh : ''}\n`).join('\n')
}

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** path 不含 /api 前缀。 */
export function handle(method: string, path: string, body: any): Response {
  const url = new URL(path, 'http://demo')
  const [resource, rawId, action] = url.pathname.slice(1).split('/')
  const id = Number(rawId)

  if (resource === 'auth') {
    if (rawId === 'csrf') {
      document.cookie = 'XSRF-TOKEN=demo; path=/'
      return json(204)
    }
    if (rawId === 'login') {
      localStorage.setItem(SESSION, body.username || 'demo')
      return json(200)
    }
    if (rawId === 'logout') {
      localStorage.removeItem(SESSION)
      return json(204)
    }
  }
  const user = localStorage.getItem(SESSION)
  if (!user) return json(401)
  if (resource === 'auth') return json(200, { username: user, admin: false })
  const db = load(user)
  if (resource === 'stt') {
    const target = url.searchParams.get('lectureId')
    if (target) {
      const lecture = db.lectures.find((l) => l.id === Number(target))
      if (!lecture) return json(404)
      if (lecture.endedAt) return json(400)
    }
    return json(200, { token: 'demo' })
  }
  const done = (status: number, result?: unknown) => {
    if (method !== 'GET') save(user, db)
    return json(status, result)
  }
  const newest = <T extends { id: number }>(rows: T[]) => [...rows].sort((a, b) => b.id - a.id)

  if (resource === 'semesters') {
    if (method === 'GET') return done(200, db.semesters)
    if (method === 'POST') {
      const semester = { ...body, id: db.nextId++ }
      db.semesters.push(semester)
      keepOneActive(db, semester)
      return done(201, semester)
    }
    const semester = db.semesters.find((s) => s.id === id)
    if (!semester) return json(404)
    if (method === 'DELETE') {
      const courses = new Set(db.courses.filter((c) => c.semesterId === id).map((c) => c.id))
      const lectures = db.lectures.filter((l) => courses.has(l.courseId))
      if (lectures.some((l) => !l.endedAt)) return json(409)
      db.semesters = db.semesters.filter((s) => s !== semester)
      db.courses = db.courses.filter((c) => !courses.has(c.id))
      db.lectures = db.lectures.filter((l) => !courses.has(l.courseId))
      for (const l of lectures) delete db.segments[l.id]
      keepOneActive(db)
      return done(204)
    }
    Object.assign(semester, body)
    if (body.active) keepOneActive(db, semester)
    return done(200, semester)
  }

  if (resource === 'courses') {
    if (!rawId) {
      if (method === 'GET') return done(200, newest(db.courses))
      if (!db.semesters.some((s) => s.id === body.semesterId)) return json(404)
      const course: Course = { ...body, id: db.nextId++, archived: false }
      db.courses.push(course)
      return done(201, course)
    }
    const course = db.courses.find((c) => c.id === id)
    if (!course) return json(404)
    const lectures = db.lectures.filter((l) => l.courseId === id)
    if (action === 'export') {
      const text = lectures.sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id - b.id)
        .map((l) => exportText(l, db.segments[l.id] ?? [], 'txt')).join('\n\n')
      return new Response(text)
    }
    if (action === 'terms') return done(200, course.code === 'COMP SCI 577' ? TERMS : [])
    if (action === 'lectures') {
      if (method === 'GET') return done(200, lectures.sort((a, b) => b.startedAt.localeCompare(a.startedAt)))
      const key = id + ':' + body.requestId
      const previous = body.requestId && lectures.find((l) => l.id === db.starts?.[key])
      if (previous) return done(201, previous)
      if (course.archived) return json(400)
      const lecture: Lecture = { id: db.nextId++, courseId: id, title: body.title.trim(), startedAt: new Date().toISOString(), endedAt: null, archived: false }
      if (body.requestId) (db.starts ??= {})[key] = lecture.id
      db.lectures.push(lecture)
      return done(201, lecture)
    }
    // 还在上课时不能归档或删除。
    if ((method === 'DELETE' || body?.archived) && lectures.some((l) => !l.endedAt)) return json(409)
    if (method === 'PATCH') return done(200, Object.assign(course, body))
    if (method === 'DELETE') {
      db.courses = db.courses.filter((c) => c !== course)
      db.lectures = db.lectures.filter((l) => l.courseId !== id)
      for (const l of lectures) delete db.segments[l.id]
      return done(204)
    }
  }

  if (resource === 'lectures') {
    if (!rawId && method === 'GET') {
      const status = url.searchParams.get('status')
      if (status === 'ongoing') return done(200, { items: newest(db.lectures.filter((l) => !l.endedAt)), hasMore: false })
      if (status !== 'archived') return json(400)
      const limit = Number(url.searchParams.get('limit') ?? 50)
      const before = Number(url.searchParams.get('beforeId') ?? Infinity)
      const items = newest(db.lectures.filter((l) => l.archived && l.id < before))
      return done(200, { items: items.slice(0, limit), hasMore: items.length > limit })
    }
    const lecture = db.lectures.find((l) => l.id === id)
    if (!lecture) return json(404)
    if (action === 'status') return done(200, lecture)
    const rows = (db.segments[id] ??= [])
    if (action === 'end') return done(200, Object.assign(lecture, { endedAt: lecture.endedAt ?? new Date().toISOString() }))
    if (action === 'export') return new Response(exportText(lecture, rows, url.searchParams.get('format') ?? 'txt'))
    if (action === 'segments') {
      const items: FinalSegment[] = body.segments
      for (const item of items) if (!rows.some((s) => s.clientId === item.clientId)) rows.push(segment(db, lecture, item))
      const ids = items.map((item) => item.clientId)
      translateLater(user, id, ids)
      return done(200, rows.filter((s) => ids.includes(s.clientId)))
    }
    if (method === 'GET') return done(200, { lecture, segments: rows })
    if ((method === 'DELETE' || body?.archived) && !lecture.endedAt) return json(409)
    if (method === 'PATCH') return done(200, Object.assign(lecture, body))
    if (method === 'DELETE') {
      db.lectures = db.lectures.filter((l) => l !== lecture)
      delete db.segments[id]
      return done(204)
    }
  }
  return json(404)
}
