import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { queryClient, useCourses } from '@/lib/queries'

export function NewCoursePage() {
  const navigate = useNavigate()
  const courses = useCourses()
  const [name, setName] = useState('')
  const create = useMutation({
    mutationFn: () => api.createCourse(name),
    onSuccess: async (course) => {
      await queryClient.invalidateQueries({ queryKey: ['courses'] })
      navigate(`/courses/${course.id}`)
    },
  })

  return (
    <main className="flex flex-1 flex-col justify-center overflow-y-auto px-[max(20px,10%)] py-10">
      <form className="max-w-[560px]" onSubmit={(event) => { event.preventDefault(); create.mutate() }}>
        <h1 className="pb-2.5 text-[40px] leading-[1.15] font-semibold">{courses.data?.length === 0 ? '先建一门课程' : '新建课程'}</h1>
        <p className="pb-7 text-[17px] leading-relaxed text-muted-foreground">每次上课都记在课程下面，术语表也按课程分开。</p>
        <Label htmlFor="name" className="pb-1.5">课程名称</Label>
        <div className="flex flex-wrap gap-2.5">
          <Input id="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={200} placeholder="例如 CS 577" className="w-auto flex-[1_1_220px]" />
          <Button type="submit" disabled={!name.trim() || create.isPending}>建好课程</Button>
        </div>
        {create.isError && <p role="alert" className="pt-3 text-base text-destructive">没有建成，检查网络后再点一次。</p>}
      </form>
    </main>
  )
}
