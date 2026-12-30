import { cn } from 'cn'

/** 声波变成一行字。用在蓝底上，大小跟随字号。 */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-[0.45em] font-semibold', className)}>
      <svg aria-hidden viewBox="5 8 41 32" className="h-[1.1em] shrink-0" fill="none" strokeWidth="5.5">
        <path d="M8 17v14M17 9v30M26 17v14" stroke="currentColor" />
        <path d="M32 24h13" stroke="#ffb27a" />
      </svg>
      LectureLive
    </span>
  )
}
