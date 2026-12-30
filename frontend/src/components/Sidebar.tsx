import { Link, useMatch, useNavigate } from 'react-router'
import { cn } from 'cn'
import { api } from '@/lib/api'
import { formatShortDate } from '@/lib/format'
import { queryClient, useCourses, useLecture, useLectures, useMe } from '@/lib/queries'

const item = 'flex min-h-11 items-center justify-between gap-3 rounded-md px-3'
const active = 'bg-white font-semibold text-secondary-foreground'
const inactive = 'hover:bg-white/10'

export function Sidebar({ className }: { className?: string }) {
  const navigate = useNavigate()
  const lectureId = Number(useMatch('/lectures/:lectureId')?.params.lectureId) || undefined
  const routeCourse = Number(useMatch('/courses/:courseId')?.params.courseId) || undefined
  const lecture = useLecture(lectureId)
  const courseId = routeCourse ?? lecture.data?.lecture.courseId
  const me = useMe()
  const courses = useCourses()
  const lectures = useLectures(courseId)

  async function logout() {
    // 会话已经失效时退出会报错，结果一样是回到登录页。
    await api.logout().catch(() => {})
    await navigate('/login')
    queryClient.clear()
  }

  return (
    <nav id="sidebar" aria-label="课程" className={cn('flex-col gap-4 overflow-y-auto bg-primary px-3.5 py-5 text-white', className)}>
      <Link to="/" className="hidden px-3 text-[19px] font-semibold md:block">LectureLive</Link>
      <ul className="flex flex-col gap-0.5">
        {courses.data?.map((course) => (
          <li key={course.id}>
            <Link to={`/courses/${course.id}`} aria-current={course.id === routeCourse ? 'page' : undefined}
              className={cn(item, 'font-semibold', course.id === routeCourse ? active : inactive)}>
              <span className="min-w-0 break-words">{course.name}</span>
            </Link>
            {course.id === courseId && (
              <ul className="flex flex-col gap-0.5 pt-0.5 pl-3">
                {lectures.data?.map((l) => (
                  <li key={l.id}>
                    <Link to={`/lectures/${l.id}`} aria-current={l.id === lectureId ? 'page' : undefined}
                      className={cn(item, l.id === lectureId ? active : inactive)}>
                      <span className="min-w-0 truncate" title={l.title}>{l.title}</span>
                      <span className="shrink-0 text-sm">{l.endedAt ? formatShortDate(l.startedAt) : '上课中'}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
        {courses.data?.length === 0 && <li className="px-3 text-secondary">还没有课程</li>}
        {courses.isError && <li className="px-3 text-secondary">课程没有加载出来</li>}
      </ul>
      <Link to="/courses/new" className="flex min-h-11 shrink-0 items-center justify-center rounded-md border border-[#a9bbff] hover:bg-white/10">
        新建课程
      </Link>
      <div className="mt-auto border-t border-white/35 pt-3">
        <button type="button" onClick={logout} className={cn(item, inactive, 'w-full')}>
          <span>退出登录</span>
          <span className="truncate text-sm">{me.data?.username}</span>
        </button>
      </div>
    </nav>
  )
}
