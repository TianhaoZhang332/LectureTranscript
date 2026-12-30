import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { actionError, ErrorNotice } from '@/components/ErrorNotice'
import { DayPicker, Field } from '@/components/fields'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { queryClient, useCourses, useSemesters } from '@/lib/queries'
import { courseChanges, groupMeetings, type MeetingGroup } from '@/lib/schedule'
import type { Course, Semester } from '@/lib/types'

export function EditCoursePage() {
  const courseId = Number(useParams().courseId)
  const courses = useCourses()
  const semesters = useSemesters()
  if (courses.isPending || semesters.isPending) return null
  if (courses.isError || semesters.isError) {
    return <ErrorNotice title="课程没有加载出来" onRetry={() => { courses.refetch(); semesters.refetch() }} />
  }
  const course = courses.data.find((c) => c.id === courseId)
  return course
    ? <EditCourse key={courseId} course={course} semesters={semesters.data} />
    : <ErrorNotice title="找不到这门课" detail="它可能属于另一个账号。" />
}

function EditCourse({ course, semesters }: { course: Course; semesters: Semester[] }) {
  const navigate = useNavigate()
  const [original] = useState(course)
  const [semesterId, setSemesterId] = useState(course.semesterId)
  const [code, setCode] = useState(course.code)
  const [name, setName] = useState(course.name)
  const [edited, setEdited] = useState<MeetingGroup[] | null>(null)
  const groups = edited ?? (original.meetings.length ? groupMeetings(original.meetings) : [{ days: [], start: '', end: '' }])
  const changeGroup = (index: number, change: Partial<MeetingGroup>) =>
    setEdited(groups.map((group, i) => i === index ? { ...group, ...change } : group))
  const ready = (!!code.trim() || !original.code) && !!name.trim()
    && groups.every(({ days, start, end }) => !days.length || (!!start && !!end && end > start))

  const save = useMutation({
    mutationFn: async () => {
      const change = courseChanges(original, { semesterId, code, name }, edited)
      if (Object.keys(change).length) await api.updateCourse(course.id, change)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['courses'] })
      navigate(`/courses/${course.id}`, { viewTransition: true })
    },
  })

  return (
    <main className="flex flex-1 flex-col overflow-y-auto px-[max(20px,10%)] py-10">
      <form className="my-auto flex w-full max-w-[560px] flex-col gap-5" onSubmit={(event) => { event.preventDefault(); if (ready) save.mutate() }}>
        <h1 className="pb-2 text-[34px] leading-[1.2] font-semibold">编辑课程</h1>
        <Field id="semester" label="学期">
          <select id="semester" value={semesterId} onChange={(e) => setSemesterId(Number(e.target.value))}
            className="h-11 w-full rounded-md border border-input bg-field px-2.5 text-base">
            {semesters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field id="code" label="课号"><Input id="code" autoComplete="off" value={code} maxLength={30} onChange={(e) => setCode(e.target.value)} /></Field>
        <Field id="name" label="课程名"><Input id="name" autoComplete="off" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} /></Field>
        {groups.map(({ days, start, end }, index) => {
          const suffix = groups.length === 1 ? '' : '-' + index
          const backwards = !!start && !!end && end <= start
          return (
            <fieldset key={index} className="flex min-w-0 flex-col gap-5">
              <Label asChild className="pb-1.5"><legend>{groups.length === 1 ? '上课日' : `时段 ${index + 1} 的上课日`}</legend></Label>
              <DayPicker value={days} onChange={(days) => changeGroup(index, { days })} />
              {days.length > 0 && (
                <div className="flex animate-rise gap-4">
                  <Field id={'start' + suffix} label="开始">
                    <Input id={'start' + suffix} type="time" value={start} onChange={(e) => changeGroup(index, { start: e.target.value })} />
                  </Field>
                  <Field id={'end' + suffix} label="结束">
                    <Input id={'end' + suffix} type="time" value={end} aria-invalid={backwards} aria-describedby={'time-error' + suffix}
                      onChange={(e) => changeGroup(index, { end: e.target.value })} />
                  </Field>
                </div>
              )}
              <p id={'time-error' + suffix} aria-live="polite" className="text-base text-destructive empty:hidden">
                {days.length > 0 && backwards && '结束时间要晚于开始时间。'}
              </p>
            </fieldset>
          )
        })}
        {save.isError && <p role="alert" className="text-base text-destructive">{actionError(save.error, '没有保存，检查网络后再点一次。')}</p>}
        <div className="flex gap-2.5 pt-1">
          <Button type="submit" disabled={!ready || save.isPending}>保存</Button>
          <Button asChild variant="outline"><Link viewTransition to={`/courses/${course.id}`}>取消</Link></Button>
        </div>
      </form>
    </main>
  )
}
