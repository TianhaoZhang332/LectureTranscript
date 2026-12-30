export interface Account { username: string; admin: boolean }
/** startDate 形如 2027-01-19，周次从它所在的那一周算起。 */
export interface SemesterInput { name: string; startDate: string }
/** 只要有学期，就恰好有一个 active。新建的学期自动成为当前学期。 */
export interface Semester extends SemesterInput { id: number; active: boolean }
/** 每周固定的一次课。day 为 1 至 7，1 是周一。时间形如 09:30，是当地时间。 */
export interface Meeting { day: number; start: string; end: string }
export interface CourseInput { semesterId: number; code: string; name: string; meetings: Meeting[] }
export interface Course extends CourseInput { id: number; archived: boolean }
export interface Lecture {
  id: number
  courseId: number
  title: string
  startedAt: string
  endedAt: string | null
  archived: boolean
}
export interface LecturePage { items: Lecture[]; hasMore: boolean }
export type ExportFormat = 'txt' | 'srt' | 'json'
export type Boundary = 'AUTO' | 'CONTINUE' | 'PAUSE' | 'FINAL'
export type TranslationStatus = 'DISABLED' | 'INCOMPLETE' | 'MERGED' | 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED'
export interface SegmentDto {
  id: number
  clientId: string
  startedAt: string
  offsetMs: number
  textEn: string
  textZh: string | null
  translationStatus: TranslationStatus
  revision: number
  translationTargetId: number | null
  endedAt: string | null
  sentenceEn: string | null
}
export interface LectureDetail { lecture: Lecture; segments: SegmentDto[] }
export interface Term { textEn: string; textZh: string | null }

/** 等待提交的定稿句子。重发时所有字段都不能变，后端靠它们去重。 */
export interface FinalSegment {
  clientId: string
  startedAt: string
  textEn: string
  endedAt?: string
  boundary?: Boundary
}
