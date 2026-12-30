import type { Course, CourseInput, Lecture, Meeting, Semester } from './types'

export const DAYS = ['一', '二', '三', '四', '五', '六', '日']

const pad = (n: number) => String(n).padStart(2, '0')
const shortTime = (time: string) => time.replace(/^0/, '')
export const timeRange = (m: Pick<Meeting, 'start' | 'end'>) => `${shortTime(m.start)}–${shortTime(m.end)}`
export const formatDays = (days: number[]) => '周' + [...days].sort().map((d) => DAYS[d - 1]).join('、')

export interface MeetingGroup { days: number[]; start: string; end: string }

/** 同一时段共用一排星期按钮。同一天可以出现在不同的时段里。 */
export function groupMeetings(meetings: Meeting[]): MeetingGroup[] {
  const groups = new Map<string, MeetingGroup>()
  for (const { day, start, end } of meetings) {
    const key = start + '-' + end
    const group = groups.get(key)
    if (group) group.days.push(day)
    else groups.set(key, { days: [day], start, end })
  }
  return [...groups.values()]
}

/** 例如「周一、三、五 9:30–10:20」。时间不同的日子分开写。 */
export function formatSchedule(meetings: Meeting[]) {
  return groupMeetings(meetings).map((group) => `${formatDays(group.days)} ${timeRange(group)}`).join('，')
}

/** 时段未编辑时不提交 meetings，保留原来每一节的顺序，也不覆盖其他标签页的改动。 */
export function courseChanges(original: Course, fields: Omit<CourseInput, 'meetings'>, edited: MeetingGroup[] | null) {
  const change: Partial<CourseInput> = {}
  if (fields.semesterId !== original.semesterId) change.semesterId = fields.semesterId
  if (fields.code.trim() !== original.code) change.code = fields.code.trim()
  if (fields.name.trim() !== original.name) change.name = fields.name.trim()
  if (edited) change.meetings = edited.flatMap(({ days, start, end }) => days.map((day) => ({ day, start, end })))
  return change
}

export type Phase = 'past' | 'now' | 'later'

/** 一节时直达，多个进行中的课次交给课程页选择。 */
export function ongoingByCourse(lectures: Lecture[]) {
  const active = new Map<number, number | null>()
  for (const lecture of lectures) {
    if (!lecture.endedAt) active.set(lecture.courseId, active.has(lecture.courseId) ? null : lecture.id)
  }
  return active
}
export interface TodayClass { course: Course; meeting: Meeting; phase: Phase }

/** 今天的课，按时间排序。上课时间按这台电脑的当地时间算。 */
export function classesOn(now: Date, courses: Course[]): TodayClass[] {
  const day = now.getDay() || 7
  const clock = `${pad(now.getHours())}:${pad(now.getMinutes())}`
  return courses
    .flatMap((course) => course.meetings.filter((m) => m.day === day).map((meeting) => ({
      course, meeting, phase: (clock >= meeting.end ? 'past' : clock >= meeting.start ? 'now' : 'later') as Phase,
    })))
    .sort((a, b) => a.meeting.start.localeCompare(b.meeting.start))
}

// 周次按日历日期算，用 UTC 天数避开夏令时。
const DAY_MS = 86_400_000
const dayOf = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS
const parseDay = (date: string) => Date.parse(date) / DAY_MS
const weekday = (n: number) => ((n + 3) % 7) + 1
const mondayOf = (n: number) => n - weekday(n) + 1
const weekNumber = (start: number, n: number) => (mondayOf(n) - mondayOf(start)) / 7 + 1

/** 这一天是学期第几周，周一换周。开学前小于 1。 */
export const weekOf = (startDate: string, date: Date) => weekNumber(parseDay(startDate), dayOf(date))

export const hasStarted = (s: Semester, now: Date) => parseDay(s.startDate) <= dayOf(now)

/**
 * 默认标题，例如 Week1.3 是第 1 周的第 3 节。
 * 取今天正在上或接下来的一节，今天没课就取下一节。开学那周只数开学后的课。
 * 时间不固定的课，按这周已经上过几节往后数。
 */
export function defaultTitle(startDate: string, meetings: Meeting[], now: Date, lectures: Lecture[]) {
  const start = parseDay(startDate)
  const today = dayOf(now)
  let day = Math.max(start, today)
  if (!meetings.length) {
    const held = lectures.filter((l) => mondayOf(dayOf(new Date(l.startedAt))) === mondayOf(day)).length
    return `Week${weekNumber(start, day)}.${held + 1}`
  }
  const sorted = [...meetings].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start))
  while (!sorted.some((m) => m.day === weekday(day))) day++
  const clock = `${pad(now.getHours())}:${pad(now.getMinutes())}`
  const onDay = sorted.filter((m) => m.day === weekday(day))
  const meeting = (day === today && onDay.find((m) => m.end > clock)) || (day === today ? onDay.at(-1)! : onDay[0])
  const thisWeek = sorted.filter((m) => mondayOf(day) + m.day - 1 >= start)
  return `Week${weekNumber(start, day)}.${thisWeek.indexOf(meeting) + 1}`
}

/** 按开学月份起的学期名，例如「2027 春季」。 */
export function semesterName(startDate: string) {
  const [year, month] = startDate.split('-').map(Number)
  return `${year} ${month <= 4 ? '春季' : month <= 7 ? '夏季' : '秋季'}`
}
