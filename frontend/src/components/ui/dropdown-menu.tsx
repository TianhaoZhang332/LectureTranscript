import * as React from "react"
import { cn } from "cn"
import { ChevronRight } from "lucide-react"
import { DropdownMenu as Menu } from "radix-ui"

const panel =
  "z-50 min-w-44 origin-(--radix-dropdown-menu-content-transform-origin) rounded-lg border bg-popover p-1.5 text-popover-foreground shadow-lg data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in"
const row =
  "flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-3 text-[15px] outline-none select-none data-highlighted:bg-accent data-[state=open]:bg-accent [&_svg]:size-4 [&_svg]:shrink-0"

const DropdownMenu = Menu.Root
const DropdownMenuTrigger = Menu.Trigger
const DropdownMenuSub = Menu.Sub

function DropdownMenuContent({ className, ...props }: React.ComponentProps<typeof Menu.Content>) {
  return (
    <Menu.Portal>
      <Menu.Content align="start" sideOffset={4} collisionPadding={8} className={cn(panel, className)} {...props} />
    </Menu.Portal>
  )
}

function DropdownMenuItem({ className, destructive, ...props }: React.ComponentProps<typeof Menu.Item> & { destructive?: boolean }) {
  return <Menu.Item className={cn(row, destructive && "text-destructive", className)} {...props} />
}

function DropdownMenuSeparator() {
  return <Menu.Separator className="mx-1.5 my-1.5 h-px bg-border" />
}

function DropdownMenuSubTrigger({ children, className, ...props }: React.ComponentProps<typeof Menu.SubTrigger>) {
  return (
    <Menu.SubTrigger className={cn(row, className)} {...props}>
      {children}
      <ChevronRight className="ml-auto" />
    </Menu.SubTrigger>
  )
}

function DropdownMenuSubContent({ className, ...props }: React.ComponentProps<typeof Menu.SubContent>) {
  return (
    <Menu.Portal>
      <Menu.SubContent sideOffset={6} collisionPadding={8} className={cn(panel, className)} {...props} />
    </Menu.Portal>
  )
}

export {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
}
