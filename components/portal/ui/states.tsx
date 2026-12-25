import { CircleCheck, Info, TriangleAlert } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { PortalError } from '@/lib/portal/client'
import { cn } from '@/lib/utils'
import { PortalButton } from './controls'

export function LoadingBlock({ label = 'Loading…', rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} aria-hidden="true" className="h-24 rounded-2xl motion-reduce:animate-none" />
      ))}
    </div>
  )
}

export function ErrorBlock({
  error,
  onRetry,
  back,
}: {
  error: unknown
  onRetry?: () => void
  back?: { href: string; label: string }
}) {
  const known = error instanceof PortalError
  const missing = known && error.status === 404
  return (
    <div role="alert" className="rounded-2xl border border-border bg-card p-5">
      <p className="flex gap-2 text-lg font-semibold">
        <TriangleAlert aria-hidden="true" className="mt-1 size-5 shrink-0 text-destructive" />
        {missing ? 'Not found' : 'We could not load this'}
      </p>
      <p className="mt-1 text-muted-foreground">{known ? error.message : 'Something went wrong. Please try again.'}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {onRetry && !missing && <PortalButton onClick={onRetry}>Try again</PortalButton>}
        {back && (
          <PortalButton asChild variant="outline">
            <Link href={back.href}>{back.label}</Link>
          </PortalButton>
        )}
      </div>
    </div>
  )
}

export function EmptyBlock({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="rounded-2xl border border-dashed border-input bg-card px-5 py-8 text-center">
      {icon && (
        <div aria-hidden="true" className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          {icon}
        </div>
      )}
      <p className="text-lg font-semibold">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-prose text-muted-foreground">{children}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  )
}

const NOTICE = {
  success: { icon: CircleCheck, box: 'border-success/50 bg-success/10', ink: 'text-[color-mix(in_oklab,var(--success)_55%,var(--foreground))]' },
  warning: { icon: TriangleAlert, box: 'border-warning bg-warning/10', ink: 'text-[color-mix(in_oklab,var(--warning)_55%,var(--foreground))]' },
  info: { icon: Info, box: 'border-primary/30 bg-primary/5', ink: 'text-primary' },
}

export function Notice({ tone = 'success', children }: { tone?: keyof typeof NOTICE; children: ReactNode }) {
  const { icon: Icon, box, ink } = NOTICE[tone]
  return (
    <div role="status" className={cn('flex gap-3 rounded-2xl border p-4', box)}>
      <Icon aria-hidden="true" className={cn('mt-0.5 size-5 shrink-0', ink)} />
      <div className="min-w-0">{children}</div>
    </div>
  )
}
