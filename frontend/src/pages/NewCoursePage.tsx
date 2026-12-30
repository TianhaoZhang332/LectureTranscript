import { useMutation } from '@tanstack/react-query'
import { cn } from 'cn'
import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { CaptionLine } from '@/components/CaptionLine'
import { useCaptions, type CaptionPair } from '@/components/captions'
import { actionError, ErrorNotice, LoadIssue } from '@/components/ErrorNotice'
import { DayPicker, Field, SemesterFields } from '@/components/fields'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api, ApiError } from '@/lib/api'
import { queryClient, useCourses, useSemesters } from '@/lib/queries'
import { formatDays, timeRange } from '@/lib/schedule'
import { softly } from '@/lib/softly'
import type { Semester } from '@/lib/types'

const STEPS = ['semester', 'code', 'name', 'days', 'time'] as const
type Step = (typeof STEPS)[number]
interface Draft {
  /** null 表示要新建学期。 */
  semesterId: number | null
  semesterName: string
  startDate: string
  code: string
  name: string
  days: number[]
  start: string
  end: string
}

const FIRST: CaptionPair[] = [{ en: 'What are you taking this term?', zh: '这学期上什么课？' }]
const ANOTHER: CaptionPair[] = [{ en: 'What else are you taking?', zh: '还上什么课？' }]
const NEW_SEMESTER: CaptionPair[] = [{ en: 'When does your term start?', zh: '这学期哪天开学？' }]
const PICK_SEMESTER: CaptionPair[] = [{ en: 'Which term is it?', zh: '是哪个学期的课？' }]
const NAME: CaptionPair[] = [{ en: 'What is it called?', zh: '这门课叫什么？' }]
const DAYS: CaptionPair[] = [{ en: 'Which days do you meet?', zh: '每周哪几天上课？' }]
const TIME: CaptionPair[] = [{ en: 'What time is class?', zh: '几点上课？' }]
const STEP_NAMES: Record<Step, string> = { semester: '学期', code: '课号', name: '课程名', days: '上课日', time: '上课时间' }

export function NewCoursePage() {
  const location = useLocation()
  const courses = useCourses()
  const semesters = useSemesters()
  if (courses.isPending || semesters.isPending) return null
  const retry = () => {
    if (courses.isError) void courses.refetch()
    if (semesters.isError) void semesters.refetch()
  }
  if (!courses.data || !semesters.data) {
    return <ErrorNotice title="课程没有加载出来" onRetry={retry} />
  }
  // 后台刷新失败时保留原表单。只有从另一个入口新建时才重置草稿。
  return <NewCourse key={location.key} first={courses.data.length === 0} semesters={semesters.data}
    onRetry={courses.isError || semesters.isError ? retry : undefined} />
}

/** 一次只问一项。答完的留在上面，点一下可以回去改。 */
function NewCourse({ first, semesters, onRetry }: { first: boolean; semesters: Semester[]; onRetry?: () => void }) {
  const navigate = useNavigate()
  const wanted: number | undefined = useLocation().state?.semesterId
  const questions: Record<Step, CaptionPair[]> = {
    semester: semesters.length ? PICK_SEMESTER : NEW_SEMESTER, code: first ? FIRST : ANOTHER, name: NAME, days: DAYS, time: TIME,
  }
  const [missingSemester, setMissingSemester] = useState(false)
  // 从某个学期的菜单进来时用那个学期，否则用当前学期。从课号问起，想换可以点上面那行。
  const [index, setIndex] = useState(semesters.length ? 1 : 0)
  const [draft, setDraft] = useState<Draft>({
    semesterId: (semesters.find((s) => s.id === wanted) ?? semesters.find((s) => s.active))?.id ?? null, semesterName: '', startDate: '',
    code: '', name: '', days: [], start: '', end: '',
  })
  const step: Step = STEPS[index]
  const patch = (change: Partial<Draft>) => setDraft((old) => ({ ...old, ...change }))
  const missing = draft.semesterId !== null && !semesters.some((s) => s.id === draft.semesterId)

  function chooseAgain() {
    setMissingSemester(true)
    setIndex(0)
    patch({ semesterId: null, semesterName: '', startDate: '' })
  }

  const create = useMutation({
    mutationFn: async () => {
      let { semesterId } = draft
      if (semesterId === null) {
        const created = await api.createSemester({ name: draft.semesterName.trim(), startDate: draft.startDate })
        semesterId = created.id
        // 建课失败重试时不会再建一个学期。
        await queryClient.cancelQueries({ queryKey: ['semesters'] })
        queryClient.setQueryData<Semester[]>(['semesters'], (old = []) =>
          [created, ...old.filter((s) => s.id !== created.id).map((s) => ({ ...s, active: false }))])
        patch({ semesterId })
      }
      try {
        return await api.createCourse({
          semesterId, code: draft.code.trim(), name: draft.name.trim(),
          meetings: draft.days.map((day) => ({ day, start: draft.start, end: draft.end })),
        })
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          // 即使随后的列表刷新失败，也不能再次选中这个已经失效的 ID。
          queryClient.setQueryData<Semester[]>(['semesters'], (old) => old?.filter((s) => s.id !== semesterId))
          chooseAgain()
          void queryClient.invalidateQueries({ queryKey: ['semesters'] })
        }
        throw error
      }
    },
    onSuccess: async (course) => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['semesters'] }), queryClient.invalidateQueries({ queryKey: ['courses'] })])
      navigate(`/courses/${course.id}`, { viewTransition: true })
    },
  })
  const busy = create.isPending || create.isSuccess
  useEffect(() => {
    if (!missing || busy) return
    // 新学期可能已写入缓存，而订阅组件还没收到下一轮通知。再核对一次，避免误清草稿。
    const latest = queryClient.getQueryData<Semester[]>(['semesters'])
    if (latest && !latest.some((s) => s.id === draft.semesterId)) chooseAgain()
  }, [missing, busy, draft.semesterId])

  const skipTime = step === 'days' && draft.days.length === 0
  const last = skipTime || index === STEPS.length - 1
  const backwards = step === 'time' && !!draft.start && !!draft.end && draft.end <= draft.start
  const ready = {
    semester: draft.semesterId !== null || (!!draft.startDate && !!draft.semesterName.trim()),
    code: !!draft.code.trim(),
    name: !!draft.name.trim(),
    days: true,
    time: !!draft.start && !!draft.end && !backwards,
  }[step]

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!ready || busy || missing) return
    if (step === 'semester') {
      setMissingSemester(false)
      create.reset()
    }
    if (last) create.mutate()
    else softly(() => setIndex(index + 1))
  }

  function answerOf(done: Step) {
    if (done === 'semester') return semesters.find((s) => s.id === draft.semesterId)?.name ?? draft.semesterName.trim()
    if (done === 'days') return formatDays(draft.days)
    if (done === 'time') return timeRange(draft)
    return draft[done].trim()
  }

  return (
    <main className="flex flex-1 flex-col overflow-y-auto px-[max(20px,10%)] py-10">
      <form className="my-auto w-full max-w-[560px]" onSubmit={submit}>
        {onRetry && <div className="pb-4"><LoadIssue message="学期或课程列表没有刷新，已保留填写的内容。" onRetry={onRetry} /></div>}
        {index > 0 && (
          <ul className="flex flex-col pb-6">
            {STEPS.slice(0, index).map((done, i) => (
              <li key={done} style={{ viewTransitionName: `answer-${done}`, viewTransitionClass: 'answer' }}>
                <button type="button" disabled={busy} onClick={() => softly(() => setIndex(i))} aria-label={`修改${STEP_NAMES[done]}：${answerOf(done)}`}
                  className="-ml-3 min-h-11 max-w-full rounded-md px-3 text-left text-[22px] leading-snug font-medium break-words text-[#5a6275] transition-colors hover:bg-accent hover:text-foreground">
                  {answerOf(done)}
                </button>
              </li>
            ))}
          </ul>
        )}
        <Question key={step} lines={questions[step]} />
        <div key={`${step}-field`} className="animate-rise [animation-delay:0.25s]">
          <div style={{ viewTransitionName: `answer-${step}`, viewTransitionClass: 'answer' }}>
            {step === 'semester' && <SemesterStep semesters={semesters} draft={draft} patch={patch} />}
            {step === 'code' && (
              <Field id="code" label="课号">
                <Input id="code" autoFocus autoComplete="off" autoCapitalize="characters" value={draft.code} maxLength={30} onChange={(e) => patch({ code: e.target.value })} />
              </Field>
            )}
            {step === 'name' && (
              <Field id="name" label="课程名">
                <Input id="name" autoFocus autoComplete="off" value={draft.name} maxLength={200} onChange={(e) => patch({ name: e.target.value })} />
              </Field>
            )}
            {step === 'days' && <DayPicker autoFocus value={draft.days} onChange={(days) => patch({ days })} />}
            {step === 'time' && (
              <div className="flex gap-4">
                <Field id="start" label="开始">
                  <Input id="start" type="time" autoFocus value={draft.start} onChange={(e) => patch({ start: e.target.value })} />
                </Field>
                <Field id="end" label="结束">
                  <Input id="end" type="time" value={draft.end} aria-invalid={backwards} aria-describedby="time-error" onChange={(e) => patch({ end: e.target.value })} />
                </Field>
              </div>
            )}
          </div>
          <p id="time-error" aria-live="polite" className="text-base text-destructive not-empty:pt-3">{backwards && '结束时间要晚于开始时间。'}</p>
          <Button type="submit" variant={skipTime ? 'outline' : 'default'} disabled={!ready || busy} className="mt-5">
            {skipTime ? '时间不固定' : last ? '新建课程' : '下一步'}
          </Button>
          {missingSemester
            ? <p role="alert" className="pt-3 text-base text-destructive">原来的学期已不存在，请重新选择或新建学期。已填写的课程信息会保留。</p>
            : create.isError && <p role="alert" className="pt-3 text-base text-destructive">{actionError(create.error, '没有建成，检查网络后再点一次。')}</p>}
        </div>
      </form>
    </main>
  )
}

function SemesterStep({ semesters, draft, patch }: { semesters: Semester[]; draft: Draft; patch: (change: Partial<Draft>) => void }) {
  const option = (on: boolean) => cn('min-h-11 rounded-md border px-4 text-base font-medium transition-colors duration-200',
    on ? 'border-primary bg-primary text-white' : 'border-input bg-field hover:bg-secondary')
  return (
    <div className="flex flex-col gap-5">
      {semesters.length > 0 && (
        <div role="group" aria-label="学期" className="flex flex-wrap gap-2.5">
          {[...semesters].sort((a, b) => b.startDate.localeCompare(a.startDate)).map((s) => (
            <button key={s.id} type="button" aria-pressed={draft.semesterId === s.id} className={option(draft.semesterId === s.id)} onClick={() => patch({ semesterId: s.id })}>{s.name}</button>
          ))}
          <button type="button" aria-pressed={draft.semesterId === null} className={option(draft.semesterId === null)} onClick={() => patch({ semesterId: null })}>新学期</button>
        </div>
      )}
      {draft.semesterId === null && (
        <div className="animate-rise">
          <SemesterFields value={{ name: draft.semesterName, startDate: draft.startDate }}
            onChange={({ name, startDate }) => patch({ semesterName: name, startDate })} />
        </div>
      )}
    </div>
  )
}

function Question({ lines }: { lines: CaptionPair[] }) {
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
