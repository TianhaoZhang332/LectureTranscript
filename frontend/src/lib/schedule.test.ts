import { expect, it } from 'vitest'
import type { Course } from './types'
import { classesOn, defaultTitle, formatSchedule, weekOf } from './schedule'

const at = (day: number, start: string, end: string) => ({ day, start, end })

it('同一时间的日子写在一起，不同时间分开写', () => {
  expect(formatSchedule([at(1, '09:30', '10:20'), at(3, '09:30', '10:20'), at(5, '14:00', '14:50')]))
    .toBe('周一、三 9:30–10:20，周五 14:00–14:50')
})

it('只列出今天的课，按时间排序，并分出上完、正在上和还没上', () => {
  const course = (name: string, meetings: Course['meetings']): Course => ({ id: 1, semesterId: 1, code: '', name, meetings, archived: false })
  const courses = [
    course('C', [at(3, '15:00', '16:00')]),
    course('A', [at(1, '08:00', '09:00'), at(3, '08:00', '09:00')]),
    course('B', [at(3, '11:00', '12:15')]),
    course('时间不固定', []),
  ]
  const wednesday = new Date(2026, 11, 30, 11, 0)
  expect(classesOn(wednesday, courses).map((c) => c.course.name + c.phase)).toEqual(['Apast', 'Bnow', 'Clater'])
  expect(classesOn(new Date(2027, 0, 3, 11, 0), courses)).toEqual([])
})

const mwf = [at(1, '09:30', '10:20'), at(3, '09:30', '10:20'), at(5, '09:30', '10:20')]
const title = (start: string, y: number, m: number, d: number, h = 9, meetings = mwf) =>
  defaultTitle(start, meetings, new Date(y, m - 1, d, h, 25), [])

it('默认标题是第几周的第几节', () => {
  // 2027-01-18 是周一。
  expect(title('2027-01-18', 2027, 1, 18)).toBe('Week1.1')
  expect(title('2027-01-18', 2027, 1, 22)).toBe('Week1.3')
  expect(title('2027-01-18', 2027, 1, 25)).toBe('Week2.1')
  // 跨过 3 月 14 日的夏令时。
  expect(title('2027-01-18', 2027, 3, 17)).toBe('Week9.2')
})

it('开学那周只数开学后的课，周中开学也算第 1 周', () => {
  expect(title('2027-01-20', 2027, 1, 20)).toBe('Week1.1')
  expect(title('2027-01-20', 2027, 1, 22)).toBe('Week1.2')
  expect(title('2027-01-20', 2027, 1, 25)).toBe('Week2.1')
})

it('今天没课取下一节，下课后补录仍算今天那节，开学前取第一节', () => {
  expect(title('2027-01-18', 2027, 1, 19)).toBe('Week1.2')
  expect(title('2027-01-18', 2027, 1, 23)).toBe('Week2.1')
  expect(title('2027-01-18', 2027, 1, 20, 18)).toBe('Week1.2')
  expect(title('2027-01-18', 2026, 12, 30)).toBe('Week1.1')
})

it('同一天有两节时按时间区分', () => {
  const twice = [at(3, '14:00', '15:00'), at(3, '09:00', '10:00')]
  expect(title('2027-01-18', 2027, 1, 20, 9, twice)).toBe('Week1.1')
  expect(title('2027-01-18', 2027, 1, 20, 11, twice)).toBe('Week1.2')
})

it('时间不固定时按这周上过几节往后数', () => {
  const held = [18, 19].map((d) => ({ id: d, courseId: 1, title: '', startedAt: new Date(2027, 0, d, 12).toISOString(), endedAt: null, archived: false }))
  expect(defaultTitle('2027-01-18', [], new Date(2027, 0, 21), held)).toBe('Week1.3')
  expect(defaultTitle('2027-01-18', [], new Date(2027, 0, 26), held)).toBe('Week2.1')
})

it('开学前一天和开学当天在同一周时都算第 1 周', () => {
  expect(weekOf('2027-01-19', new Date(2027, 0, 18))).toBe(1)
  expect(weekOf('2027-01-19', new Date(2027, 0, 17))).toBe(0)
})
