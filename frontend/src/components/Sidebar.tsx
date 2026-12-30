import { cn } from 'cn'
import { Archive, CalendarDays, ChevronDown, LogOut, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useMatch, useNavigate } from 'react-router'
import { api } from '@/lib/api'
import { formatShortDate } from '@/lib/format'
import { queryClient, useCourses, useLecture, useLectures, useMe, useSemesters } from '@/lib/queries'
import type { Course, Semester } from '@/lib/types'
import { CourseMenu, LectureMenu, SemesterDialog, SemesterMenu } from './ItemMenu'
import { Logo } from './Logo'

const item = 'flex min-h-11 items-center gap-3 rounded-md px-3 transition-colors'
const active = 'bg-background font-semibold text-secondary-foreground'
const inactive = 'hover:bg-white/10'

export function Sidebar({ className }: { className?: string }) {
  const navigate = useNavigate()
  const lectureId = Number(useMatch('/lectures/:lectureId')?.params.lectureId) || undefined
  const routeCourse = Number(useMatch({ path: '/courses/:courseId', end: false })?.params.courseId) || undefined
  const home = useMatch('/') !== null
  const archive = useMatch('/archive') !== null
  const lecture = useLecture(lectureId)
  const courseId = routeCourse ?? lecture.data?.lecture.courseId
  const me = useMe()
  const courses = useCourses()
  const semesters = useSemesters()

  async function logout() {
    // 会话已经失效时退出会报错，结果一样是回到登录页。
    await api.logout().catch(() => {})
    await navigate('/login', { viewTransition: true })
    queryClient.clear()
  }

  const [adding, setAdding] = useState(false)
  // 当前学期在最上面展开，其他的折叠在下面。
  const current = semesters.data?.find((s) => s.active)
  const others = semesters.data?.filter((s) => !s.active).sort((a, b) => b.startDate.localeCompare(a.startDate)) ?? []
  const group = (semester: Semester) => {
    const all = courses.data?.filter((c) => c.semesterId === semester.id) ?? []
    const shown = all.filter((c) => !c.archived)
    return (
      <SemesterGroup key={semester.id} semester={semester} courseCount={all.length} holdsOpenCourse={all.some((c) => c.id === courseId)}>
        {shown.map((course) => (
          <CourseItem key={course.id} course={course} expanded={course.id === courseId} current={course.id === routeCourse} lectureId={lectureId} />
        ))}
        {courses.data && shown.length === 0 && <li className="px-3 py-2 text-secondary">没有课程</li>}
      </SemesterGroup>
    )
  }

  return (
    <nav id="sidebar" aria-label="课程" className={cn('flex-col gap-4 overflow-y-auto bg-primary px-3.5 py-5 text-white md:[view-transition-name:brand]', className)}>
      <Link viewTransition to="/" className="hidden px-3 md:block"><Logo className="text-[19px]" /></Link>
      <Link viewTransition to="/" aria-current={home ? 'page' : undefined} className={cn(item, 'shrink-0 font-semibold', home ? active : inactive)}>
        <CalendarDays className="size-[18px] shrink-0" />今天
      </Link>
      {current && group(current)}
      {(courses.isError || semesters.isError) && <p className="px-3 text-secondary">课程没有加载出来</p>}
      <Link viewTransition to="/courses/new" className="flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-[#a9bbff] transition-colors hover:bg-white/10">
        <Plus className="size-[18px]" />新建课程
      </Link>
      {current && (
        <div className="flex flex-col gap-0.5 border-t border-white/35 pt-3">
          {others.map(group)}
          <button type="button" onClick={() => setAdding(true)} className={cn(item, inactive, 'w-full text-secondary')}>
            <Plus className="size-[18px] shrink-0" />新学期
          </button>
          <SemesterDialog open={adding} onClose={() => setAdding(false)} />
        </div>
      )}
      <div className="mt-auto flex flex-col gap-0.5 border-t border-white/35 pt-3">
        <Link viewTransition to="/archive" aria-current={archive ? 'page' : undefined} className={cn(item, archive ? active : inactive)}>
          <Archive className="size-[18px] shrink-0" />已归档
        </Link>
        <button type="button" onClick={logout} className={cn(item, inactive, 'w-full')}>
          <LogOut className="size-[18px] shrink-0" />退出登录
          <span className="ml-auto truncate text-sm">{me.data?.username}</span>
        </button>
      </div>
    </nav>
  )
}

function SemesterGroup({ semester, courseCount, holdsOpenCourse, children }: {
  semester: Semester
  courseCount: number
  holdsOpenCourse: boolean
  children: ReactNode
}) {
  // 手动展开或收起过就听用户的，切换当前学期后重新按默认来。
  const [chosen, setChosen] = useState<{ active: boolean; open: boolean } | null>(null)
  const open = chosen?.active === semester.active ? chosen.open : semester.active || holdsOpenCourse
  return (
    <section className="flex flex-col gap-0.5">
      <div className="group/row relative">
        <button type="button" aria-expanded={open} onClick={() => setChosen({ active: semester.active, open: !open })}
          className={cn(item, inactive, 'w-full gap-1.5 pr-11 text-left', semester.active ? 'font-semibold' : 'text-secondary')}>
          <ChevronDown className={cn('size-4 shrink-0 transition-transform duration-300', !open && '-rotate-90')} />
          <span className="min-w-0 truncate">{semester.name}</span>
        </button>
        <SemesterMenu semester={semester} courseCount={courseCount} open={holdsOpenCourse} />
      </div>
      <Collapse open={open}><ul className="flex flex-col gap-0.5">{children}</ul></Collapse>
    </section>
  )
}

function CourseItem({ course, expanded, current, lectureId }: { course: Course; expanded: boolean; current: boolean; lectureId: number | undefined }) {
  const lectures = useLectures(expanded ? course.id : undefined).data?.filter((l) => !l.archived)
  return (
    <li>
      <div className={cn('group/row relative', current && 'text-secondary-foreground')}>
        <Link viewTransition to={`/courses/${course.id}`} aria-current={current ? 'page' : undefined}
          className={cn(item, 'pr-11 font-semibold', current ? active : inactive)}>
          <span className="min-w-0 break-words" title={course.name}>{course.code || course.name}</span>
        </Link>
        <CourseMenu course={course} open={expanded} />
      </div>
      {expanded && !!lectures?.length && (
        <ul className="flex animate-rise flex-col gap-0.5 pt-0.5 pl-3">
          {lectures.map((l) => (
            <li key={l.id} className={cn('group/row relative', l.id === lectureId && 'text-secondary-foreground')}>
              <Link viewTransition to={`/lectures/${l.id}`} aria-current={l.id === lectureId ? 'page' : undefined}
                className={cn(item, 'justify-between group-hover/row:pr-11 group-has-data-[state=open]/row:pr-11 [@media(hover:none)]:pr-11', l.id === lectureId ? active : inactive)}>
                <span className="min-w-0 truncate" title={l.title}>{l.title}</span>
                {/* 鼠标移上来时日期让位给三个点。 */}
                <span className="shrink-0 text-sm group-hover/row:hidden group-has-data-[state=open]/row:hidden">{l.endedAt ? formatShortDate(l.startedAt) : '上课中'}</span>
              </Link>
              <LectureMenu lecture={l} course={course} />
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

/** 高度平滑收起。收起后里面的内容不能聚焦。 */
function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className={cn('grid transition-[grid-template-rows,opacity] duration-300 ease-out', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr] opacity-0')}>
      <div inert={!open} className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}
