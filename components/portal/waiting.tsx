import { ChevronRight, Hand, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { useId, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { FOCUS } from './ui/controls'

/**
 * "Waiting on you" is the first and loudest thing on any screen that has it. The amber is used for this and for
 * nothing decorative, so it keeps meaning "your turn".
 */
export function WaitingOnYou({ count, children }: { count?: number; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="rounded-2xl border-2 border-warning bg-warning/15 p-3">
      <h2 id={id} className="flex items-center gap-2 px-1 pb-3 pt-1 text-xl font-bold">
        <span className="flex size-9 items-center justify-center rounded-full bg-warning text-warning-foreground">
          <Hand aria-hidden="true" className="size-5" />
        </span>
        Waiting on you
        {count ? <span className="text-base font-semibold">({count})</span> : null}
      </h2>
      <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card">{children}</ul>
    </section>
  )
}

export function WaitingLink({
  href,
  icon: Icon,
  title,
  detail,
  due,
}: {
  href: string
  icon: LucideIcon
  title: string
  detail?: string | null
  due?: { text: string; overdue: boolean } | null
}) {
  return (
    <li>
      <Link href={href} className={cn('flex min-h-16 items-center gap-3 p-3 hover:bg-muted', FOCUS, 'focus-visible:ring-inset focus-visible:ring-offset-0')}>
        <Icon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <span className="block font-semibold">{title}</span>
          {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
          {due && (
            <span className={cn('block text-sm font-semibold first-letter:uppercase', due.overdue ? 'text-destructive' : 'text-foreground')}>
              {due.text}
            </span>
          )}
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  )
}
