import { cn } from 'cn'
import { Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router'
import { CaptionLine } from '@/components/CaptionLine'
import { ErrorNotice, LoadIssue } from '@/components/ErrorNotice'
import { useCaptions, type CaptionPair } from '@/components/captions'
import { Button } from '@/components/ui/button'
import { useCourses, useOngoing, useSemesters } from '@/lib/queries'
import { classesOn, hasStarted, ongoingByCourse, timeRange } from '@/lib/schedule'
import type { Course } from '@/lib/types'

const COUNTS = [['No classes', '没有'], ['One class', '有一节'], ['Two classes', '有两节'], ['Three classes', '有三节'], ['Four classes', '有四节'], ['Five classes', '有五节']]

function headline(count: number): CaptionPair {
  const [en, zh] = COUNTS[count] ?? [`${count} classes`, `有 ${count} 节`]
  return { en: `${en} today.`, zh: `今天${zh}课。` }
}

/** 每次进来先看到今天的课。正在上的课次即使不在课表里也列出来。 */
export function HomePage() {
  const now = useNow()
  const catalog = useCourses()
  const semesters = useSemesters()
  const ongoing = useOngoing()
  if (catalog.isPending || semesters.isPending) return null
  if (catalog.isError) return <ErrorNotice title="课程没有加载出来" onRetry={() => catalog.refetch()} />
  if (semesters.isError) return <ErrorNotice title="学期没有加载出来" onRetry={() => semesters.refetch()} />
  const courses = catalog.data.filter((c) => !c.archived)
  if (!courses.length) return <Navigate to="/courses/new" replace />
  const active = ongoingByCourse(ongoing.data?.items ?? [])
  const semester = semesters.data.find((s) => s.active)
  const today = semester && hasStarted(semester, now) ? classesOn(now, courses.filter((c) => c.semesterId === semester.id)) : []
  const listed = new Set(today.map((c) => c.course.id))
  const running = courses.filter((c) => active.has(c.id) && !listed.has(c.id))
  // 正在上或接下来最近的一节最显眼。
  const next = today.find((c) => c.phase !== 'past')

  const rows = [
    ...running.map((course) => ({ key: `r${course.id}`, course, time: '上课中', past: false, main: true })),
    ...today.map((c) => ({
      key: `${c.course.id}-${c.meeting.start}`, course: c.course, time: timeRange(c.meeting),
      past: c.phase === 'past' && !active.has(c.course.id), main: c === next || active.has(c.course.id),
    })),
  ]

  return (
    <main className="flex flex-1 flex-col overflow-y-auto px-[max(20px,10%)] py-10">
      <div className="my-auto w-full max-w-[680px]">
        <Headline key={today.length} count={today.length} />
        {ongoing.isPending && <p role="status" className="pb-4 text-muted-foreground">正在查看上课状态…</p>}
        {ongoing.isError && (
          <div className="pb-4">
            <LoadIssue message="上课状态没有加载出来，可以打开课程查看。" onRetry={() => ongoing.refetch()} />
          </div>
        )}
        {rows.length > 0 && (
          <ul className="flex flex-col gap-2.5 pb-7">
            {rows.map(({ key, course, time, past, main }, i) => {
              const lectureId = active.get(course.id)
              const canStart = ongoing.isSuccess && lectureId === undefined && !past
              return (
                <li key={key} style={{ animationDelay: `${0.35 + i * 0.1}s` }}
                  className={cn('flex animate-rise flex-wrap items-center gap-x-5 gap-y-1.5 rounded-lg px-5 py-4',
                    main ? 'bg-secondary' : 'bg-muted', past && 'text-muted-foreground')}>
                  <span className="w-28 shrink-0 text-base tabular-nums max-md:w-full">{time}</span>
                  <CourseName course={course} />
                  <Button asChild variant={main ? 'default' : 'outline'}>
                    {lectureId && ongoing.isSuccess
                      ? <Link viewTransition to={`/lectures/${lectureId}`}>回到课堂</Link>
                      : <Link viewTransition to={`/courses/${course.id}`} state={{ start: canStart }}>
                          {lectureId === null ? '选择课次' : canStart ? '去上课' : '打开课程'}
                        </Link>}
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
        <Button asChild variant={rows.length ? 'outline' : 'default'} className="animate-rise" style={{ animationDelay: `${0.45 + rows.length * 0.1}s` }}>
          <Link viewTransition to="/courses/new"><Plus />新建课程</Link>
        </Button>
      </div>
    </main>
  )
}

function CourseName({ course }: { course: Course }) {
  return (
    <div className="min-w-0 flex-[1_1_130px]">
      <p className="text-xl leading-snug font-semibold break-words">{course.code || course.name}</p>
      {course.code && <p className="text-base break-words">{course.name}</p>}
    </div>
  )
}

function Headline({ count }: { count: number }) {
  const [lines] = useState([headline(count)])
  const at = useCaptions(lines)
  return (
    <h1 className="pb-7 [view-transition-name:question]">
      <CaptionLine
        line={lines[0]}
        words={at.words}
        translated={at.translated}
        enClass="text-xl leading-[1.4] text-primary"
        zhClass="pt-1 text-[34px] leading-[1.2] font-semibold md:text-[44px]"
        cursorClass="bg-ring"
      />
    </h1>
  )
}

/** 页面一直开着时，课的先后状态也要跟上。 */
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return now
}
