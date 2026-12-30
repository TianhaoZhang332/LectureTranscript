import { cn } from 'cn'
import { Archive, Braces, Captions, CircleCheck, Download, Ellipsis, FileText, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useMatch, useNavigate } from 'react-router'
import { actionError } from '@/components/ErrorNotice'
import { SemesterFields } from '@/components/fields'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { api, ApiError } from '@/lib/api'
import { downloadCourse, downloadLecture } from '@/lib/download'
import { queryClient, refreshLectures } from '@/lib/queries'
import { semesterName } from '@/lib/schedule'
import type { Course, ExportFormat, Lecture, Semester, SemesterInput } from '@/lib/types'

const FORMATS: { format: ExportFormat; label: string; icon: ReactNode }[] = [
  { format: 'txt', label: '文本 TXT', icon: <FileText /> },
  { format: 'srt', label: '字幕 SRT', icon: <Captions /> },
  { format: 'json', label: '数据 JSON', icon: <Braces /> },
]

function explain(error: unknown) {
  if (error instanceof ApiError && error.status === 409) return '还有课没结束，先结束再操作。'
  return actionError(error, '没有成功，检查网络后再试一次。')
}

const refreshCourses = () => queryClient.invalidateQueries({ queryKey: ['courses'] })
const refreshSemesters = () => queryClient.invalidateQueries({ queryKey: ['semesters'] })

/** 三个点按钮。鼠标移到所在的行、键盘聚焦或菜单打开时出现，触屏上一直显示。 */
function MenuButton({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger aria-label={label}
        className="absolute top-1 right-1 flex size-9 items-center justify-center rounded-md opacity-0 transition-opacity duration-200 group-hover/row:opacity-100 hover:bg-current/15 focus-visible:opacity-100 data-[state=open]:bg-current/15 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100">
        <Ellipsis className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent>{children}</DropdownMenuContent>
    </DropdownMenu>
  )
}

export function LectureMenu({ lecture, course }: { lecture: Lecture; course: Course }) {
  const navigate = useNavigate()
  const open = useMatch(`/lectures/${lecture.id}`) !== null
  const [dialog, setDialog] = useState<'rename' | 'delete' | null>(null)
  const [problem, setProblem] = useState<ReactNode>()
  const leave = async () => { if (open) await navigate(`/courses/${course.id}`, { viewTransition: true }) }
  const attempt = (action: () => Promise<unknown>) => () => void action().catch((error) => setProblem(explain(error)))

  return (
    <>
      <MenuButton label={`${lecture.title} 的更多操作`}>
        <DropdownMenuItem onSelect={() => setDialog('rename')}><Pencil />重命名</DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger><Download />导出</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {FORMATS.map(({ format, label, icon }) => (
              <DropdownMenuItem key={format} onSelect={attempt(() => downloadLecture(lecture, course, format))}>{icon}{label}</DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {/* 正在上的课先结束才能归档或删除。 */}
        {lecture.endedAt && (
          <>
            <DropdownMenuItem onSelect={attempt(async () => {
              await api.updateLecture(lecture.id, { archived: true })
              await leave()
              await refreshLectures()
            })}><Archive />归档</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive onSelect={() => setDialog('delete')}><Trash2 />删除</DropdownMenuItem>
          </>
        )}
      </MenuButton>
      <RenameDialog open={dialog === 'rename'} title={lecture.title} onClose={() => setDialog(null)} onSave={async (title) => {
        await api.updateLecture(lecture.id, { title })
        await Promise.all([refreshLectures(), queryClient.invalidateQueries({ queryKey: ['lecture', lecture.id] })])
      }} />
      <DeleteDialog open={dialog === 'delete'} name={lecture.title} detail="字幕会一起删除，不能恢复。" onClose={() => setDialog(null)} onDelete={async () => {
        await api.deleteLecture(lecture.id)
        await leave()
        queryClient.removeQueries({ queryKey: ['lecture', lecture.id] })
        await refreshLectures()
      }} />
      <ProblemDialog problem={problem} onClose={() => setProblem('')} />
    </>
  )
}

export function CourseMenu({ course, open }: { course: Course; open: boolean }) {
  const navigate = useNavigate()
  const name = course.code || course.name
  const [deleting, setDeleting] = useState(false)
  const [problem, setProblem] = useState<ReactNode>()
  const leave = async () => { if (open) await navigate('/', { viewTransition: true }) }
  const attempt = (action: () => Promise<unknown>) => () => void action().catch((error) => setProblem(explain(error)))

  return (
    <>
      <MenuButton label={`${name} 的更多操作`}>
        <DropdownMenuItem onSelect={() => void navigate(`/courses/${course.id}/edit`, { viewTransition: true })}><Pencil />编辑</DropdownMenuItem>
        <DropdownMenuItem onSelect={attempt(() => downloadCourse(course))}><Download />导出全部字幕</DropdownMenuItem>
        <DropdownMenuItem onSelect={attempt(async () => {
          await api.updateCourse(course.id, { archived: true })
          await leave()
          await refreshCourses()
        })}><Archive />归档</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem destructive onSelect={() => setDeleting(true)}><Trash2 />删除</DropdownMenuItem>
      </MenuButton>
      <DeleteDialog open={deleting} name={name} detail="所有课次和字幕会一起删除，不能恢复。" onClose={() => setDeleting(false)} onDelete={async () => {
        await api.deleteCourse(course.id)
        await leave()
        await Promise.all([refreshCourses(), refreshLectures()])
      }} />
      <ProblemDialog problem={problem} onClose={() => setProblem('')} />
    </>
  )
}

export function SemesterMenu({ semester, courseCount, open }: { semester: Semester; courseCount: number; open: boolean }) {
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<'edit' | 'delete' | null>(null)
  const [problem, setProblem] = useState<ReactNode>()
  return (
    <>
      <MenuButton label={`${semester.name} 的更多操作`}>
        {!semester.active && (
          <DropdownMenuItem onSelect={() => void api.updateSemester(semester.id, { active: true }).then(refreshSemesters).catch((error) => setProblem(explain(error)))}>
            <CircleCheck />设为当前学期
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => void navigate('/courses/new', { viewTransition: true, state: { semesterId: semester.id } })}><Plus />新建课程</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setDialog('edit')}><Pencil />编辑</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem destructive onSelect={() => setDialog('delete')}><Trash2 />删除</DropdownMenuItem>
      </MenuButton>
      <SemesterDialog open={dialog === 'edit'} semester={semester} onClose={() => setDialog(null)} />
      <DeleteDialog open={dialog === 'delete'} name={semester.name} onClose={() => setDialog(null)}
        detail={courseCount ? `里面的 ${courseCount} 门课和所有字幕会一起删除，包括已归档的，不能恢复。` : '里面没有课程，删除后不能恢复。'}
        onDelete={async () => {
          await api.deleteSemester(semester.id)
          if (open) await navigate('/', { viewTransition: true })
          await Promise.all([refreshSemesters(), refreshCourses(), refreshLectures()])
        }} />
      <ProblemDialog problem={problem} onClose={() => setProblem('')} />
    </>
  )
}

/** 不传 semester 时新建。 */
export function SemesterDialog({ open, semester, onClose }: { open: boolean; semester?: Semester; onClose: () => void }) {
  const [value, setValue] = useState<SemesterInput>({ name: '', startDate: '' })
  // 每次打开都从已保存的内容开始。
  useEffect(() => {
    if (open) setValue({ name: semester?.name ?? '', startDate: semester?.startDate ?? '' })
  }, [open])
  return (
    <FormDialog open={open} title={semester ? '编辑学期' : '新学期'} onClose={onClose} onSave={async () => {
      const input = { ...value, name: value.name.trim() || semesterName(value.startDate) }
      await (semester ? api.updateSemester(semester.id, input) : api.createSemester(input))
      await refreshSemesters()
    }}>
      <SemesterFields value={value} onChange={setValue} />
    </FormDialog>
  )
}

function RenameDialog({ open, title, onClose, onSave }: { open: boolean; title: string; onClose: () => void; onSave: (title: string) => Promise<unknown> }) {
  return (
    <FormDialog open={open} title="重命名" onClose={onClose} onSave={(form) => onSave(String(form.get('title')).trim())}>
      <Input name="title" aria-label="标题" required pattern=".*\S.*" maxLength={200} autoComplete="off" defaultValue={title} onFocus={(e) => e.target.select()} />
    </FormDialog>
  )
}

function FormDialog({ open, title, onClose, onSave, children }: {
  open: boolean
  title: string
  onClose: () => void
  onSave: (form: FormData) => Promise<unknown>
  children: ReactNode
}) {
  const { busy, error, run, reset } = useAction(onClose)
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) { reset(); onClose() } }}>
      <DialogContent showCloseButton={false} aria-describedby={undefined}>
        <form className="flex flex-col gap-5" onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          void run(() => onSave(form))
        }}>
          <DialogTitle>{title}</DialogTitle>
          {children}
          {error && <p role="alert" className="text-base text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => { reset(); onClose() }}>取消</Button>
            <Button type="submit" disabled={busy}>保存</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function DeleteDialog({ open, name, detail, onClose, onDelete }: {
  open: boolean
  name: string
  detail: string
  onClose: () => void
  onDelete: () => Promise<unknown>
}) {
  const { busy, error, run, reset } = useAction(onClose)
  const close = () => { reset(); onClose() }
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) close() }}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className={cn('break-words')}>删除 {name}？</DialogTitle>
          <DialogDescription>{detail}</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-base text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={close}>取消</Button>
          <Button className="bg-destructive hover:bg-destructive/90" disabled={busy} onClick={() => void run(onDelete)}><Trash2 />删除</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ProblemDialog({ problem, onClose }: { problem: ReactNode; onClose: () => void }) {
  return (
    <Dialog open={!!problem} onOpenChange={(next) => !next && onClose()}>
      <DialogContent showCloseButton={false} aria-describedby={undefined}>
        <DialogTitle>{problem}</DialogTitle>
        <DialogFooter><Button onClick={onClose}>知道了</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function useAction(onDone: () => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ReactNode>()
  return {
    busy, error,
    reset: () => setError(''),
    async run(action: () => Promise<unknown>) {
      setBusy(true)
      setError('')
      try {
        await action()
        onDone()
      } catch (reason) {
        setError(explain(reason))
      } finally {
        setBusy(false)
      }
    },
  }
}
