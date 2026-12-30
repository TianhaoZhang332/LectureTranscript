import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, ApiError } from '@/lib/api'
import { queryClient, useMe } from '@/lib/queries'

function loginError(error: unknown) {
  const status = error instanceof ApiError ? error.status : 0
  if (status === 401) return '用户名或密码不对。'
  if (status === 429) return '尝试次数太多，过一分钟再试。'
  if (status === 0) return '连不上服务器，检查网络后再试。'
  return '服务器出了问题，稍后再试。'
}

export function LoginPage() {
  const me = useMe()
  const location = useLocation()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (me.data) return <Navigate to={location.state?.from ?? '/'} replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await api.login(String(form.get('username')).trim(), String(form.get('password')))
      await queryClient.fetchQuery({ queryKey: ['me'], queryFn: api.me })
    } catch (reason) {
      setError(loginError(reason))
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <div className="flex min-w-0 flex-col justify-between gap-8 bg-primary px-5 py-7 text-white md:flex-[58%] md:px-14 md:pt-10 md:pb-14">
        <div className="text-[22px] font-semibold">LectureLive</div>
        <div className="flex flex-col gap-6">
          <div className="hidden flex-col gap-6 text-[#c9d5ff] md:flex">
            <Caption zh="那选最短的呢？" en="What about picking the shortest one?" />
            <Caption zh="同样不行，反例在这里。" en="That also fails, and here is the counterexample." />
          </div>
          <div>
            <p className="text-[26px] leading-[1.28] font-bold text-balance md:text-[clamp(36px,4vw,58px)]">正确的贪心规则是按结束时间排序。</p>
            <p lang="en" className="pt-3 text-lg text-secondary md:text-2xl">The right greedy rule is to sort by finish time.</p>
          </div>
        </div>
      </div>
      <main className="flex min-w-0 flex-1 items-center justify-center px-5 py-8 md:flex-[42%]">
        <form onSubmit={submit} className="flex w-full max-w-[380px] flex-col gap-5">
          <h1 className="text-[32px] font-semibold">登录</h1>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="username">用户名</Label>
            <Input id="username" name="username" autoComplete="username" autoCapitalize="none" autoFocus required className="h-12" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password">密码</Label>
            <Input id="password" name="password" type="password" autoComplete="current-password" required className="h-12" />
          </div>
          {error && <p role="alert" className="rounded-md bg-warning px-3.5 py-3 text-base text-warning-foreground">{error}</p>}
          <Button type="submit" size="lg" disabled={busy}>{busy ? '正在登录' : '登录'}</Button>
        </form>
      </main>
    </div>
  )
}

function Caption({ zh, en }: { zh: string; en: string }) {
  return (
    <div>
      <p className="text-2xl">{zh}</p>
      <p lang="en" className="text-[17px]">{en}</p>
    </div>
  )
}
