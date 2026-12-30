import type { ReactNode } from 'react'
import { isUnauthorized } from '@/lib/api'
import { Button } from './ui/button'

/** 在另一个标签页恢复会话，保留当前表单、确认框和课堂的待存字幕。 */
export function actionError(error: unknown, fallback: string) {
  if (!isUnauthorized(error)) return fallback
  return <>登录已失效，请用同一账号<a className="font-medium underline underline-offset-4" href="/login" target="_blank" rel="noreferrer">重新登录</a>后再试。</>
}

export function LoadIssue({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md bg-warning px-4 py-3 text-base text-warning-foreground">
      <span className="flex-1">{message}</span>
      <Button type="button" variant="outline" onClick={onRetry}>重试</Button>
    </div>
  )
}

export function ErrorNotice({ title, detail, onRetry, children }: { title: string; detail?: string; onRetry?: () => void; children?: ReactNode }) {
  return (
    <div role="alert" className="flex h-full flex-1 flex-col items-start justify-center gap-4 px-[max(24px,8%)] py-6">
      <h1 className="text-[28px] leading-tight font-semibold">{title}</h1>
      {detail && <p className="max-w-[34em] text-[17px] leading-relaxed text-muted-foreground">{detail}</p>}
      {onRetry && <Button onClick={onRetry}>重试</Button>}
      {children}
    </div>
  )
}
