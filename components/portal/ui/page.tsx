import { ChevronLeft } from 'lucide-react'
import Link from 'next/link'
import { useId, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { FOCUS } from './controls'

export function PageHeader({
  title,
  back,
  badge,
  children,
}: {
  title: ReactNode
  back?: { href: string; label: string }
  badge?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="space-y-2">
      {back && (
        <Link
          href={back.href}
          className={cn('-ml-1 inline-flex min-h-11 items-center gap-1 rounded-lg pr-2 font-medium text-primary underline-offset-4 hover:underline', FOCUS)}
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h1 className="min-w-0 text-2xl font-bold tracking-tight [overflow-wrap:anywhere]">{title}</h1>
        {badge}
      </div>
      {children}
    </header>
  )
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  )
}

/** A quiet text link that is still big enough to tap. */
export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={cn('inline-flex min-h-11 items-center rounded-lg font-medium text-primary underline underline-offset-4 hover:decoration-2', FOCUS)}>
      {children}
    </Link>
  )
}

/** The white surface most things sit on. */
export const SURFACE = 'rounded-2xl border border-border bg-card shadow-card'
