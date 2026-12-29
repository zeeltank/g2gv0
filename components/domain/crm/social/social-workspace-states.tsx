'use client'

/** The screens and notices around the workspace's main area: loading, no access, nothing can publish yet, and a calendar that could not be read or holds too much. */
import Link from 'next/link'
import { Lock, Plug, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import type { PublishingState } from '@/lib/social/workspace-accounts'

/** What the screen looks like before it knows anything: the same shape, in grey. */
export function WorkspaceSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading Social Media Publishing">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-6 w-64" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-9 w-28" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-11 w-48" />
        <Skeleton className="h-11 w-48" />
        <Skeleton className="h-11 w-48 max-sm:hidden" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-9 w-44" />
        <Skeleton className="h-9 w-56" />
      </div>
      <CalendarSkeleton />
    </div>
  )
}

export function CalendarSkeleton() {
  return (
    <div className="rounded-xl border border-border bg-card" aria-hidden="true">
      <div className="grid grid-cols-7 border-b border-border">
        {Array.from({ length: 7 }, (_, index) => <div key={index} className="p-3"><Skeleton className="mx-auto h-3 w-8" /></div>)}
      </div>
      <div className="grid grid-cols-7">
        {Array.from({ length: 35 }, (_, index) => (
          <div key={index} className="min-h-24 space-y-2 border-b border-r border-border/50 p-2 max-sm:min-h-14">
            <Skeleton className="h-3 w-4" />
            {index % 4 === 1 && <Skeleton className="h-5 w-full max-sm:hidden" />}
            {index % 6 === 2 && <Skeleton className="h-5 w-4/5 max-sm:hidden" />}
          </div>
        ))}
      </div>
    </div>
  )
}

/** The moment between "New post" and the composer being ready. */
export function ComposerLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Opening the composer">
      <Skeleton className="h-9 w-72" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-96 w-full" />
        <Skeleton className="h-96 w-full max-lg:hidden" />
      </div>
    </div>
  )
}

export function AccessDenied() {
  return (
    <EmptyState
      icon={<Lock className="size-8" />}
      title="Your role does not have access to Social Media Publishing"
      description="Ask an administrator to give your role access to this screen."
    />
  )
}

export function LoadFailed({ title = 'Social Media Publishing could not be loaded', message, onRetry }: { title?: string; message: string; onRetry: () => void }) {
  return <ErrorState title={title} description={message} action={<Button type="button" onClick={onRetry}>Try again</Button>} />
}

/** When nothing can publish yet: what an administrator does about it, and whom everyone else asks. */
export function NoPublishingGuidance({ state, canDecide }: { state: Exclude<PublishingState, 'some_ready'>; canDecide: boolean }) {
  const none = state === 'no_accounts'
  return (
    <section aria-label="No account can publish yet" className="flex flex-wrap items-start gap-3 rounded-xl border border-border bg-muted/40 p-4">
      <Plug className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        <h2 className="text-sm font-semibold text-foreground">No account can publish yet</h2>
        <p className="text-sm text-muted-foreground">
          {none
            ? 'No Facebook Page, Instagram account or LinkedIn page is connected. '
            : 'Your accounts are connected, but none of them can publish right now. '}
          {none
            ? (canDecide
              ? 'Connect an account on the Connectors screen, then choose “Enable publishing” for it. '
              : 'Ask an administrator to connect an account and switch publishing on. ')
            : (canDecide
              ? 'On the Connectors screen, choose “Enable publishing” for an account, or renew it if it has run out. '
              : 'Ask an administrator to switch publishing on for an account, or to renew it if it has run out. ')}
          You can still write drafts meanwhile.
        </p>
      </div>
      {canDecide && <Button asChild size="lg" variant="outline" className="max-sm:h-11"><Link href="/ingestion">Open Connectors</Link></Button>}
    </section>
  )
}

/** The calendar could not be refreshed. What was on screen stays, so this is a strip, not a screen. */
export function RefreshProblem({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
      <span className="flex items-center gap-2"><TriangleAlert className="size-4 shrink-0" aria-hidden="true" />{message}</span>
      <Button type="button" size="sm" variant="outline" className="max-sm:h-10" onClick={onRetry}>Try again</Button>
    </div>
  )
}

export function TruncatedNotice() {
  return (
    <div role="status" className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-foreground">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-[color-mix(in_oklab,var(--warning)_55%,var(--foreground))]" aria-hidden="true" />
      <span>There are too many posts in this period to show them all. Choose one account or one network, or one kind of post, to see the rest.</span>
    </div>
  )
}
