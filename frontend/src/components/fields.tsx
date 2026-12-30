import { cn } from 'cn'
import type { ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DAYS, semesterName } from '@/lib/schedule'
import type { SemesterInput } from '@/lib/types'

export function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 flex-1">
      <Label htmlFor={id} className="pb-1.5">{label}</Label>
      {children}
    </div>
  )
}

export function DayPicker({ value, onChange, autoFocus }: { value: number[]; onChange: (days: number[]) => void; autoFocus?: boolean }) {
  return (
    <div role="group" aria-label="每周哪几天上课" className="flex gap-1.5 md:gap-2.5">
      {DAYS.map((name, i) => {
        const day = i + 1
        const on = value.includes(day)
        return (
          <button key={day} type="button" autoFocus={autoFocus && i === 0} aria-label={`周${name}`} aria-pressed={on}
            onClick={() => onChange(on ? value.filter((d) => d !== day) : [...value, day].sort())}
            className={cn('h-13 min-w-0 flex-1 rounded-md border text-lg font-medium transition-colors duration-200',
              on ? 'border-primary bg-primary text-white' : 'border-input bg-field hover:bg-secondary')}>
            {name}
          </button>
        )
      })}
    </div>
  )
}

export function SemesterFields({ value, onChange }: { value: SemesterInput; onChange: (value: SemesterInput) => void }) {
  // 学期名没自己改过时跟着日期变。
  const untouched = !value.name || (!!value.startDate && value.name === semesterName(value.startDate))
  return (
    <div className="flex gap-4">
      <Field id="startDate" label="开学日期">
        <Input id="startDate" type="date" autoFocus required value={value.startDate}
          onChange={({ target }) => onChange({ startDate: target.value, name: untouched && target.value ? semesterName(target.value) : value.name })} />
      </Field>
      <Field id="semesterName" label="学期名">
        <Input id="semesterName" autoComplete="off" required maxLength={50} value={value.name} onChange={({ target }) => onChange({ ...value, name: target.value })} />
      </Field>
    </div>
  )
}
