import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import { cn } from 'cn'
import { Logo } from './Logo'
import { Sidebar } from './Sidebar'

export function Shell() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => setOpen(false), [pathname])

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <div className="flex h-14 shrink-0 items-center justify-between bg-primary pr-2 pl-4 text-white [view-transition-name:brand] md:hidden">
        <Logo className="text-lg" />
        <button type="button" aria-expanded={open} aria-controls="sidebar" onClick={() => setOpen(!open)} className="min-h-11 px-3">
          {open ? '收起' : '菜单'}
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1">
        <Sidebar className={cn('md:static md:flex md:w-66 md:shrink-0', open ? 'absolute inset-0 z-20 flex' : 'hidden')} />
        <div className="relative flex min-w-0 flex-1 flex-col [view-transition-name:page]">
          <Outlet />
        </div>
      </div>
    </div>
  )
}
