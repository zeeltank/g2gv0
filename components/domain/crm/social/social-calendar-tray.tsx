'use client'

/**
 * "Unscheduled": the drafts, waiting and approved posts nobody gave a day. They are not on the calendar, so this quiet list is where they are found: open one, or give it a date
 * (which puts it on the calendar). It is a small popover from the toolbar, not a panel that takes room from the calendar.
 */
import { useState } from 'react'
import { Inbox, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { formatWhen, fromLocalInputValue, StatusChip, PlatformStack, toLocalInputValue, zoneLabel } from './social-platform'
import { checkMove } from '@/lib/social/calendar-model'
import { postHeadline } from '@/lib/social/workspace-youtube'
import type { SocialPost } from '@/services/social'

interface Props {
  count: number
  open: boolean
  onOpenChange: (open: boolean) => void
  posts: readonly SocialPost[]
  loading: boolean
  error: string
  now: Date
  onRetry: () => void
  onOpenPost: (post: SocialPost) => void
  /** Gives the post a date. Resolves to the server's sentence when it was refused, and to null when it worked. */
  onPlan: (postId: number, plannedFor: Date) => Promise<string | null>
}

function Row({ post, now, onOpenPost, onPlan }: { post: SocialPost; now: Date; onOpenPost: Props['onOpenPost']; onPlan: Props['onPlan'] }) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const chosen = fromLocalInputValue(value)
  const check = checkMove(chosen ? new Date(chosen) : null, now)

  const save = async () => {
    if (!chosen || !check.ok) return
    setBusy(true)
    setProblem('')
    const refused = await onPlan(post.id, new Date(chosen))
    setBusy(false)
    if (refused) setProblem(refused)
  }

  return (
    <li className="space-y-2 border-b border-border p-3 last:border-b-0">
      <button type="button" onClick={() => onOpenPost(post)} className="flex w-full items-start gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <PlatformStack platforms={post.targets.map((target) => target.platform)} className="mt-0.5 shrink-0" />
        <span className="line-clamp-2 min-w-0 flex-1 text-sm text-foreground">{postHeadline(post, 140) || 'No words yet'}</span>
      </button>
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip status={post.status} size="sm" />
        <Input
          type="datetime-local"
          aria-label={`Date for “${postHeadline(post, 40)}”`}
          min={toLocalInputValue(now)}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          className="h-8 min-w-0 flex-1 basis-36 max-sm:h-11"
        />
        <Button type="button" size="sm" variant="outline" className="max-sm:h-11" disabled={busy || !chosen || !check.ok} onClick={() => void save()}>
          {busy ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" /> : null}
          Set date
        </Button>
      </div>
      {chosen && !check.ok && <p className="text-xs text-destructive">{check.message}</p>}
      {chosen && check.ok && !problem && <p className="text-xs text-muted-foreground">{formatWhen(chosen, { zone: true })}</p>}
      {problem && <p role="alert" className="text-xs text-destructive">{problem}</p>}
    </li>
  )
}

export function SocialCalendarTray({ count, open, onOpenChange, posts, loading, error, now, onRetry, onOpenPost, onPlan }: Props) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="lg" className="max-sm:h-11" disabled={count === 0 && !open} title={count === 0 ? 'Every post has a date' : 'Posts that are not on the calendar yet'} aria-label={`Unscheduled posts, ${count}`} data-social-return="tray">
          <Inbox className="size-4" />
          <span className="max-sm:sr-only">Unscheduled</span>
          <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-xs font-medium text-foreground">{count}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(30rem,calc(100vw-2rem))] p-0">
        <div className="border-b border-border px-3 py-2.5">
          <p className="text-sm font-semibold text-foreground">Posts with no date yet</p>
          <p className="text-xs text-muted-foreground">Give a post a date to put it on the calendar. Times are in {zoneLabel(now)}.</p>
        </div>
        <div className="max-h-96 overflow-y-auto">
          {loading && posts.length === 0 ? (
            <div className="space-y-3 p-3">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : error && posts.length === 0 ? (
            <div className="space-y-2 p-3 text-sm">
              <p role="alert" className="text-destructive">{error}</p>
              <Button type="button" size="sm" variant="outline" onClick={onRetry}>Try again</Button>
            </div>
          ) : posts.length === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">Every post has a date.</p>
          ) : (
            <ul>
              {posts.map((post) => <Row key={post.id} post={post} now={now} onOpenPost={onOpenPost} onPlan={onPlan} />)}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
