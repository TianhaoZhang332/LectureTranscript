import { ArchiveRestore, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { DeleteDialog } from '@/components/ItemMenu'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { queryClient, useCourses, useLecturesOf } from '@/lib/queries'
import { formatSchedule } from '@/lib/schedule'

export function ArchivePage() {
  const courses = useCourses().data ?? []
  const lectures = useLecturesOf(courses).filter((l) => l.archived)
  const archived = courses.filter((c) => c.archived)
  const nothing = archived.length === 0 && lectures.length === 0

  return (
    <div className="flex-1 overflow-y-auto px-4 py-8 md:px-10">
      <h1 className="pb-6 text-[32px] leading-tight font-semibold">{nothing ? '没有归档的内容' : '已归档'}</h1>
      <div className="flex max-w-[860px] flex-col gap-9">
        {archived.length > 0 && (
          <section>
            <h2 className="pb-2 text-lg font-semibold">课程</h2>
            <ul>
              {archived.map((c) => (
                <Row key={c.id} to={`/courses/${c.id}`} name={c.code || c.name} detail={[c.code && c.name, formatSchedule(c.meetings)].filter(Boolean).join('，')}
                  warning="所有课次和字幕会一起删除，不能恢复。"
                  onRestore={() => api.updateCourse(c.id, { archived: false })} onDelete={() => api.deleteCourse(c.id)} />
              ))}
            </ul>
          </section>
        )}
        {lectures.length > 0 && (
          <section>
            <h2 className="pb-2 text-lg font-semibold">课次</h2>
            <ul>
              {lectures.map((l) => {
                const course = courses.find((c) => c.id === l.courseId)
                return (
                  <Row key={l.id} to={`/lectures/${l.id}`} name={l.title} detail={`${course?.code || course?.name}，${formatDate(l.startedAt)}`}
                    warning="字幕会一起删除，不能恢复。"
                    onRestore={() => api.updateLecture(l.id, { archived: false })} onDelete={() => api.deleteLecture(l.id)} />
                )
              })}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}

const refresh = () => Promise.all([
  queryClient.invalidateQueries({ queryKey: ['courses'] }),
  queryClient.invalidateQueries({ queryKey: ['lectures'] }),
])

function Row({ to, name, detail, warning, onRestore, onDelete }: {
  to: string
  name: string
  detail: string
  warning: string
  onRestore: () => Promise<unknown>
  onDelete: () => Promise<unknown>
}) {
  const [deleting, setDeleting] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <li className="flex animate-rise flex-wrap items-center gap-x-4 gap-y-2 border-t py-3.5 last:border-b">
      <div className="min-w-0 flex-[1_1_220px]">
        <Link viewTransition to={to} className="text-lg font-medium break-words text-primary underline underline-offset-4">{name}</Link>
        <p className="text-base break-words text-muted-foreground">{detail}</p>
        {failed && <p role="alert" className="text-base text-destructive">没有恢复，检查网络后再点一次。</p>}
      </div>
      <Button variant="outline" onClick={() => void onRestore().then(refresh).catch(() => setFailed(true))}><ArchiveRestore />恢复</Button>
      <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setDeleting(true)}><Trash2 />删除</Button>
      <DeleteDialog open={deleting} name={name} detail={warning} onClose={() => setDeleting(false)} onDelete={() => onDelete().then(refresh)} />
    </li>
  )
}
