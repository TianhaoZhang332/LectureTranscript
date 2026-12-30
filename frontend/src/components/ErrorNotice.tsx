import { Button } from './ui/button'

export function ErrorNotice({ title, detail, onRetry }: { title: string; detail?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex h-full flex-1 flex-col items-start justify-center gap-4 px-[max(24px,8%)] py-6">
      <h1 className="text-[28px] leading-tight font-semibold">{title}</h1>
      {detail && <p className="max-w-[34em] text-[17px] leading-relaxed text-muted-foreground">{detail}</p>}
      {onRetry && <Button onClick={onRetry}>重试</Button>}
    </div>
  )
}
