import { useMutation } from '@tanstack/react-query'
import { ArchiveRestore, Pencil } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { actionError, ErrorNotice } from '@/components/ErrorNotice'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { formatDate, formatDuration, formatTime } from '@/lib/format'
import { defaultTitle, formatSchedule, weekOf } from '@/lib/schedule'
import { queryClient, refreshLectures, useCourses, useLectures, useSemesters } from '@/lib/queries'
import type { Course, Lecture, Semester } from '@/lib/types'
import { requestAutostart } from '@/live/autostart'

export function CoursePage() {
  // 和课次列表并行预加载课堂代码。麦克风和令牌仍等用户开始听课才申请。
  useEffect(() => { void import('@/live/LecturePage').catch(() => {}) }, [])
  const courseId = Number(useParams().courseId)
  const courses = useCourses()
  const lectures = useLectures(courseId)
  const semesters = useSemesters()
  const course = courses.data?.find((c) => c.id === courseId)

  if (courses.isPending || lectures.isPending || semesters.isPending) return null
  if (courses.data && !course) return <ErrorNotice title="找不到这门课" detail="它可能属于另一个账号。" />
  if (courses.isError || lectures.isError || semesters.isError) {
    return <ErrorNotice title="课程没有加载出来" onRetry={() => { courses.refetch(); lectures.refetch(); semesters.refetch() }} />
  }

  const { code, name, meetings, archived } = course!
  const active = lectures.data.filter((l) => !l.endedAt)
  const past = lectures.data.filter((l) => l.endedAt && !l.archived)
  const semester = semesters.data.find((s) => s.id === course!.semesterId)
  const week = semester ? weekOf(semester.startDate, new Date()) : 0
  return (
    <div className="flex-1 overflow-y-auto" key={courseId}>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b px-4 pt-7 pb-5 md:px-10">
        <div className="min-w-0">
          <h1 className="text-[32px] leading-tight font-semibold break-words">{code || name}</h1>
          {code && <p className="text-lg break-words">{name}</p>}
          <p className="text-base text-muted-foreground">
            {[semester && semester.name + (week > 0 ? `第 ${week} 周` : ''), formatSchedule(meetings)].filter(Boolean).join('，')}
          </p>
        </div>
        <Button asChild variant="outline"><Link viewTransition to={`/courses/${courseId}/edit`}><Pencil />编辑课程</Link></Button>
      </header>
      <main className="flex max-w-[1040px] flex-col gap-9 px-4 py-8 md:px-10">
        {active.map((lecture) => (
          <section key={lecture.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-lg bg-secondary px-6 py-5 text-secondary-foreground">
            <div className="min-w-0">
              <h2 className="text-[22px] font-semibold break-words">{lecture.title}</h2>
              <p className="text-base">{formatDate(lecture.startedAt)} {formatTime(lecture.startedAt)} 开始，还没结束</p>
            </div>
            <Button asChild><Link viewTransition to={`/lectures/${lecture.id}`}>回到课堂</Link></Button>
          </section>
        ))}
        {archived ? <Unarchive course={course!} /> : semester && <StartLecture course={course!} semester={semester} lectures={lectures.data} />}
        {past.length > 0 && (
          <section>
            <h2 className="pb-3.5 text-lg font-semibold">以前的课</h2>
            <table className="w-full text-base">
              <thead className="text-left text-muted-foreground">
                <tr className="border-b border-input">
                  <th scope="col" className="pb-2.5 font-medium">标题</th>
                  <th scope="col" className="pb-2.5 font-medium">日期</th>
                  <th scope="col" className="hidden pb-2.5 font-medium md:table-cell">时间</th>
                  <th scope="col" className="pb-2.5 text-right font-medium">时长</th>
                </tr>
              </thead>
              <tbody>
                {past.map((lecture) => (
                  <tr key={lecture.id} className="h-15 border-b last:border-0">
                    <th scope="row" className="w-1/2 py-2 pr-4 text-left font-medium">
                      <Link viewTransition to={`/lectures/${lecture.id}`} className="break-words text-primary underline underline-offset-4">{lecture.title}</Link>
                    </th>
                    <td className="pr-4 whitespace-nowrap text-muted-foreground">{formatDate(lecture.startedAt)}</td>
                    <td className="hidden pr-4 whitespace-nowrap text-muted-foreground md:table-cell">
                      {formatTime(lecture.startedAt)}–{formatTime(lecture.endedAt!)}
                    </td>
                    <td className="text-right whitespace-nowrap text-muted-foreground">{formatDuration(lecture.startedAt, lecture.endedAt!)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </main>
    </div>
  )
}

function Unarchive({ course }: { course: Course }) {
  const restore = useMutation({
    mutationFn: () => api.updateCourse(course.id, { archived: false }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['courses'] }),
  })
  return (
    <section className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-lg bg-muted px-6 py-5">
      <h2 className="text-lg font-semibold">这门课已归档</h2>
      <Button variant="outline" disabled={restore.isPending} onClick={() => restore.mutate()}><ArchiveRestore />恢复</Button>
      {restore.isError && <p role="alert" className="w-full text-base text-destructive">{actionError(restore.error, '没有恢复，检查网络后再点一次。')}</p>}
    </section>
  )
}

function StartLecture({ course, semester, lectures }: { course: Course; semester: Semester; lectures: Lecture[] }) {
  const navigate = useNavigate()
  const fromToday = useLocation().state?.start === true
  const suggested = defaultTitle(semester.startDate, course.meetings, new Date(), lectures)
  // null 表示没改过，跟着默认标题走。清空后也用默认标题。
  const [typed, setTyped] = useState<string | null>(null)
  const request = useRef<{ title: string; id: string } | null>(null)
  const start = useMutation({
    mutationFn: () => {
      const title = typed?.trim() || suggested
      setTyped(title)
      // A timeout may mean the first write already committed. Retry the same action with its original UUID.
      if (request.current?.title !== title) request.current = { title, id: crypto.randomUUID() }
      return api.startLecture(course.id, title, request.current.id)
    },
    onSuccess: (lecture) => {
      request.current = null
      void refreshLectures()
      if (!lecture.endedAt) requestAutostart(lecture.id)
      navigate(`/lectures/${lecture.id}`, { viewTransition: true })
    },
  })
  return (
    <form onSubmit={(event) => { event.preventDefault(); if (!start.isPending && !start.isSuccess) start.mutate() }}>
      <Label htmlFor="title" className="pb-2 text-lg font-semibold">新的一节课</Label>
      <div className="flex flex-wrap gap-2.5">
        <Input id="title" autoFocus={fromToday} autoComplete="off" value={typed ?? suggested} placeholder={suggested} maxLength={200}
          onFocus={(event) => event.target.select()} onChange={(event) => setTyped(event.target.value)} className="w-auto flex-[1_1_260px]" />
        <Button type="submit" disabled={start.isPending || start.isSuccess}>开始上课</Button>
      </div>
      {start.isError && <p role="alert" className="pt-2 text-base text-destructive">{actionError(start.error, '没有开始，检查网络后再点一次。')}</p>}
    </form>
  )
}
