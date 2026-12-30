import { api } from './api'
import type { Course, ExportFormat, Lecture } from './types'

function saveFile(name: string, text: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  // 文件名不能有斜杠、冒号等字符。
  link.download = name.replace(/[\\/:*?"<>|]/g, '-')
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

const labelOf = (course: Course | undefined) => course?.code || course?.name || ''

export async function downloadLecture(lecture: Lecture, course: Course | undefined, format: ExportFormat) {
  saveFile(`${labelOf(course)} ${lecture.title}`.trim() + `.${format}`, await api.exportLecture(lecture.id, format))
}

/** 整门课合成一个 TXT，按上课先后排列。 */
export async function downloadCourse(course: Course) {
  const lectures = (await api.lectures(course.id)).sort((a, b) => a.startedAt.localeCompare(b.startedAt))
  const texts = await Promise.all(lectures.map((l) => api.exportLecture(l.id, 'txt')))
  saveFile(`${labelOf(course)}.txt`, texts.join('\n\n'))
}
