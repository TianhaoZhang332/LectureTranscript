export interface Account { username: string; admin: boolean }
export interface Course { id: number; name: string }
export interface Lecture {
  id: number
  courseId: number
  title: string
  startedAt: string
  endedAt: string | null
}
export type TranslationStatus = 'DISABLED' | 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED'
export interface SegmentDto {
  id: number
  clientId: string
  startedAt: string
  offsetMs: number
  textEn: string
  textZh: string | null
  translationStatus: TranslationStatus
}
export interface LectureDetail { lecture: Lecture; segments: SegmentDto[] }
export interface Term { textEn: string; textZh: string | null }

/** 等待提交的定稿句子。重发时三个字段都不能变，后端靠它们去重。 */
export interface FinalSegment { clientId: string; startedAt: string; textEn: string }
