import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { cn } from 'cn'
import { CaptionLine } from '@/components/CaptionLine'
import { useCaptions, type CaptionPair } from '@/components/captions'
import { Logo } from '@/components/Logo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, ApiError } from '@/lib/api'
import { coursesQuery, queryClient, semestersQuery, useMe } from '@/lib/queries'

const LECTURE: CaptionPair[] = [
  { en: 'How many classes can one room hold?', zh: '一间教室最多能排几节课？' },
  { en: 'Picking the earliest start does not work.', zh: '选最早开始的，行不通。' },
  { en: 'What about picking the shortest one?', zh: '那选最短的呢？' },
  { en: 'That also fails, and here is the counterexample.', zh: '同样不行，反例在这里。' },
  { en: 'The right greedy rule is to sort by finish time.', zh: '正确的贪心规则是按结束时间排序。' },
]

function loginError(error: unknown) {
  const status = error instanceof ApiError ? error.status : 0
  if (status === 401) return '用户名或密码不对。'
  if (status === 429) return '尝试次数太多，过一分钟再试。'
  if (status === 0) return '连不上服务器，检查网络后再试。'
  return '服务器出了问题，稍后再试。'
}

// 演示版不验证密码，填好就能直接进。
const demo = import.meta.env.MODE === 'demo' ? 'demo' : undefined

export function LoginPage() {
  const me = useMe()
  const location = useLocation()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const loggedIn = !!me.data
  useEffect(() => {
    if (loggedIn) void navigate(location.state?.from ?? '/', { replace: true, viewTransition: true })
  }, [loggedIn])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await api.login(String(form.get('username')).trim(), String(form.get('password')))
      const account = await api.me()
      // 会话超时后也可能换账号登录。清掉上一位用户的课次、术语和回看缓存。
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' })
      // 先备好课程，过场时首页就有内容。
      await Promise.all([queryClient.prefetchQuery(coursesQuery), queryClient.prefetchQuery(semestersQuery)])
      queryClient.setQueryData(['me'], account)
    } catch (reason) {
      setError(loginError(reason))
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <div className="flex h-68 min-w-0 flex-col gap-4 bg-primary px-5 py-6 text-white [view-transition-name:brand] md:h-auto md:flex-[58%] md:px-14 md:pt-10 md:pb-14">
        <Logo className="text-[22px]" />
        <LectureDemo />
      </div>
      <main className="flex min-w-0 flex-1 [view-transition-name:page] items-center justify-center px-5 py-8 md:flex-[42%]">
        <form onSubmit={submit} className="flex w-full max-w-[380px] flex-col gap-5">
          <h1 className="text-[32px] font-semibold">登录</h1>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="username">用户名</Label>
            <Input id="username" name="username" autoComplete="username" autoCapitalize="none" autoFocus required defaultValue={demo} className="h-12" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password">密码</Label>
            <Input id="password" name="password" type="password" autoComplete="current-password" required defaultValue={demo} className="h-12" />
          </div>
          {error && <p role="alert" className="rounded-md bg-warning px-3.5 py-3 text-base text-warning-foreground">{error}</p>}
          <Button type="submit" size="lg" disabled={busy}>{busy ? '正在登录' : '登录'}</Button>
        </form>
      </main>
    </div>
  )
}

/** 演示一小段课堂：英文逐词出现，说完立刻出译文，旧的句子往上走。 */
function LectureDemo() {
  const at = useCaptions(LECTURE)
  return (
    <div aria-hidden className="relative min-h-0 flex-1 overflow-hidden mask-[linear-gradient(transparent,black_18%)]">
      <div className="absolute inset-x-0 bottom-0">
        {LECTURE.slice(0, at.line + 1).map((line, i) => {
          const current = i === at.line
          return (
            <div key={i} className="grid animate-caption-row">
              <div className={cn('min-h-0 overflow-hidden transition-colors duration-500', current ? 'text-white' : 'text-[#b4c3ff]')}>
                <CaptionLine
                  line={line}
                  words={current ? at.words : Infinity}
                  translated={!current || at.translated}
                  enClass="pt-5 text-lg leading-[1.4] md:pt-9 md:text-[clamp(19px,1.6vw,26px)]"
                  zhClass="pt-1 text-[26px] leading-[1.3] font-semibold text-balance md:text-[clamp(28px,2.9vw,52px)]"
                  cursorClass="bg-[#ffb27a]"
                />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
