import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ErrorNotice } from '@/components/ErrorNotice'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { formatDate, formatDuration, formatTime } from '@/lib/format'
import { queryClient, useCourses, useLectures } from '@/lib/queries'
import { requestAutostart } from '@/live/autostart'

export function CoursePage() {
  const courseId = Number(useParams().courseId)
  const courses = useCourses()
  const lectures = useLectures(courseId)
  const course = courses.data?.find((c) => c.id === courseId)

  if (courses.isPending || lectures.isPending) return null
  if (courses.data && !course) return <ErrorNotice title="找不到这门课" detail="它可能属于另一个账号。" />
  if (courses.isError || lectures.isError) {
    return <ErrorNotice title="课程没有加载出来" onRetry={() => { courses.refetch(); lectures.refetch() }} />
  }

  const active = lectures.data.filter((l) => !l.endedAt)
  const past = lectures.data.filter((l) => l.endedAt)
  return (
    <div className="flex-1 overflow-y-auto" key={courseId}>
      <header className="border-b px-4 pt-7 pb-5 md:px-10">
        <h1 className="text-[32px] leading-tight font-semibold break-words">{course!.name}</h1>
      </header>
      <main className="flex max-w-[1040px] flex-col gap-9 px-4 py-8 md:px-10">
        {active.map((lecture) => (
          <section key={lecture.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-lg bg-secondary px-6 py-5 text-secondary-foreground">
            <div className="min-w-0">
              <h2 className="text-[22px] font-semibold break-words">{lecture.title}</h2>
              <p className="text-base">{formatDate(lecture.startedAt)} {formatTime(lecture.startedAt)} 开始，还没结束</p>
            </div>
            <Button asChild><Link to={`/lectures/${lecture.id}`}>回到课堂</Link></Button>
          </section>
        ))}
        <StartLecture courseId={courseId} />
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
                      <Link to={`/lectures/${lecture.id}`} className="break-words text-primary underline underline-offset-4">{lecture.title}</Link>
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

function StartLecture({ courseId }: { courseId: number }) {
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const start = useMutation({
    mutationFn: () => api.startLecture(courseId, title),
    onSuccess: (lecture) => {
      void queryClient.invalidateQueries({ queryKey: ['lectures', courseId] })
      queryClient.setQueryData(['lecture', lecture.id], { lecture, segments: [] })
      requestAutostart(lecture.id)
      navigate(`/lectures/${lecture.id}`)
    },
  })
  return (
    <form onSubmit={(event) => { event.preventDefault(); start.mutate() }}>
      <Label htmlFor="title" className="pb-2 text-lg font-semibold">开始新的一节课</Label>
      <div className="flex flex-wrap gap-2.5">
        <Input id="title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200}
          placeholder="标题，例如 Lecture 5: Divide and Conquer" className="w-auto flex-[1_1_260px]" />
        <Button type="submit" disabled={!title.trim() || start.isPending}>开始上课</Button>
      </div>
      <p className="pt-2 text-muted-foreground">开始后浏览器会请求麦克风。声音只用来识别，不会保存录音。</p>
      {start.isError && <p role="alert" className="pt-2 text-base text-destructive">没有开始，检查网络后再点一次。</p>}
    </form>
  )
}
